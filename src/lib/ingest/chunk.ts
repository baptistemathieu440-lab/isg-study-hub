export interface PageText {
  page: number;
  text: string;
}

export interface Chunk {
  page: number;
  index: number;
  content: string;
}

/** Normalise le texte extrait (espaces, césures de fin de ligne). */
export function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/(\w)-\n(\w)/g, "$1$2")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitSentences(paragraph: string): string[] {
  return paragraph.split(/(?<=[.!?;:])\s+(?=[A-ZÀ-ÖØ-Þ0-9«"(•\-])/u).filter(Boolean);
}

/**
 * Découpage intelligent : par page, puis par paragraphes, en regroupant jusqu'à
 * ~targetChars, avec un recouvrement pour ne pas couper une idée entre deux passages.
 * Chaque passage garde son numéro de page (pour les citations).
 */
export function chunkPages(
  pages: PageText[],
  { targetChars = 1200, maxChars = 1800, overlapChars = 200 } = {},
): Chunk[] {
  const chunks: Chunk[] = [];
  let index = 0;

  for (const { page, text } of pages) {
    const clean = normalizeText(text);
    if (!clean) continue;

    const units: string[] = [];
    for (const para of clean.split(/\n{2,}|\n(?=[•\-–*]\s|\d+[.)]\s|[A-Z][A-Z ]{3,}\n)/u)) {
      const p = para.replace(/\n/g, " ").trim();
      if (!p) continue;
      if (p.length <= maxChars) {
        units.push(p);
      } else {
        let buf = "";
        for (const s of splitSentences(p)) {
          if (s.length > maxChars) {
            if (buf) {
              units.push(buf);
              buf = "";
            }
            for (let i = 0; i < s.length; i += maxChars) units.push(s.slice(i, i + maxChars));
            continue;
          }
          if ((buf + " " + s).length > maxChars && buf) {
            units.push(buf);
            buf = s;
          } else {
            buf = buf ? `${buf} ${s}` : s;
          }
        }
        if (buf) units.push(buf);
      }
    }

    let current = "";
    for (const unit of units) {
      if (current && current.length + unit.length + 1 > targetChars) {
        chunks.push({ page, index: index++, content: current });
        const tail = current.length > overlapChars ? current.slice(-overlapChars) : "";
        const cut = tail.indexOf(" ");
        current = (cut >= 0 ? tail.slice(cut + 1) : tail) + (tail ? " " : "") + unit;
        if (current.length > maxChars) {
          current = unit;
        }
      } else {
        current = current ? `${current}\n${unit}` : unit;
      }
    }
    if (current.trim()) chunks.push({ page, index: index++, content: current });
  }
  return chunks;
}
