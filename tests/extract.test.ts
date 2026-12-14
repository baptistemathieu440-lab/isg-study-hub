import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import ExcelJS from "exceljs";
import { extractPdf, extractPptx, extractXlsx, looksScanned } from "@/lib/ingest/extract";

function minimalPdf(pages: string[]): Buffer {
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((text, i) => {
    const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

describe("extraction de texte", () => {
  it("PDF : un texte par page", async () => {
    const { pages, pageCount } = await extractPdf(minimalPdf(["Bilan comptable", "Compte de resultat"]));
    expect(pageCount).toBe(2);
    expect(pages[0].text).toContain("Bilan comptable");
    expect(pages[1]).toMatchObject({ page: 2 });
    expect(pages[1].text).toContain("Compte de resultat");
  });

  it("PowerPoint : une page par diapositive, dans l'ordre", async () => {
    const zip = new JSZip();
    const slide = (t: string) =>
      `<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p><a:p><a:r><a:t>Détail &amp; suite</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
    zip.file("ppt/slides/slide2.xml", slide("Le mix marketing"));
    zip.file("ppt/slides/slide10.xml", slide("Conclusion"));
    zip.file("ppt/slides/slide1.xml", slide("Introduction"));
    const pages = await extractPptx(await zip.generateAsync({ type: "nodebuffer" }));
    expect(pages.map((p) => p.page)).toEqual([1, 2, 10]);
    expect(pages[1].text).toBe("Le mix marketing\nDétail & suite");
  });

  it("Excel : une page par feuille", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Ratios");
    ws.addRow(["Ratio", "Valeur"]);
    ws.addRow(["ROE", 0.12]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const pages = await extractXlsx(buf);
    expect(pages[0].text).toContain("Feuille : Ratios");
    expect(pages[0].text).toContain("ROE | 0.12");
  });

  it("détecte un PDF scanné (sans texte)", () => {
    expect(looksScanned([{ page: 1, text: "" }, { page: 2, text: " " }])).toBe(true);
    expect(looksScanned([{ page: 1, text: "x".repeat(200) }])).toBe(false);
  });
});
