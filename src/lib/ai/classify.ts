import "server-only";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { claudeModel, getClaude } from "./anthropic";
import type { AiSuggestion } from "@/lib/types";

const SuggestionSchema = z.object({
  subject_name: z.string().describe("Nom de la matière (existante si possible)"),
  is_new_subject: z.boolean(),
  category: z.enum(["cours", "exercices", "etudes_de_cas", "examens"]),
  chapter: z.string().nullable().describe("Nom du chapitre, sans numéro si possible, ou null"),
  title: z.string(),
  theme: z.string().nullable(),
  date: z.string().nullable().describe("Date au format AAAA-MM-JJ si elle figure dans le document, sinon null"),
  description: z.string().describe("Courte description (1 à 2 phrases)"),
  confidence: z.number().describe("Confiance globale entre 0 et 1"),
  reasoning: z.string().describe("Justification courte"),
});

export interface ClassifyInput {
  filename: string;
  text: string;
  subjects: { id: string; name: string; description: string | null; chapters: string[] }[];
}

/** Analyse un document avec Claude et propose un classement. */
export async function classifyDocument(input: ClassifyInput): Promise<AiSuggestion> {
  const client = getClaude();
  const subjectList = input.subjects.length
    ? input.subjects
        .map(
          (s) =>
            `- ${s.name}${s.description ? ` (${s.description})` : ""}${
              s.chapters.length ? ` — chapitres : ${s.chapters.join(" ; ")}` : ""
            }`,
        )
        .join("\n")
    : "(aucune matière pour l'instant)";

  const excerpt = input.text.slice(0, 12000);
  const response = await client.messages.parse({
    model: claudeModel(),
    max_tokens: 4000,
    output_config: { effort: "low", format: zodOutputFormat(SuggestionSchema) },
    system:
      "Tu classes les documents d'un étudiant en Bachelor Business & Management (ISG). " +
      "Réponds uniquement à partir du nom de fichier et du contenu fourni. " +
      "Catégories : cours (support de cours, chapitre, slides), exercices (TD, séries d'exercices, corrigés), " +
      "etudes_de_cas (cas d'entreprise), examens (partiels, annales, sujets d'examen). " +
      "Choisis de préférence une matière existante (écris son nom exactement). " +
      "Mets is_new_subject à true seulement si aucune matière existante ne convient. " +
      "Si un chapitre existant correspond, réutilise son nom exact. " +
      "La confiance doit être basse (< 0,6) si le contenu est vide, ambigu ou couvre plusieurs matières.",
    messages: [
      {
        role: "user",
        content:
          `Matières existantes :\n${subjectList}\n\n` +
          `Nom du fichier : ${input.filename}\n\n` +
          `Contenu (extrait) :\n"""\n${excerpt || "(aucun texte extrait)"}\n"""`,
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new Error("Claude a refusé d'analyser ce document.");
  const out = response.parsed_output;
  if (!out) throw new Error("Réponse de classement illisible.");

  const date = out.date && /^\d{4}-\d{2}-\d{2}$/.test(out.date) ? out.date : null;
  return {
    subject_id: null,
    subject_name: out.subject_name.trim(),
    is_new_subject: out.is_new_subject,
    category: out.category,
    chapter: out.chapter?.trim() || null,
    title: out.title.trim() || input.filename,
    theme: out.theme,
    date,
    description: out.description,
    confidence: Math.max(0, Math.min(1, out.confidence)),
    reasoning: out.reasoning,
  };
}
