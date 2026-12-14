import { describe, expect, it } from "vitest";
import { chunkPages, normalizeText } from "@/lib/ingest/chunk";

describe("normalizeText", () => {
  it("recolle les mots coupés en fin de ligne et compacte les espaces", () => {
    expect(normalizeText("analy-\nse   financière\n\n\n\nfin")).toBe("analyse financière\n\nfin");
  });
});

describe("chunkPages", () => {
  it("conserve le numéro de page de chaque passage", () => {
    const chunks = chunkPages([
      { page: 1, text: "Introduction au marketing." },
      { page: 2, text: "Le mix marketing comprend quatre variables." },
    ]);
    expect(chunks.map((c) => c.page)).toEqual([1, 2]);
    expect(chunks.map((c) => c.index)).toEqual([0, 1]);
  });

  it("découpe un long texte en passages de taille bornée", () => {
    const para = "La rentabilité financière mesure le rendement des capitaux propres. ".repeat(80);
    const chunks = chunkPages([{ page: 3, text: para }], { targetChars: 800, maxChars: 1200, overlapChars: 100 });
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) {
      expect(c.content.length).toBeLessThanOrEqual(1400);
      expect(c.page).toBe(3);
    }
  });

  it("ignore les pages vides", () => {
    expect(chunkPages([{ page: 1, text: "   \n " }])).toEqual([]);
  });
});
