import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { classifyDocument } from "@/lib/ai/classify";
import { claudeErrorMessage } from "@/lib/ai/anthropic";
import { decideClassification, findByName } from "@/lib/ai/classification-logic";
import type { AiSuggestion, DocumentRow, Profile } from "@/lib/types";
import { chunkPages } from "./chunk";
import { embedPassages, toPgVector } from "./embed";
import { extractDocument } from "./extract";

const running = new Set<string>();

export async function logActivity(
  userId: string,
  type: string,
  label: string,
  itemType?: string,
  itemId?: string,
) {
  await getSupabaseAdmin()
    .from("activities")
    .insert({ user_id: userId, type, label, item_type: itemType ?? null, item_id: itemId ?? null });
}

/**
 * Pipeline d'ingestion d'un document :
 * téléchargement → extraction du texte → découpage → embeddings → classement IA.
 * Idempotent : peut être relancé après une interruption.
 */
export async function processDocument(documentId: string, userId: string, opts: { classify: boolean }) {
  if (running.has(documentId)) return;
  running.add(documentId);
  const db = getSupabaseAdmin();
  try {
    const { data: doc, error } = await db
      .from("documents")
      .select("*")
      .eq("id", documentId)
      .eq("user_id", userId)
      .single<DocumentRow>();
    if (error || !doc) throw new Error("Document introuvable");

    await db.from("documents").update({ status: "processing", error_message: null }).eq("id", doc.id);

    const { data: blob, error: dlError } = await db.storage.from("documents").download(doc.storage_path);
    if (dlError || !blob) throw new Error("Fichier introuvable dans le stockage");
    const buffer = Buffer.from(await blob.arrayBuffer());

    const claudeReady = Boolean(serverEnv().anthropicApiKey);
    let ocrWarning: string | null = null;
    let extraction;
    try {
      extraction = await extractDocument(buffer, doc.file_ext, doc.mime_type, { allowOcr: claudeReady });
    } catch (err) {
      if (doc.file_ext !== "pdf" || !claudeReady) throw err;
      ocrWarning = `Extraction partielle : ${claudeErrorMessage(err)}`;
      extraction = { kind: "pdf" as const, pages: [], pageCount: 0, usedOcr: false };
    }
    if (!claudeReady && ["png", "jpg", "jpeg", "webp", "gif"].includes(doc.file_ext)) {
      ocrWarning = "Texte non extrait : la reconnaissance d'image nécessite l'API Claude.";
    }

    // Remplace le texte indexé (cas d'une nouvelle version ou d'une relance).
    await db.from("document_chunks").delete().eq("document_id", doc.id);
    await db.from("document_pages").delete().eq("document_id", doc.id);

    const pages = extraction.pages.filter((p) => p.text.trim());
    for (let i = 0; i < pages.length; i += 200) {
      const rows = pages.slice(i, i + 200).map((p) => ({
        document_id: doc.id,
        user_id: userId,
        page_number: p.page,
        content: p.text.slice(0, 100_000),
      }));
      const { error: pErr } = await db.from("document_pages").upsert(rows, {
        onConflict: "document_id,page_number",
      });
      if (pErr) throw new Error(`Enregistrement des pages : ${pErr.message}`);
    }

    const chunks = chunkPages(pages);
    const vectors = chunks.length ? await embedPassages(chunks.map((c) => c.content)) : [];
    for (let i = 0; i < chunks.length; i += 100) {
      const rows = chunks.slice(i, i + 100).map((c, j) => ({
        document_id: doc.id,
        user_id: userId,
        page_number: c.page,
        chunk_index: c.index,
        content: c.content,
        embedding: toPgVector(vectors?.[i + j] ?? null),
      }));
      const { error: cErr } = await db.from("document_chunks").insert(rows);
      if (cErr) throw new Error(`Indexation : ${cErr.message}`);
    }

    const update: Partial<DocumentRow> & Record<string, unknown> = {
      page_count: extraction.pageCount || pages.length || null,
      processed_at: new Date().toISOString(),
      status: "ready",
      error_message: ocrWarning,
    };

    if (opts.classify && claudeReady) {
      try {
        const result = await classifyAndDecide(doc, userId, pages.map((p) => p.text).join("\n\n"));
        Object.assign(update, result);
      } catch (err) {
        update.status = "needs_review";
        update.error_message = `Classement IA indisponible : ${claudeErrorMessage(err)}`;
      }
    } else if (opts.classify && !doc.subject_id) {
      update.status = "needs_review";
      update.error_message = "Classement automatique indisponible (API Claude non configurée). Classe ce document manuellement.";
    }

    await db.from("documents").update(update).eq("id", doc.id);
    await logActivity(
      userId,
      "document_processed",
      update.status === "needs_review" ? `« ${doc.title} » attend ta confirmation` : `« ${doc.title} » est prêt`,
      "document",
      doc.id,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[ingest]", documentId, err);
    await db.from("documents").update({ status: "error", error_message: message }).eq("id", documentId);
  } finally {
    running.delete(documentId);
  }
}

async function classifyAndDecide(doc: DocumentRow, userId: string, text: string) {
  const db = getSupabaseAdmin();
  const [{ data: subjects }, { data: chapters }, { data: profile }] = await Promise.all([
    db.from("subjects").select("id,name,description").eq("user_id", userId),
    db.from("chapters").select("id,name,subject_id").eq("user_id", userId),
    db.from("profiles").select("settings").eq("id", userId).maybeSingle<Pick<Profile, "settings">>(),
  ]);
  const subjectsList = (subjects ?? []) as { id: string; name: string; description: string | null }[];
  const chaptersList = (chapters ?? []) as { id: string; name: string; subject_id: string }[];

  const suggestion: AiSuggestion = await classifyDocument({
    filename: doc.original_filename,
    text,
    subjects: subjectsList.map((s) => ({
      ...s,
      chapters: chaptersList.filter((c) => c.subject_id === s.id).map((c) => c.name),
    })),
  });

  const threshold = profile?.settings?.confidenceThreshold ?? 0.75;
  const auto = profile?.settings?.autoClassify ?? true;
  const decision = decideClassification(suggestion, subjectsList, threshold, auto);
  suggestion.subject_id = decision.subjectId;

  const result: Record<string, unknown> = {
    ai_suggestion: suggestion,
    ai_confidence: suggestion.confidence,
    theme: suggestion.theme,
    description: suggestion.description,
    doc_date: suggestion.date,
  };

  // Le document a déjà été rangé manuellement : on garde le choix de l'utilisateur.
  if (doc.subject_id) {
    result.status = "ready";
    return result;
  }

  if (decision.autoApply && decision.subjectId) {
    let chapterId: string | null = null;
    if (decision.chapterName) {
      const existing = findByName(
        chaptersList.filter((c) => c.subject_id === decision.subjectId),
        decision.chapterName,
      );
      if (existing) chapterId = existing.id;
      else {
        const { data: created } = await db
          .from("chapters")
          .insert({ user_id: userId, subject_id: decision.subjectId, name: decision.chapterName.slice(0, 200) })
          .select("id")
          .single();
        chapterId = created?.id ?? null;
      }
    }
    Object.assign(result, {
      subject_id: decision.subjectId,
      category: decision.category,
      chapter_id: chapterId,
      title: suggestion.title || doc.title,
      status: "ready",
    });
  } else {
    result.status = "needs_review";
    result.error_message = null;
  }
  return result;
}
