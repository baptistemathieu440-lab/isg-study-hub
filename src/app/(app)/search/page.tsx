"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FileText, Folder, Hash, Search, Sparkles } from "lucide-react";
import { api } from "@/lib/client";
import { categoryLabel } from "@/lib/constants";
import type { DocumentCategory } from "@/lib/types";
import { Badge, Card, EmptyState, Input, PageHeader, Spinner } from "@/components/ui";

interface Results {
  subjects: { id: string; name: string; color: string }[];
  chapters: { id: string; name: string; subject_id: string; subjects: { name: string } | null }[];
  documents: { id: string; title: string; category: DocumentCategory | null; subjects: { name: string } | null }[];
  sheets: { id: string; title: string }[];
  content: { document_id: string; page_number: number | null; snippet: string; kind: string; document?: { title: string; subjects: { name: string } | null } }[];
}

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get("q") ?? "";
  const [q, setQ] = useState(initial);
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initial.trim().length < 2) return;
    setLoading(true);
    api<Results>(`/api/search?deep=1&q=${encodeURIComponent(initial)}`)
      .then(setResults)
      .catch(() => setResults(null))
      .finally(() => setLoading(false));
  }, [initial]);

  const total = results ? results.subjects.length + results.chapters.length + results.documents.length + results.sheets.length + results.content.length : 0;

  return (
    <div className="animate-fade-in">
      <PageHeader title="Recherche" subtitle="Dans les noms, les chapitres et le contenu de tous tes documents." />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length >= 2) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
        className="relative mb-6"
      >
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
        <Input className="h-11 pl-10 text-[15px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Une notion, une définition, un mot…" autoFocus />
      </form>
      {loading && <div className="flex justify-center py-16"><Spinner /></div>}
      {!loading && results && total === 0 && <EmptyState icon={<Search className="h-5 w-5" />} title="Aucun résultat" description="Essaie un autre mot ou une formulation plus courte." />}
      {!loading && results && total > 0 && (
        <div className="space-y-6">
          {(results.subjects.length > 0 || results.chapters.length > 0) && (
            <section>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-faint">Matières et chapitres</h2>
              <div className="flex flex-wrap gap-2">
                {results.subjects.map((s) => (
                  <Link key={s.id} href={`/subjects/${s.id}`} className="flex items-center gap-1.5 rounded-full border border-line bg-elevated px-3 py-1.5 text-sm hover:bg-hover">
                    <Folder className="h-3.5 w-3.5" style={{ color: s.color }} /> {s.name}
                  </Link>
                ))}
                {results.chapters.map((c) => (
                  <Link key={c.id} href={`/subjects/${c.subject_id}?chapter=${c.id}`} className="flex items-center gap-1.5 rounded-full border border-line bg-elevated px-3 py-1.5 text-sm hover:bg-hover">
                    <Hash className="h-3.5 w-3.5 text-muted" /> {c.name} <span className="text-muted">· {c.subjects?.name}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {results.documents.length > 0 && (
            <section>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-faint">Documents</h2>
              <Card className="divide-y divide-line">
                {results.documents.map((d) => (
                  <Link key={d.id} href={`/documents/${d.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-hover">
                    <FileText className="h-4 w-4 text-accent" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.title}</span>
                    <span className="text-xs text-muted">{[d.subjects?.name, d.subjects ? categoryLabel(d.category) : null].filter(Boolean).join(" · ")}</span>
                  </Link>
                ))}
              </Card>
            </section>
          )}
          {results.content.length > 0 && (
            <section>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-faint">Dans le contenu des cours</h2>
              <div className="space-y-2">
                {results.content.map((c, i) => (
                  <Link key={i} href={`/documents/${c.document_id}?page=${c.page_number ?? 1}&q=${encodeURIComponent(initial)}`}>
                    <Card className="p-4 transition hover:shadow-card">
                      <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                        <span className="font-medium text-fg">{c.document?.title}</span>
                        {c.page_number && <span>· p. {c.page_number}</span>}
                        {c.document?.subjects?.name && <span>· {c.document.subjects.name}</span>}
                        {c.kind === "sémantique" && <Badge tone="accent"><Sparkles className="h-3 w-3" />notion proche</Badge>}
                      </div>
                      <p className="text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: c.snippet }} />
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {results.sheets.length > 0 && (
            <section>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-faint">Fiches</h2>
              <Card className="divide-y divide-line">
                {results.sheets.map((s) => (
                  <Link key={s.id} href={`/revisions/sheets/${s.id}`} className="block px-4 py-2.5 text-sm hover:bg-hover">{s.title}</Link>
                ))}
              </Card>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}
