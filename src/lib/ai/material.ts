import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SourceRef } from "@/lib/types";
import { retrieveContext } from "./rag";

export interface MaterialRequest {
  subject_id?: string | null;
  chapter_id?: string | null;
  document_ids?: string[];
  topic?: string | null;
}

export interface Material {
  text: string;
  sources: SourceRef[];
  documentIds: string[];
  label: string;
}

const MAX_CHARS = 350_000;

/**
 * Rassemble le contenu de cours pour générer fiches, exercices ou QCM.
 * Priorité : documents choisis > chapitre > matière. Si le volume dépasse la limite,
 * on se rabat sur les passages les plus pertinents pour le thème demandé.
 */
export async function gatherMaterial(supabase: SupabaseClient, req: MaterialRequest): Promise<Material> {
  let query = supabase.from("documents").select("id,title,subject_id,subjects(name),chapters(name)").eq("status", "ready");
  if (req.document_ids?.length) query = query.in("id", req.document_ids);
  else if (req.chapter_id) query = query.eq("chapter_id", req.chapter_id);
  else if (req.subject_id) query = query.eq("subject_id", req.subject_id);
  else throw new Error("Choisis une matière, un chapitre ou des documents.");

  const { data: docs } = await query.limit(60);
  const documents = (docs ?? []) as unknown as {
    id: string;
    title: string;
    subjects: { name: string } | null;
    chapters: { name: string } | null;
  }[];
  if (!documents.length) throw new Error("Aucun document prêt dans cette sélection.");

  const ids = documents.map((d) => d.id);
  const { data: pages } = await supabase
    .from("document_pages")
    .select("document_id,page_number,content")
    .in("document_id", ids)
    .order("page_number")
    .limit(5000);

  const total = (pages ?? []).reduce((n, p) => n + p.content.length, 0);
  const label = documents.length === 1
    ? `« ${documents[0].title} »`
    : `${documents.length} documents (${documents[0].subjects?.name ?? "matière"})`;

  if (pages && total > 0 && total <= MAX_CHARS) {
    const meta = new Map(documents.map((d) => [d.id, d]));
    const sources: SourceRef[] = [];
    const parts: string[] = [];
    for (const p of pages) {
      const d = meta.get(p.document_id)!;
      const index = sources.length + 1;
      sources.push({
        index,
        document_id: p.document_id,
        title: d.title,
        subject: d.subjects?.name ?? null,
        chapter: d.chapters?.name ?? null,
        page: p.page_number,
        excerpt: p.content.slice(0, 200),
      });
      parts.push(`<source id="S${index}" document="${d.title}" page="${p.page_number}">\n${p.content}\n</source>`);
    }
    return { text: parts.join("\n\n"), sources, documentIds: ids, label };
  }

  // Trop volumineux : on sélectionne les passages les plus pertinents.
  const ctx = await retrieveContext(
    supabase,
    req.topic || documents.map((d) => d.chapters?.name ?? d.title).join(", "),
    req.subject_id ? { type: "subject", subject_id: req.subject_id } : { type: "all" },
    60,
  );
  if (!ctx.contextText) throw new Error("Le contenu de ces documents n'a pas encore été extrait.");
  return { text: ctx.contextText, sources: ctx.sources, documentIds: ids, label };
}
