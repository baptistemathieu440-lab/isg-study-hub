import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Prévisualisation des formats non-PDF :
 * Word => HTML fidèle (mammoth) ; PowerPoint / Excel / texte => contenu extrait par page.
 */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { supabase } = await requireUser();
  const { data: doc } = await supabase
    .from("documents")
    .select("id,file_ext,storage_path")
    .eq("id", id)
    .single();
  if (!doc) throw new HttpError(404, "Document introuvable");

  if (doc.file_ext === "docx") {
    const { data: blob, error } = await supabase.storage.from("documents").download(doc.storage_path);
    if (error || !blob) throw new HttpError(404, "Fichier introuvable");
    const mammoth = await import("mammoth");
    const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(await blob.arrayBuffer()) });
    // Le HTML de mammoth ne contient pas de scripts ; on retire tout de même les attributs à risque.
    const safe = value.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "");
    return NextResponse.json({ type: "html", html: safe });
  }

  const { data: pages } = await supabase
    .from("document_pages")
    .select("page_number,content")
    .eq("document_id", id)
    .order("page_number");
  const label = doc.file_ext === "pptx" ? "Diapositive" : doc.file_ext === "xlsx" ? "Feuille" : "Page";

  if (doc.file_ext === "xlsx") {
    const html = (pages ?? [])
      .map((p) => {
        const [title, ...rows] = p.content.split("\n");
        const body = rows
          .map((r: string) => `<tr>${r.split(" | ").map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
          .join("");
        return `<section><h3>${escapeHtml(title)}</h3><div class="table-wrap"><table>${body}</table></div></section>`;
      })
      .join("");
    return NextResponse.json({ type: "html", html });
  }

  return NextResponse.json({
    type: "pages",
    label,
    pages: (pages ?? []).map((p) => ({ page: p.page_number, content: p.content })),
  });
});
