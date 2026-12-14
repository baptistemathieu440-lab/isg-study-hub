"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Link from "next/link";
import type { SourceRef } from "@/lib/types";

/** Rendu Markdown sûr (pas de HTML brut) ; les références [S3] deviennent des liens vers la source. */
export function Markdown({ content, sources }: { content: string; sources?: SourceRef[] }) {
  const withRefs = sources?.length
    ? content.replace(/\[S(\d+)\]/g, (m, n) => {
        const s = sources.find((x) => x.index === Number(n));
        return s ? `[${m}](/documents/${s.document_id}?page=${s.page ?? 1}#S${n})` : m;
      })
    : content;
  return (
    <div className="prose-app">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const ref = typeof children === "string" || Array.isArray(children) ? String(children) : "";
            if (href?.startsWith("/documents/") && /^\[S\d+\]$/.test(ref)) {
              const n = ref.slice(2, -1);
              const s = sources?.find((x) => x.index === Number(n));
              return (
                <Link
                  href={href}
                  title={s ? `${s.title}${s.page ? ` — p. ${s.page}` : ""}` : undefined}
                  className="mx-0.5 inline-flex -translate-y-px items-center rounded-md bg-accent-soft px-1 text-[0.75em] font-semibold text-accent no-underline"
                >
                  {n}
                </Link>
              );
            }
            const external = href && /^https?:/.test(href);
            return (
              <a href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
                {children}
              </a>
            );
          },
        }}
      >
        {withRefs}
      </ReactMarkdown>
    </div>
  );
}
