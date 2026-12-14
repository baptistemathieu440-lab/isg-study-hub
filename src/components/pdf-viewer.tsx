"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Search, ZoomIn, ZoomOut } from "lucide-react";
import { Button, Input, Spinner, cn } from "./ui";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function PdfViewer({
  url,
  initialPage = 1,
  initialQuery = "",
  pagesText,
}: {
  url: string;
  initialPage?: number;
  initialQuery?: string;
  pagesText: { page_number: number; content: string }[];
}) {
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(initialPage);
  const [scale, setScale] = useState(1);
  const [width, setWidth] = useState(800);
  const [query, setQuery] = useState(initialQuery);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(el.clientWidth - 32, 1100)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "ArrowRight") setPage((p) => Math.min(p + 1, numPages || p));
      if (e.key === "ArrowLeft") setPage((p) => Math.max(p - 1, 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [numPages]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return pagesText
      .filter((p) => p.content.toLowerCase().includes(q))
      .map((p) => ({ page: p.page_number, count: p.content.toLowerCase().split(q).length - 1 }));
  }, [query, pagesText]);

  const textRenderer = useCallback(
    ({ str }: { str: string }) => {
      const q = query.trim();
      const safe = str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      if (q.length < 2) return safe;
      return safe.replace(new RegExp(escapeRegExp(q.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")), "gi"), (m) => `<mark>${m}</mark>`);
    },
    [query],
  );

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else containerRef.current?.requestFullscreen?.();
  };

  const go = (p: number) => setPage(Math.max(1, Math.min(numPages || 1, p)));
  const matchIdx = matches.findIndex((m) => m.page === page);

  return (
    <div ref={containerRef} className={cn("flex flex-col overflow-hidden rounded-[14px] border border-line bg-subtle", fullscreen && "rounded-none")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-elevated px-3 py-2">
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Page précédente">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <input
            className="h-8 w-12 rounded-lg border border-line bg-elevated text-center text-sm"
            value={page}
            onChange={(e) => go(Number(e.target.value) || 1)}
            aria-label="Numéro de page"
          />
          <span className="text-sm text-muted">/ {numPages || "…"}</span>
          <Button size="icon" variant="ghost" onClick={() => go(page + 1)} disabled={page >= numPages} aria-label="Page suivante">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={() => setScale((s) => Math.max(0.5, +(s - 0.15).toFixed(2)))} aria-label="Zoom arrière">
            <ZoomOut className="h-4 w-4" />
          </Button>
          <button className="w-12 text-center text-xs text-muted" onClick={() => setScale(1)}>{Math.round(scale * 100)} %</button>
          <Button size="icon" variant="ghost" onClick={() => setScale((s) => Math.min(3, +(s + 0.15).toFixed(2)))} aria-label="Zoom avant">
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>
        <div className="relative ml-auto min-w-[160px] flex-1 sm:max-w-[260px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          <Input
            className="h-8 pl-8 text-[13px]"
            placeholder="Rechercher dans le document"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches.length) {
                const next = matches[(matchIdx + 1) % matches.length] ?? matches[0];
                go(next.page);
              }
            }}
          />
        </div>
        <Button size="icon" variant="ghost" onClick={toggleFullscreen} aria-label="Plein écran">
          {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </Button>
      </div>
      {query.trim().length >= 2 && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-line bg-elevated px-3 py-1.5 text-xs">
          <span className="shrink-0 text-muted">
            {matches.length ? `${matches.reduce((a, m) => a + m.count, 0)} occurrence(s) sur ${matches.length} page(s)` : "Aucune occurrence"}
          </span>
          {matches.map((m) => (
            <button
              key={m.page}
              onClick={() => go(m.page)}
              className={cn("shrink-0 rounded-full px-2 py-0.5", m.page === page ? "bg-accent text-white" : "bg-subtle hover:bg-hover")}
            >
              p. {m.page}
            </button>
          ))}
        </div>
      )}
      <div ref={viewRef} className={cn("overflow-auto p-4", fullscreen ? "h-[calc(100dvh-52px)]" : "h-[72dvh]")}>
        {error ? (
          <p className="py-10 text-center text-sm text-danger">{error}</p>
        ) : (
          <Document
            file={url}
            onLoadSuccess={({ numPages: n }) => {
              setNumPages(n);
              setPage((p) => Math.min(p, n));
            }}
            onLoadError={() => setError("Impossible d'afficher ce PDF. Tu peux le télécharger.")}
            loading={<div className="flex justify-center py-20"><Spinner /></div>}
          >
            <Page
              pageNumber={page}
              width={width * scale}
              customTextRenderer={textRenderer}
              loading={<div className="flex justify-center py-20"><Spinner /></div>}
            />
          </Document>
        )}
      </div>
    </div>
  );
}
