import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { embedQuery, toPgVector } from "@/lib/ingest/embed";
import type { ChatScope, DocumentCategory, SourceRef } from "@/lib/types";

interface MatchRow {
  chunk_id: number;
  document_id: string;
  page_number: number | null;
  content: string;
  score: number;
}

interface DocMeta {
  id: string;
  title: string;
  subject: string | null;
  chapter: string | null;
}

async function loadDocMeta(supabase: SupabaseClient, ids: string[]): Promise<Map<string, DocMeta>> {
  if (!ids.length) return new Map();
  const { data } = await supabase
    .from("documents")
    .select("id,title,subjects(name),chapters(name)")
    .in("id", ids);
  const map = new Map<string, DocMeta>();
  for (const d of (data ?? []) as unknown as {
    id: string;
    title: string;
    subjects: { name: string } | null;
    chapters: { name: string } | null;
  }[]) {
    map.set(d.id, { id: d.id, title: d.title, subject: d.subjects?.name ?? null, chapter: d.chapters?.name ?? null });
  }
  return map;
}

export interface RetrievedContext {
  sources: SourceRef[];
  /** Bloc de contexte à transmettre à Claude. */
  contextText: string;
  mode: "passages" | "full_document" | "none";
}

const FULL_DOC_LIMIT = 300_000;

/**
 * Récupère le contexte documentaire pertinent (RAG) :
 * - document unique : le texte intégral si sa taille le permet (sinon les meilleurs passages) ;
 * - sinon : recherche hybride (sémantique + plein texte) filtrée par matière / catégorie.
 */
export async function retrieveContext(
  supabase: SupabaseClient,
  query: string,
  scope: ChatScope,
  matchCount = 14,
): Promise<RetrievedContext> {
  if (scope.type === "document") {
    const { data: pages } = await supabase
      .from("document_pages")
      .select("page_number,content")
      .eq("document_id", scope.document_id)
      .order("page_number");
    const total = (pages ?? []).reduce((n, p) => n + p.content.length, 0);
    if (pages && pages.length && total <= FULL_DOC_LIMIT) {
      const meta = (await loadDocMeta(supabase, [scope.document_id])).get(scope.document_id);
      const sources: SourceRef[] = pages.map((p, i) => ({
        index: i + 1,
        document_id: scope.document_id,
        title: meta?.title ?? "Document",
        subject: meta?.subject ?? null,
        chapter: meta?.chapter ?? null,
        page: p.page_number,
        excerpt: p.content.slice(0, 280),
      }));
      const contextText = sources
        .map((s, i) => `<source id="S${s.index}" document="${s.title}" page="${s.page}">\n${pages[i].content}\n</source>`)
        .join("\n\n");
      return { sources, contextText, mode: "full_document" };
    }
  }

  const embedding = await embedQuery(query);
  const { data, error } = await supabase.rpc("match_chunks", {
    query_embedding: toPgVector(embedding),
    query_text: query,
    match_count: matchCount,
    filter_subject: scope.type === "subject" ? scope.subject_id : null,
    filter_document: scope.type === "document" ? scope.document_id : null,
    filter_category: scope.type === "subject" ? ((scope.category ?? null) as DocumentCategory | null) : null,
  });
  if (error) throw new Error(`Recherche documentaire : ${error.message}`);
  const rows = ((data ?? []) as MatchRow[]).filter((r) => r.score > 0.05);
  if (!rows.length) return { sources: [], contextText: "", mode: "none" };

  const meta = await loadDocMeta(supabase, [...new Set(rows.map((r) => r.document_id))]);
  const sources: SourceRef[] = rows.map((r, i) => {
    const m = meta.get(r.document_id);
    return {
      index: i + 1,
      document_id: r.document_id,
      title: m?.title ?? "Document",
      subject: m?.subject ?? null,
      chapter: m?.chapter ?? null,
      page: r.page_number,
      excerpt: r.content.slice(0, 280),
    };
  });
  const contextText = rows
    .map((r, i) => {
      const s = sources[i];
      return `<source id="S${s.index}" document="${s.title}" matiere="${s.subject ?? "—"}" chapitre="${
        s.chapter ?? "—"
      }" page="${s.page ?? "—"}">\n${r.content}\n</source>`;
    })
    .join("\n\n");
  return { sources, contextText, mode: "passages" };
}

/** Garde uniquement les sources effectivement citées ([S3]) dans la réponse. */
export function citedSources(answer: string, sources: SourceRef[]): SourceRef[] {
  const cited = new Set([...answer.matchAll(/\[S(\d+)\]/g)].map((m) => Number(m[1])));
  return sources.filter((s) => cited.has(s.index));
}

export const TUTOR_SYSTEM_PROMPT = `Tu es l'assistant pédagogique d'ISG Study Hub, l'espace de travail personnel d'un étudiant en Bachelor Business & Management à l'ISG. Tu réponds en français, avec clarté et bienveillance, en t'adaptant au niveau demandé (tu peux expliquer une notion « comme si je la découvrais »).

Règles de fiabilité, à respecter strictement :
1. Appuie-toi en priorité sur les extraits des documents de l'étudiant fournis dans <documents>.
2. Chaque affirmation tirée de ces documents est suivie de sa référence entre crochets, par exemple [S2] ou [S2][S5]. N'utilise que les identifiants présents dans <documents>.
3. N'affirme jamais qu'une information figure dans les cours si elle n'est pas dans les extraits.
4. Si les documents ne contiennent pas la réponse (ou seulement en partie), dis-le clairement (« Je n'ai pas trouvé cela dans tes documents. ») puis, si c'est utile, complète dans une section distincte intitulée « **En complément (connaissances générales)** », sans référence [S].
5. Mets en forme en Markdown : titres courts, listes, tableaux comparatifs si pertinent, formules lisibles.
6. Sois concis par défaut ; développe quand l'étudiant le demande.`;
