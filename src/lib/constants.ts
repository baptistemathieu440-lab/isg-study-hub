import type { DocumentCategory } from "./types";

export const CATEGORIES: { value: DocumentCategory; label: string; short: string }[] = [
  { value: "cours", label: "Cours", short: "Cours" },
  { value: "exercices", label: "Exercices", short: "Exercices" },
  { value: "etudes_de_cas", label: "Études de cas", short: "Cas" },
  { value: "examens", label: "Examens", short: "Examens" },
];

export function categoryLabel(c: DocumentCategory | null | undefined) {
  return CATEGORIES.find((x) => x.value === c)?.label ?? "Non classé";
}

export const SUBJECT_COLORS = [
  "#0A84FF", "#5E5CE6", "#BF5AF2", "#FF375F", "#FF9F0A",
  "#FFD60A", "#30D158", "#64D2FF", "#8E8E93", "#AC8E68",
];

export const SUBJECT_ICONS = [
  "book", "briefcase", "chart", "scale", "landmark", "calculator",
  "globe", "megaphone", "users", "lightbulb", "folder", "graduation",
] as const;

export const DEFAULT_SUBJECTS = [
  { name: "Marketing", color: "#FF375F", icon: "megaphone" },
  { name: "Finance", color: "#30D158", icon: "chart" },
  { name: "Management", color: "#0A84FF", icon: "users" },
  { name: "Droit", color: "#5E5CE6", icon: "scale" },
  { name: "Gestion", color: "#FF9F0A", icon: "calculator" },
];

export const ACCEPTED_EXTENSIONS = [
  "pdf", "docx", "pptx", "xlsx", "txt", "md", "png", "jpg", "jpeg", "webp", "gif",
] as const;

export const ACCEPT_ATTR =
  ".pdf,.docx,.pptx,.xlsx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,application/pdf,image/*";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const SHEET_KINDS = [
  { value: "synthetique", label: "Fiche synthétique", group: "fiche" },
  { value: "detaillee", label: "Fiche détaillée", group: "fiche" },
  { value: "definitions", label: "Définitions importantes", group: "fiche" },
  { value: "formules", label: "Formules à connaître", group: "fiche" },
  { value: "concepts", label: "Concepts essentiels", group: "fiche" },
  { value: "comparatif", label: "Tableau comparatif", group: "fiche" },
  { value: "resume_chapitre", label: "Résumé par chapitre", group: "fiche" },
  { value: "exercices", label: "Exercices avec corrigés", group: "entrainement" },
  { value: "etude_de_cas", label: "Étude de cas", group: "entrainement" },
  { value: "reflexion", label: "Questions de réflexion", group: "entrainement" },
  { value: "mise_en_situation", label: "Mise en situation professionnelle", group: "entrainement" },
] as const;

export type SheetKind = (typeof SHEET_KINDS)[number]["value"];

export function sheetKindLabel(kind: string) {
  return SHEET_KINDS.find((k) => k.value === kind)?.label ?? kind;
}
