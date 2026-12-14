"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookMarked, FileText, Folder, Hash, Loader2, Search, Sparkles } from "lucide-react";
import { api } from "@/lib/client";
import { categoryLabel } from "@/lib/constants";
import type { DocumentCategory } from "@/lib/types";
import { cn } from "./ui";

interface Results {
  subjects: { id: string; name: string; color: string; icon: string }[];
  chapters: { id: string; name: string; subject_id: string; subjects: { name: string } | null }[];
  documents: { id: string; title: string; category: DocumentCategory | null; subjects: { name: string } | null }[];
  sheets: { id: string; title: string; kind: string }[];
  content: { document_id: string; page_number: number | null; snippet: string; document?: { title: string } }[];
}

interface Item {
  key: string;
  href: string;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  html?: string;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQ("");
      setResults(null);
    }
  }, [open]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        setResults(await api<Results>(`/api/search?q=${encodeURIComponent(q.trim())}`));
        setActive(0);
      } catch {
        setResults(null);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const items: Item[] = results
    ? [
        ...results.subjects.map((s) => ({
          key: `s${s.id}`,
          href: `/subjects/${s.id}`,
          icon: <Folder className="h-4 w-4" style={{ color: s.color }} />,
          title: s.name,
          subtitle: "Matière",
        })),
        ...results.chapters.map((c) => ({
          key: `c${c.id}`,
          href: `/subjects/${c.subject_id}?chapter=${c.id}`,
          icon: <Hash className="h-4 w-4 text-muted" />,
          title: c.name,
          subtitle: `Chapitre · ${c.subjects?.name ?? ""}`,
        })),
        ...results.documents.map((d) => ({
          key: `d${d.id}`,
          href: `/documents/${d.id}`,
          icon: <FileText className="h-4 w-4 text-accent" />,
          title: d.title,
          subtitle: [d.subjects?.name, categoryLabel(d.category)].filter(Boolean).join(" · "),
        })),
        ...results.sheets.map((s) => ({
          key: `f${s.id}`,
          href: `/revisions/sheets/${s.id}`,
          icon: <BookMarked className="h-4 w-4 text-[#BF5AF2]" />,
          title: s.title,
          subtitle: "Fiche de révision",
        })),
        ...results.content.slice(0, 8).map((c, i) => ({
          key: `t${c.document_id}-${c.page_number}-${i}`,
          href: `/documents/${c.document_id}?page=${c.page_number ?? 1}&q=${encodeURIComponent(q.trim())}`,
          icon: <Search className="h-4 w-4 text-muted" />,
          title: c.document?.title ?? "Document",
          subtitle: c.page_number ? `Page ${c.page_number}` : undefined,
          html: c.snippet,
        })),
      ]
    : [];

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[55] flex items-start justify-center px-3 pt-[8vh]" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/25 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-[18px] border border-line bg-elevated shadow-pop animate-pop-in">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-[18px] w-[18px] text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, items.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              }
              if (e.key === "Enter") {
                if (items[active]) go(items[active].href);
                else if (q.trim().length >= 2) go(`/search?q=${encodeURIComponent(q.trim())}`);
              }
            }}
            placeholder="Rechercher une matière, un chapitre, un document, une notion…"
            className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-muted" />}
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {q.trim().length < 2 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              La recherche porte sur les noms et sur le contenu de tous tes documents.
            </p>
          )}
          {results && items.length === 0 && !loading && (
            <p className="px-3 py-6 text-center text-sm text-muted">Aucun résultat pour « {q} ».</p>
          )}
          {items.map((it, i) => (
            <button
              key={it.key}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(it.href)}
              className={cn("flex w-full items-start gap-3 rounded-[10px] px-3 py-2 text-left", i === active && "bg-hover")}
            >
              <span className="mt-0.5">{it.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{it.title}</span>
                {it.subtitle && <span className="block truncate text-xs text-muted">{it.subtitle}</span>}
                {it.html && (
                  <span className="mt-0.5 line-clamp-2 block text-xs text-muted" dangerouslySetInnerHTML={{ __html: it.html }} />
                )}
              </span>
            </button>
          ))}
          {q.trim().length >= 2 && (
            <button
              onClick={() => go(`/search?q=${encodeURIComponent(q.trim())}`)}
              className="mt-1 flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm text-accent hover:bg-hover"
            >
              <Sparkles className="h-4 w-4" /> Recherche avancée (notions proches) pour « {q.trim()} »
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
