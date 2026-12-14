import { describe, expect, it } from "vitest";
import { driveTargetFor, extensionOf, fileKind, isSupportedFilename, safeStorageName, titleFromFilename } from "@/lib/ingest/file-types";
import { ilikePattern, sanitizeSnippet } from "@/lib/search-utils";

describe("types de fichiers", () => {
  it("reconnaît les formats pris en charge", () => {
    expect(extensionOf("Cours.PDF")).toBe("pdf");
    expect(fileKind("pptx")).toBe("pptx");
    expect(isSupportedFilename("scan.jpeg")).toBe(true);
    expect(isSupportedFilename("archive.zip")).toBe(false);
  });
  it("produit des titres et noms de stockage sûrs", () => {
    expect(titleFromFilename("Chapitre_3 - Analyse financière.pdf")).toBe("Chapitre 3 - Analyse financière");
    expect(safeStorageName("../../Chapitre 3 é?.pdf")).toBe("Chapitre-3-e.pdf");
  });
  it("exporte les formats Google natifs vers Office, sans toucher l'original", () => {
    expect(driveTargetFor("Notes", "application/vnd.google-apps.document")).toEqual({
      ext: "docx",
      exportMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    expect(driveTargetFor("Dossier", "application/vnd.google-apps.folder")).toBeNull();
    expect(driveTargetFor("td.pdf", "application/pdf")).toEqual({ ext: "pdf" });
  });
});

describe("sécurité de la recherche", () => {
  it("échappe les jokers ILIKE et les séparateurs PostgREST", () => {
    expect(ilikePattern("100%_vrai,(x)")).toBe("%100\\%\\_vrai  x%");
  });
  it("n'autorise que <mark> dans les extraits", () => {
    expect(sanitizeSnippet('<mark>bilan</mark><img src=x onerror="alert(1)">')).toBe(
      '<mark>bilan</mark>&lt;img src=x onerror="alert(1)"&gt;',
    );
  });
});
