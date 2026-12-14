"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Download, Loader2, MessageSquareText, MoreHorizontal, Pencil, RefreshCw, Star, Trash2,
} from "lucide-react";
import { api, formatBytes, formatDate } from "@/lib/client";
import { categoryLabel } from "@/lib/constants";
import type { DocumentRow } from "@/lib/types";
import { useAppData } from "./app-data";
import { useFeedback } from "./feedback";
import { FileIcon } from "./file-icon";
import { DocumentEditModal, downloadDocument, toggleFavorite, useDeleteDocument } from "./document-actions";
import { Badge, cn } from "./ui";

export type DocListItem = Pick<
  DocumentRow,
  | "id" | "title" | "file_ext" | "subject_id" | "category" | "chapter_id" | "subcategory_id" | "status"
  | "error_message" | "size_bytes" | "created_at" | "storage_path" | "original_filename" | "current_version" | "source" | "page_count"
>;

export const DOC_LIST_COLUMNS =
  "id,title,file_ext,subject_id,category,chapter_id,subcategory_id,status,error_message,size_bytes,created_at,storage_path,original_filename,current_version,source,page_count";

export function StatusBadge({ status }: { status: DocumentRow["status"] }) {
  if (status === "ready") return null;
  if (status === "needs_review") return <Badge tone="warning">À confirmer</Badge>;
  if (status === "error") return <Badge tone="danger">Erreur</Badge>;
  return (
    <Badge tone="accent">
      <Loader2 className="h-3 w-3 animate-spin" /> Analyse
    </Badge>
  );
}

function RowMenu({
  doc,
  favorite,
  onEdit,
  onChanged,
}: {
  doc: DocListItem;
  favorite: boolean;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { user } = useAppData();
  const { toast } = useFeedback();
  const del = useDeleteDocument();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const items = [
    { icon: MessageSquareText, label: "Interroger Claude", action: () => router.push(`/assistant?document=${doc.id}`) },
    { icon: Pencil, label: "Renommer / déplacer", action: onEdit },
    {
      icon: Star,
      label: favorite ? "Retirer des favoris" : "Ajouter aux favoris",
      action: async () => {
        await toggleFavorite("document", doc.id, favorite, user!.id);
        onChanged();
      },
    },
    {
      icon: Download,
      label: "Télécharger l'original",
      action: () => downloadDocument(doc).catch((e) => toast(e.message, "error")),
    },
    {
      icon: RefreshCw,
      label: "Relancer l'analyse",
      action: async () => {
        await api(`/api/documents/${doc.id}/process`, { method: "POST" });
        toast("Analyse relancée", "info");
        onChanged();
      },
    },
    {
      icon: Trash2,
      label: "Supprimer",
      danger: true,
      action: async () => {
        if (await del(doc)) onChanged();
      },
    },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={(e) => {
          e.preventDefault();
          setOpen((o) => !o);
        }}
        className="rounded-lg p-1.5 text-muted transition hover:bg-hover hover:text-fg"
        aria-label="Actions"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-20 w-56 rounded-[12px] border border-line bg-elevated p-1 shadow-pop animate-pop-in">
          {items.map((it) => (
            <button
              key={it.label}
              onClick={(e) => {
                e.preventDefault();
                setOpen(false);
                it.action();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-hover",
                it.danger && "text-danger",
              )}
            >
              <it.icon className="h-4 w-4" /> {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DocumentList({
  docs,
  favorites,
  onChanged,
  showSubject = true,
}: {
  docs: DocListItem[];
  favorites: Set<string>;
  onChanged: () => void;
  showSubject?: boolean;
}) {
  const { subjectById, chapterById } = useAppData();
  const [editing, setEditing] = useState<DocListItem | null>(null);

  return (
    <>
      <div className="overflow-hidden rounded-[14px] border border-line bg-elevated shadow-soft">
        <ul className="divide-y divide-line">
          {docs.map((d) => {
            const subject = subjectById(d.subject_id);
            const chapter = chapterById(d.chapter_id);
            return (
              <li key={d.id} className="group flex items-center gap-3 px-3 py-2.5 transition hover:bg-hover sm:px-4">
                <Link href={`/documents/${d.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <FileIcon ext={d.file_ext} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium">{d.title}</p>
                      {favorites.has(d.id) && <Star className="h-3.5 w-3.5 shrink-0 fill-[#FFD60A] text-[#FFD60A]" />}
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="truncate text-xs text-muted">
                      {[
                        showSubject ? (subject?.name ?? "Non classé") : null,
                        d.subject_id ? categoryLabel(d.category) : null,
                        chapter?.name,
                        d.current_version > 1 ? `v${d.current_version}` : null,
                        d.source === "drive" ? "Drive" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {d.status === "error" && d.error_message && (
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-danger">
                        <AlertTriangle className="h-3 w-3" /> {d.error_message}
                      </p>
                    )}
                  </div>
                  <div className="hidden shrink-0 text-right text-xs text-faint sm:block">
                    <p>{formatDate(d.created_at)}</p>
                    <p>{formatBytes(d.size_bytes)}</p>
                  </div>
                </Link>
                <RowMenu doc={d} favorite={favorites.has(d.id)} onEdit={() => setEditing(d)} onChanged={onChanged} />
              </li>
            );
          })}
        </ul>
      </div>
      <DocumentEditModal doc={editing} open={Boolean(editing)} onClose={() => setEditing(null)} onSaved={onChanged} />
    </>
  );
}
