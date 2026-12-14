import type { QuestionType, QuizQuestion } from "./types";

export interface RawQuestion {
  type: string;
  question: string;
  options: string[];
  correct: number[];
  explanation: string;
  source?: string | null;
}

/** Valide et nettoie les questions générées ; écarte celles qui sont incohérentes. */
export function normalizeQuestions(raw: RawQuestion[], allowed: QuestionType[]): QuizQuestion[] {
  const out: QuizQuestion[] = [];
  raw.forEach((q, i) => {
    let type = (["single", "multiple", "true_false"].includes(q.type) ? q.type : "single") as QuestionType;
    if (!allowed.includes(type)) type = allowed[0] ?? "single";
    let options = (q.options ?? []).map((o) => String(o).trim()).filter(Boolean);
    if (type === "true_false") options = ["Vrai", "Faux"];
    const correct = [...new Set((q.correct ?? []).filter((c) => Number.isInteger(c) && c >= 0 && c < options.length))];
    if (!q.question?.trim() || options.length < 2 || correct.length === 0) return;
    if ((type === "single" || type === "true_false") && correct.length !== 1) {
      if (correct.length > 1) type = "multiple";
    }
    out.push({
      id: `q${i + 1}`,
      type,
      question: q.question.trim(),
      options,
      correct: correct.sort((a, b) => a - b),
      explanation: q.explanation?.trim() || "",
      source: q.source?.trim() || null,
    });
  });
  return out;
}

export function isCorrect(q: QuizQuestion, answer: number[] | undefined): boolean {
  if (!answer || answer.length === 0) return false;
  const a = [...new Set(answer)].sort((x, y) => x - y);
  return a.length === q.correct.length && a.every((v, i) => v === q.correct[i]);
}

export function scoreQuiz(questions: QuizQuestion[], answers: Record<string, number[]>) {
  const score = questions.filter((q) => isCorrect(q, answers[q.id])).length;
  return { score, total: questions.length, percent: questions.length ? Math.round((score / questions.length) * 100) : 0 };
}
