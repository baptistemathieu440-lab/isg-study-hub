import { describe, expect, it } from "vitest";
import { decideClassification, findByName, normalizeName } from "@/lib/ai/classification-logic";
import type { AiSuggestion } from "@/lib/types";

const subjects = [
  { id: "fin", name: "Finance" },
  { id: "mkt", name: "Marketing" },
  { id: "dr", name: "Droit des affaires" },
];

const base: AiSuggestion = {
  subject_id: null,
  subject_name: "Finance",
  is_new_subject: false,
  category: "cours",
  chapter: "Analyse financière",
  title: "Chapitre 3 - Analyse financière",
  theme: "Analyse financière",
  date: null,
  description: "Cours sur l'analyse financière",
  confidence: 0.92,
  reasoning: "Nom de fichier explicite",
};

describe("normalizeName / findByName", () => {
  it("ignore accents, casse et ponctuation", () => {
    expect(normalizeName("  Études  de CAS ! ")).toBe("etudes de cas");
    expect(findByName(subjects, "finance")?.id).toBe("fin");
    expect(findByName(subjects, "Droit")?.id).toBe("dr");
    expect(findByName(subjects, "Comptabilité")).toBeUndefined();
  });
});

describe("decideClassification", () => {
  it("range automatiquement quand la confiance est suffisante et la matière existe", () => {
    const d = decideClassification(base, subjects, 0.75);
    expect(d).toMatchObject({ autoApply: true, subjectId: "fin", category: "cours", chapterName: "Analyse financière" });
  });

  it("demande confirmation si la confiance est sous le seuil", () => {
    const d = decideClassification({ ...base, confidence: 0.5 }, subjects, 0.75);
    expect(d.autoApply).toBe(false);
    expect(d.subjectId).toBe("fin");
  });

  it("demande confirmation pour une nouvelle matière", () => {
    const d = decideClassification({ ...base, subject_name: "Comptabilité", is_new_subject: true }, subjects, 0.5);
    expect(d.autoApply).toBe(false);
    expect(d.subjectId).toBeNull();
    expect(d.reason).toContain("Comptabilité");
  });

  it("respecte la désactivation du classement automatique", () => {
    expect(decideClassification(base, subjects, 0.75, false).autoApply).toBe(false);
  });
});
