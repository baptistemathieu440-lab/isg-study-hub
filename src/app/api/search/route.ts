import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { requireUser } from "@/lib/supabase/server";
import { ilikePattern, sanitizeSnippet } from "@/lib/search-utils";
import { embedQuery, toPgVector } from "@/lib/ingest/embed";

/**
 * Recherche globale : matières, chapitres, titres de documents, contenu des fichiers
 * (plein texte français) et, si demandé, recherche sémantique (notions proches).
 */
export const GET = handler(async (req: Request) => {
  const { supabase } = await requireUser();
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
  const deep = url.searchParams.get("deep") === "1";
  if (q.length < 2) return NextResponse.json({ subjects: [], chapters: [], documents: [], content: [], sheets: [] });
  const like = ilikePattern(q);

  const [subjects, chapters, documents, sheets, content] = await Promise.all([
    supabase.from("subjects").select("id,name,color,icon").ilike("name", like).limit(6),
    supabase.from("chapters").select("id,name,subject_id,subjects(name)").ilike("name", like).limit(8),
    supabase
      .from("documents")
      .select("id,title,category,file_ext,subject_id,subjects(name,color)")
      .or(`title.ilike.${like},original_filename.ilike.${like},theme.ilike.${like},description.ilike.${like}`)
      .order("updated_at", { ascending: false })
      .limit(10),
    supabase.from("revision_sheets").select("id,title,kind").ilike("title", like).limit(5),
    supabase.rpc("search_content", { query_text: q, match_count: 20 }),
  ]);

  type Hit = { document_id: string; page_number: number | null; snippet: string; rank: number; kind: "texte" | "sémantique" };
  let hits: Hit[] = ((content.data ?? []) as Omit<Hit, "kind">[]).map((h) => ({ ...h, kind: "texte" as const }));

  if (deep) {
    const embedding = await embedQuery(q);
    if (embedding) {
      const { data } = await supabase.rpc("match_chunks", {
        query_embedding: toPgVector(embedding),
        query_text: q,
        match_count: 10,
      });
      for (const r of (data ?? []) as { document_id: string; page_number: number | null; content: string; similarity: number }[]) {
        if (r.similarity < 0.78) continue;
        if (hits.some((h) => h.document_id === r.document_id && h.page_number === r.page_number)) continue;
        hits.push({ document_id: r.document_id, page_number: r.page_number, snippet: r.content.slice(0, 220) + "…", rank: r.similarity, kind: "sémantique" });
      }
    }
  }

  const ids = [...new Set(hits.map((h) => h.document_id))];
  const { data: docMeta } = ids.length
    ? await supabase.from("documents").select("id,title,file_ext,subjects(name,color)").in("id", ids)
    : { data: [] };
  const meta = new Map((docMeta ?? []).map((d) => [d.id, d]));
  hits = hits.filter((h) => meta.has(h.document_id));

  return NextResponse.json({
    subjects: subjects.data ?? [],
    chapters: chapters.data ?? [],
    documents: documents.data ?? [],
    sheets: sheets.data ?? [],
    content: hits.map((h) => ({
      ...h,
      snippet: sanitizeSnippet(h.snippet),
      document: meta.get(h.document_id),
    })),
  });
});
