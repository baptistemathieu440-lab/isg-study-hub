export type FileKind = "pdf" | "docx" | "pptx" | "xlsx" | "text" | "image" | "unsupported";

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

export function extensionOf(filename: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(filename.trim());
  return m ? m[1].toLowerCase() : "";
}

export function mimeForExtension(ext: string): string {
  return MIME_BY_EXT[ext.toLowerCase()] ?? "application/octet-stream";
}

export function fileKind(ext: string): FileKind {
  switch (ext.toLowerCase()) {
    case "pdf":
      return "pdf";
    case "docx":
      return "docx";
    case "pptx":
      return "pptx";
    case "xlsx":
      return "xlsx";
    case "txt":
    case "md":
      return "text";
    case "png":
    case "jpg":
    case "jpeg":
    case "webp":
    case "gif":
      return "image";
    default:
      return "unsupported";
  }
}

export function isSupportedFilename(filename: string) {
  return fileKind(extensionOf(filename)) !== "unsupported";
}

/** Retire l'extension et nettoie un nom de fichier pour en faire un titre lisible. */
export function titleFromFilename(filename: string): string {
  return filename
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Nom de fichier sûr pour le stockage (pas de chemins, pas de caractères spéciaux). */
export function safeStorageName(filename: string): string {
  const ext = extensionOf(filename);
  const base = filename
    .replace(/\.[a-z0-9]+$/i, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9-_ ]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${base || "document"}${ext ? "." + ext : ""}`;
}

/**
 * Formats Google natifs : exportés vers un format Office équivalent
 * (le fichier original sur Drive n'est jamais modifié).
 */
export const GOOGLE_EXPORTS: Record<string, { mime: string; ext: string }> = {
  "application/vnd.google-apps.document": { mime: MIME_BY_EXT.docx, ext: "docx" },
  "application/vnd.google-apps.presentation": { mime: MIME_BY_EXT.pptx, ext: "pptx" },
  "application/vnd.google-apps.spreadsheet": { mime: MIME_BY_EXT.xlsx, ext: "xlsx" },
};

export function driveTargetFor(name: string, mimeType: string): { ext: string; exportMime?: string } | null {
  const exp = GOOGLE_EXPORTS[mimeType];
  if (exp) return { ext: exp.ext, exportMime: exp.mime };
  if (mimeType.startsWith("application/vnd.google-apps.")) return null;
  const ext = extensionOf(name) || Object.entries(MIME_BY_EXT).find(([, m]) => m === mimeType)?.[0] || "";
  return fileKind(ext) === "unsupported" ? null : { ext };
}
