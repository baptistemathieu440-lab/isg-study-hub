import "server-only";
import JSZip from "jszip";
import { claudeModel, getClaude } from "@/lib/ai/anthropic";
import { fileKind, type FileKind } from "./file-types";
import type { PageText } from "./chunk";

export interface ExtractionResult {
  kind: FileKind;
  pages: PageText[];
  pageCount: number;
  /** HTML de prévisualisation (Word, Excel) si disponible. */
  usedOcr: boolean;
}

function decodeXmlEntities(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** Texte des diapositives PowerPoint : une "page" par diapositive (+ notes). */
export async function extractPptx(buffer: Buffer): Promise<PageText[]> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));

  const pages: PageText[] = [];
  for (const file of slideFiles) {
    const n = Number(file.match(/(\d+)\.xml$/)![1]);
    const xml = await zip.file(file)!.async("string");
    const paragraphs = xml.split(/<\/a:p>/).map((p) =>
      [...p.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => decodeXmlEntities(m[1])).join(""),
    );
    let text = paragraphs.filter((p) => p.trim()).join("\n");
    const notesFile = zip.file(`ppt/notesSlides/notesSlide${n}.xml`);
    if (notesFile) {
      const notesXml = await notesFile.async("string");
      const notes = [...notesXml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)]
        .map((m) => decodeXmlEntities(m[1]))
        .join(" ")
        .trim();
      if (notes && !/^\d+$/.test(notes)) text += `\n\nNotes : ${notes}`;
    }
    pages.push({ page: n, text });
  }
  return pages;
}

export async function extractDocx(buffer: Buffer): Promise<PageText[]> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer });
  // Word n'a pas de pagination fixe : on découpe en "sections" d'environ 3000 caractères.
  const sections: PageText[] = [];
  const paras = value.split(/\n{2,}/);
  let buf = "";
  for (const p of paras) {
    if (buf.length + p.length > 3000 && buf) {
      sections.push({ page: sections.length + 1, text: buf });
      buf = p;
    } else buf = buf ? `${buf}\n\n${p}` : p;
  }
  if (buf.trim()) sections.push({ page: sections.length + 1, text: buf });
  return sections;
}

export async function extractXlsx(buffer: Buffer): Promise<PageText[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const pages: PageText[] = [];
  wb.eachSheet((sheet, id) => {
    const lines: string[] = [`Feuille : ${sheet.name}`];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const values = (row.values as unknown[])
        .slice(1)
        .map((v) => cellToString(v))
        .join(" | ");
      if (values.replace(/[|\s]/g, "")) lines.push(values);
    });
    pages.push({ page: id, text: lines.join("\n") });
  });
  return pages;
}

function cellToString(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return cellToString(o.result);
    if ("text" in o) return String(o.text);
    if ("richText" in o && Array.isArray(o.richText)) {
      return (o.richText as { text: string }[]).map((r) => r.text).join("");
    }
    if ("formula" in o) return String(o.formula);
    return "";
  }
  return String(v);
}

export async function extractPdf(buffer: Buffer): Promise<{ pages: PageText[]; pageCount: number }> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  return { pages: text.map((t, i) => ({ page: i + 1, text: t })), pageCount: totalPages };
}

/** Un PDF est considéré "scanné" si presque aucune page ne contient de texte. */
export function looksScanned(pages: PageText[]): boolean {
  if (pages.length === 0) return true;
  const withText = pages.filter((p) => p.text.replace(/\s/g, "").length > 40).length;
  return withText / pages.length < 0.2;
}

const OCR_PROMPT =
  "Transcris fidèlement tout le texte visible de ce document universitaire, en français si c'est sa langue. " +
  "Conserve les titres, listes, formules et tableaux (en Markdown). N'ajoute aucun commentaire. " +
  "Pour un document de plusieurs pages, commence chaque page par une ligne exacte « === Page N === ».";

function splitOcrPages(text: string): PageText[] {
  const parts = text.split(/^=== Page (\d+) ===\s*$/m);
  if (parts.length < 3) return [{ page: 1, text: text.trim() }];
  const pages: PageText[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    pages.push({ page: Number(parts[i]), text: (parts[i + 1] ?? "").trim() });
  }
  return pages;
}

/** OCR via la vision de Claude (images et PDF scannés). */
export async function ocrWithClaude(buffer: Buffer, mime: string): Promise<PageText[]> {
  const client = getClaude();
  const data = buffer.toString("base64");
  const source =
    mime === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data } } as const)
      : ({
          type: "image",
          source: {
            type: "base64",
            media_type: mime as "image/png" | "image/jpeg" | "image/webp" | "image/gif",
            data,
          },
        } as const);
  const stream = client.messages.stream({
    model: claudeModel(),
    max_tokens: 64000,
    output_config: { effort: "low" },
    messages: [{ role: "user", content: [source, { type: "text", text: OCR_PROMPT }] }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Claude a refusé de transcrire ce document.");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return splitOcrPages(text);
}

export async function extractDocument(
  buffer: Buffer,
  ext: string,
  mime: string,
  opts: { allowOcr: boolean },
): Promise<ExtractionResult> {
  const kind = fileKind(ext);
  switch (kind) {
    case "pdf": {
      const { pages, pageCount } = await extractPdf(buffer);
      if (looksScanned(pages) && opts.allowOcr && buffer.length < 30 * 1024 * 1024) {
        const ocr = await ocrWithClaude(buffer, "application/pdf");
        return { kind, pages: ocr, pageCount, usedOcr: true };
      }
      return { kind, pages, pageCount, usedOcr: false };
    }
    case "docx": {
      const pages = await extractDocx(buffer);
      return { kind, pages, pageCount: pages.length, usedOcr: false };
    }
    case "pptx": {
      const pages = await extractPptx(buffer);
      return { kind, pages, pageCount: pages.length, usedOcr: false };
    }
    case "xlsx": {
      const pages = await extractXlsx(buffer);
      return { kind, pages, pageCount: pages.length, usedOcr: false };
    }
    case "text": {
      const text = buffer.toString("utf8");
      return { kind, pages: [{ page: 1, text }], pageCount: 1, usedOcr: false };
    }
    case "image": {
      if (!opts.allowOcr) return { kind, pages: [], pageCount: 1, usedOcr: false };
      const pages = await ocrWithClaude(buffer, mime);
      return { kind, pages, pageCount: 1, usedOcr: true };
    }
    default:
      throw new Error("Format de fichier non pris en charge.");
  }
}
