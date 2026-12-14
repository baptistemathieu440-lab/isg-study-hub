import type { AiSuggestion, DocumentCategory } from "@/lib/types";

export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function findByName<T extends { name: string }>(items: T[], name: string | null | undefined): T | undefined {
  if (!name) return undefined;
  const n = normalizeName(name);
  if (!n) return undefined;
  return (
    items.find((i) => normalizeName(i.name) === n) ??
    items.find((i) => {
      const m = normalizeName(i.name);
      return m.length >= 4 && n.length >= 4 && (m.includes(n) || n.includes(m));
    })
  );
}

export interface ClassificationDecision {
  autoApply: boolean;
  subjectId: string | null;
  category: DocumentCategory;
  chapterName: string | null;
  reason: string;
}

/**
 * Décide si la suggestion de l'IA peut être appliquée automatiquement.
 * Règles : confiance ≥ seuil ET matière existante. Une nouvelle matière ou un doute
 * => l'utilisateur doit confirmer.
 */
export function decideClassification(
  s: AiSuggestion,
  subjects: { id: string; name: string }[],
  threshold: number,
  autoClassify = true,
): ClassificationDecision {
  const matched =
    (s.subject_id ? subjects.find((x) => x.id === s.subject_id) : undefined) ??
    findByName(subjects, s.subject_name);
  const base = {
    subjectId: matched?.id ?? null,
    category: s.category,
    chapterName: s.chapter?.trim() || null,
  };
  if (!autoClassify) return { ...base, autoApply: false, reason: "Classement automatique désactivé" };
  if (!matched) {
    return { ...base, autoApply: false, reason: `Nouvelle matière proposée : « ${s.subject_name} »` };
  }
  if (s.confidence < threshold) {
    return {
      ...base,
      autoApply: false,
      reason: `Confiance de l'IA insuffisante (${Math.round(s.confidence * 100)} %)`,
    };
  }
  return { ...base, autoApply: true, reason: "Classement appliqué automatiquement" };
}
