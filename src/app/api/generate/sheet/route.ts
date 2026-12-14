import { z } from "zod";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { FALLBACK_BETA, claudeErrorMessage, claudeModel, getClaude } from "@/lib/ai/anthropic";
import { gatherMaterial } from "@/lib/ai/material";
import { SHEET_INSTRUCTIONS } from "@/lib/ai/sheet-prompts";
import { citedSources } from "@/lib/ai/rag";
import { sheetKindLabel } from "@/lib/constants";
import { logActivity } from "@/lib/ingest/process";

export const maxDuration = 300;

const Body = z.object({
  kind: z.string().refine((k) => k in SHEET_INSTRUCTIONS, "Type de fiche inconnu"),
  subject_id: z.string().uuid().nullable().optional(),
  chapter_id: z.string().uuid().nullable().optional(),
  document_ids: z.array(z.string().uuid()).max(30).optional(),
  topic: z.string().max(300).nullable().optional(),
  level: z.enum(["debutant", "intermediaire", "avance"]).default("intermediaire"),
});

/** Génère une fiche / un contenu d'entraînement à partir des cours. Flux NDJSON. */
export const POST = handler(async (req: Request) => {
  const { supabase, user } = await requireUser();
  const body = Body.parse(await req.json());
  const client = getClaude();
  let material;
  try {
    material = await gatherMaterial(supabase, body);
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : "Sélection invalide");
  }

  let subjectId = body.subject_id ?? null;
  if (!subjectId && material.documentIds.length) {
    const { data } = await supabase.from("documents").select("subject_id").eq("id", material.documentIds[0]).single();
    subjectId = data?.subject_id ?? null;
  }

  const levelText = { debutant: "débutant (explique simplement)", intermediaire: "intermédiaire", avance: "avancé (approfondis)" }[body.level];
  const prompt =
    `<documents>\n${material.text}\n</documents>\n\n` +
    `Tâche : ${SHEET_INSTRUCTIONS[body.kind]}\n` +
    (body.topic ? `Thème à privilégier : ${body.topic}\n` : "") +
    `Niveau : ${levelText}.\n` +
    "Utilise uniquement le contenu des documents ci-dessus pour les notions de cours et cite tes sources [S1], [S2]… " +
    "Si tu ajoutes un élément qui n'est pas dans les documents (exemple, mise en contexte), signale-le par « (hors cours) ». " +
    "Commence directement par un titre de niveau 1 (# Titre).";

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(encoder.encode(JSON.stringify(o) + "\n"));
      let content = "";
      try {
        const s = client.beta.messages.stream({
          model: claudeModel(),
          max_tokens: 64000,
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          output_config: { effort: "medium" },
          system:
            "Tu es un professeur de l'ISG qui prépare des supports de révision en français, clairs, exacts et bien structurés en Markdown.",
          messages: [{ role: "user", content: prompt }],
        });
        for await (const ev of s) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
            content += ev.delta.text;
            send({ type: "text", text: ev.delta.text });
          }
        }
        const final = await s.finalMessage();
        if (final.stop_reason === "refusal") throw new Error("Claude n'a pas pu générer ce contenu.");
        const title =
          content.match(/^#\s+(.+)$/m)?.[1]?.trim().slice(0, 200) ?? `${sheetKindLabel(body.kind)} — ${material.label}`;
        const { data: saved, error } = await supabase
          .from("revision_sheets")
          .insert({
            user_id: user.id,
            subject_id: subjectId,
            chapter_id: body.chapter_id ?? null,
            document_ids: material.documentIds,
            kind: body.kind,
            title,
            content,
            sources: citedSources(content, material.sources),
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        await logActivity(user.id, "sheet_created", `${sheetKindLabel(body.kind)} : « ${title} »`, "sheet", saved!.id);
        send({ type: "done", id: saved!.id });
      } catch (err) {
        send({ type: "error", error: claudeErrorMessage(err) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
});
