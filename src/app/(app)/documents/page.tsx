"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, FolderOpen, Search, Upload } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useAsync } from "@/lib/client";
import { CATEGORIES } from "@/lib/constants";
import type { DocumentRow } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useDocumentsChanged, useUpload } from "@/components/upload-manager";
import { DOC_LIST_COLUMNS, DocumentList, type DocListItem } from "@/components/document-list";
import { ReviewCard } from "@/components/review-card";
import { Button, EmptyState, Input, PageHeader, Segmented, Select, Spinner } from "@/components/ui";

type View = "all" | "review" | "unclassified" | "favorites";

function DocumentsInner() {
  const supabase = getSupabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const { subjects } = useAppData();
  const { openUpload } = useUpload();
  const [view, setView] = useState<View>((params.get("view") as View) || "all");
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<"recent" | "title" | "viewed">("recent");

  useEffect(() => {
    const v = params.get("view") as View | null;
    if (v) setView(v);
  }, [params]);

  const { data, loading, reload } = useAsync(async () => {
    const [docs, favs, review] = await Promise.all([
      supabase.from("documents").select(DOC_LIST_COLUMNS + ",last_viewed_at").order("created_at", { ascending: false }).limit(1000),
      supabase.from("favorites").select("item_id").eq("item_type", "document"),
      supabase
        .from("documents")
        .select("id,title,file_ext,original_filename,ai_suggestion,error_message")
        .eq("status", "needs_review")
        .order("created_at", { ascending: false }),
    ]);
    return {
      docs: (docs.data ?? []) as unknown as (DocListItem & { last_viewed_at: string | null })[],
      favorites: new Set((favs.data ?? []).map((f) => f.item_id as string)),
      review: (review.data ?? []) as Pick<DocumentRow, "id" | "title" | "file_ext" | "original_filename" | "ai_suggestion" | "error_message">[],
    };
  }, []);
  useDocumentsChanged(() => reload(true));

  const processing = data?.docs.some((d) => d.status === "uploaded" || d.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => reload(true), 3000);
    return () => clearInterval(t);
  }, [processing, reload]);

  const filtered = useMemo(() => {
    let list = data?.docs ?? [];
    if (view === "unclassified") list = list.filter((d) => !d.subject_id);
    if (view === "favorites") list = list.filter((d) => data!.favorites.has(d.id));
    if (subject) list = list.filter((d) => d.subject_id === subject);
    if (category) list = list.filter((d) => d.category === category);
    if (type) list = list.filter((d) => (type === "image" ? ["png", "jpg", "jpeg", "webp", "gif"].includes(d.file_ext) : d.file_ext === type));
    if (q.trim()) {
      const n = q.trim().toLowerCase();
      list = list.filter((d) => d.title.toLowerCase().includes(n) || d.original_filename.toLowerCase().includes(n));
    }
    if (sort === "title") list = [...list].sort((a, b) => a.title.localeCompare(b.title, "fr"));
    if (sort === "viewed") list = [...list].sort((a, b) => (b.last_viewed_at ?? "").localeCompare(a.last_viewed_at ?? ""));
    return list;
  }, [data, view, subject, category, type, q, sort]);

  const changeView = (v: View) => {
    setView(v);
    router.replace(v === "all" ? "/documents" : `/documents?view=${v}`);
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Tous mes documents"
        subtitle={data ? `${data.docs.length} document${data.docs.length > 1 ? "s" : ""}` : undefined}
        actions={
          <Button variant="primary" onClick={() => openUpload()}>
            <Upload className="h-4 w-4" /> Importer
          </Button>
        }
      />

      <Segmented
        className="mb-4"
        value={view}
        onChange={changeView}
        options={[
          { value: "all", label: "Tous" },
          { value: "review", label: `À confirmer${data?.review.length ? ` (${data.review.length})` : ""}` },
          { value: "unclassified", label: "Non classés" },
          { value: "favorites", label: "Favoris" },
        ]}
      />

      {view === "review" ? (
        loading ? (
          <div className="flex justify-center py-16"><Spinner /></div>
        ) : data!.review.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="Tout est classé" description="Les documents dont le classement est incertain apparaîtront ici." />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {data!.review.map((d) => (
              <ReviewCard key={d.id} doc={d} onDone={() => reload(true)} />
            ))}
          </div>
        )
      ) : (
        <>
          <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
              <Input className="pl-9" placeholder="Filtrer par nom…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Select value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option value="">Toutes les matières</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Toutes les catégories</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
            <div className="flex gap-2">
              <Select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Tous types</option>
                <option value="pdf">PDF</option>
                <option value="docx">Word</option>
                <option value="pptx">PowerPoint</option>
                <option value="xlsx">Excel</option>
                <option value="txt">Texte</option>
                <option value="image">Images</option>
              </Select>
              <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Trier">
                <option value="recent">Récents</option>
                <option value="title">A → Z</option>
                <option value="viewed">Consultés</option>
              </Select>
            </div>
          </div>
          {loading ? (
            <div className="flex justify-center py-16"><Spinner /></div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<FolderOpen className="h-5 w-5" />}
              title={data?.docs.length ? "Aucun document ne correspond" : "Ta bibliothèque est vide"}
              description={data?.docs.length ? "Modifie les filtres." : "Importe tes cours : PDF, Word, PowerPoint, Excel, texte ou photos de documents."}
              action={!data?.docs.length && <Button variant="primary" onClick={() => openUpload()}>Importer des documents</Button>}
            />
          ) : (
            <DocumentList docs={filtered} favorites={data!.favorites} onChanged={() => reload(true)} />
          )}
        </>
      )}
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense>
      <DocumentsInner />
    </Suspense>
  );
}
