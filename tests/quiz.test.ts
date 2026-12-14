import { describe, expect, it } from "vitest";
import { isCorrect, normalizeQuestions, scoreQuiz } from "@/lib/quiz";

describe("normalizeQuestions", () => {
  it("écarte les questions incohérentes et force Vrai/Faux", () => {
    const qs = normalizeQuestions(
      [
        { type: "single", question: "Q1", options: ["a", "b", "c"], correct: [1], explanation: "e" },
        { type: "single", question: "Q2", options: ["a", "b"], correct: [5], explanation: "" },
        { type: "true_false", question: "Q3", options: ["x"], correct: [0], explanation: "" },
        { type: "single", question: "Q4", options: ["a", "b", "c"], correct: [0, 2], explanation: "" },
      ],
      ["single", "multiple", "true_false"],
    );
    expect(qs.map((q) => q.question)).toEqual(["Q1", "Q3", "Q4"]);
    expect(qs[1].options).toEqual(["Vrai", "Faux"]);
    expect(qs[2].type).toBe("multiple");
  });
});

describe("scoreQuiz", () => {
  const qs = normalizeQuestions(
    [
      { type: "single", question: "A", options: ["1", "2"], correct: [0], explanation: "" },
      { type: "multiple", question: "B", options: ["1", "2", "3"], correct: [0, 2], explanation: "" },
    ],
    ["single", "multiple"],
  );
  it("exige toutes les bonnes réponses pour un choix multiple", () => {
    expect(isCorrect(qs[1], [2, 0])).toBe(true);
    expect(isCorrect(qs[1], [0])).toBe(false);
    expect(isCorrect(qs[1], undefined)).toBe(false);
  });
  it("calcule score et pourcentage", () => {
    expect(scoreQuiz(qs, { q1: [0], q2: [0] })).toEqual({ score: 1, total: 2, percent: 50 });
  });
});
