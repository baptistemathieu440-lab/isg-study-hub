// Copie le worker de pdf.js (version utilisée par react-pdf) dans /public.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
try {
  const reactPdfDir = dirname(require.resolve("react-pdf/package.json"));
  const req = createRequire(join(reactPdfDir, "package.json"));
  const src = join(dirname(req.resolve("pdfjs-dist/package.json")), "build", "pdf.worker.min.mjs");
  if (!existsSync("public")) mkdirSync("public");
  copyFileSync(src, "public/pdf.worker.min.mjs");
  console.log("pdf.worker.min.mjs copié dans public/");
} catch (err) {
  console.warn("Impossible de copier le worker PDF :", err.message);
}
