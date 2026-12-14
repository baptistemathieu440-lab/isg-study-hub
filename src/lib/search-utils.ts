/** Échappe une saisie utilisateur pour un filtre ILIKE PostgREST. */
export function ilikePattern(q: string): string {
  const cleaned = q.replace(/[%_\\]/g, (c) => `\\${c}`).replace(/[,()]/g, " ").trim();
  return `%${cleaned}%`;
}

/** Garde uniquement le surlignage <mark> d'un extrait, tout le reste est échappé. */
export function sanitizeSnippet(snippet: string): string {
  const escaped = snippet
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped.replace(/&lt;mark&gt;/g, "<mark>").replace(/&lt;\/mark&gt;/g, "</mark>");
}
