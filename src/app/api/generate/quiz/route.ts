import { NextResponse } from "next/server";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { claudeModel, getClaude } from "@/lib/ai/anthropic";
import { gatherMaterial } from "@/lib/ai/material";
import { normalizeQuestions } from "@/lib/quiz";
import { logActivity } from "@/lib/ingest/process";
import type { QuestionType } from "@/lib/types";

export const maxDuration = 300;

const Body = z.object({
  subject_id: z.string().uuid().nullable().optional(),
  chapter_id: z.string().uuid().nullable().optional(),
  document_ids: z.array(z.string().uuid()).max(30).optional(),
  topic: z.string().max(300).nullable().optional(),
  count: z.number().int().min(3).max(40),
  difficulty: z.enum(["facile", "moyen", "difficile"]),
  types: z.array(z.enum(["single", "multiple", "true_false"])).min(1),
  is_exam: z.boolean().default(false),
  time_limit_minutes: z.number().int().min(5).max(240).nullable().optional(),
});

const QuizSchema = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      type: z.enum(["single", "multiple", "true_false"]),
      question: z.string(),
      options: z.array(z.string()),
      correct: z.array(z.number().int()).describe("Indices (à partir de 0) des bonnes réponses"),
      explanation: z.string().describe("Explication de la bonne réponse et des erreurs fréquentes"),
      source: z.string().nullable().describe("Référence [Sx] et document/page d'où vient la question"),
    }),
  ),
});

const TYPE_LABEL: Record<QuestionType, string> = {
  single: "choix unique (4 propositions, une seule bonne réponse)",
  multiple: "choix multiples (4 à 5 propositions, plusieurs bonnes réponses possibles)",
  true_false: "vrai/faux (options exactement [\"Vrai\", \"Faux\"])",
};

/** Génère un QCM (ou un examen blanc) à partir des documents. */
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

  const stream = client.messages.stream({
    model: claudeModel(),
    max_tokens: 32000,
    output_config: { effort: "medium", format: zodOutputFormat(QuizSchema) },
    system:
      "Tu conçois des QCM d'entraînement exigeants et exacts pour un étudiant de l'ISG, en français. " +
      "Chaque question porte sur le contenu des documents fournis ; les distracteurs sont plausibles. " +
      "Les explications justifient la bonne réponse en s'appuyant sur le cours.",
    messages: [
      {
        role: "user",
        content:
          `<documents>\n${material.text}\n</documents>\n\n` +
          `Crée ${body.count} questions de difficulté « ${body.difficulty} ».\n` +
          `Types autorisés : ${body.types.map((t) => TYPE_LABEL[t]).join(" ; ")}.\n` +
          (body.topic ? `Thème : ${body.topic}.\n` : "") +
          (body.is_exam ? "Il s'agit d'un examen blanc : couvre l'ensemble du programme fourni de façon équilibrée.\n" : "") +
          "Indique la source de chaque question (ex. « [S4] Chapitre 2, p. 12 »).",
      },
    ],
  });
  const final = await stream.finalMessage();
  if (final.stop_reason === "refusal") throw new HttpError(502, "Claude n'a pas pu générer ce QCM.");
  const text = final.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let parsed: z.infer<typeof QuizSchema>;
  try {
    parsed = QuizSchema.parse(JSON.parse(text));
  } catch {
    throw new HttpError(502, "Le QCM généré est illisible. Réessaie.");
  }
  const questions = normalizeQuestions(parsed.questions, body.types);
  if (!questions.length) throw new HttpError(502, "Aucune question valide n'a été générée. Réessaie.");

  let subjectId = body.subject_id ?? null;
  if (!subjectId) {
    const { data } = await supabase.from("documents").select("subject_id").eq("id", material.documentIds[0]).single();
    subjectId = data?.subject_id ?? null;
  }
  const { data: quiz, error } = await supabase
    .from("quizzes")
    .insert({
      user_id: user.id,
      subject_id: subjectId,
      chapter_id: body.chapter_id ?? null,
      title: (body.is_exam ? "Examen blanc — " : "") + parsed.title.slice(0, 180),
      difficulty: body.difficulty,
      is_exam: body.is_exam,
      time_limit_minutes: body.is_exam ? body.time_limit_minutes ?? 60 : null,
      questions,
    })
    .select("id")
    .single();
  if (error || !quiz) throw new HttpError(500, error?.message ?? "Enregistrement impossible");
  await logActivity(user.id, "quiz_created", `${body.is_exam ? "Examen blanc" : "QCM"} : « ${parsed.title} »`, "quiz", quiz.id);
  return NextResponse.json({ id: quiz.id, count: questions.length });
});
