"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, Download, History, Loader2, MessageSquareText, Pencil, RefreshCw, Star, Trash2, X,
} from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { api, formatBytes, formatDate, useAsync } from "@/lib/client";
import { categoryLabel } from "@/lib/constants";
import type { DocumentRow, DocumentVersion } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { DocumentEditModal, downloadDocument, toggleFavorite, useDeleteDocument } from "@/components/document-actions";
import { ReviewCard } from "@/components/review-card";
import { StatusBadge } from "@/components/document-list";
import { ChatPanel } from "@/components/chat-panel";
import { fileTypeLabel } from "@/components/file-icon";
import { Badge, Button, Card, EmptyState, Modal, Segmented, Spinner, cn } from "@/components/ui";

const PdfViewer = dynamic(() => import("@/components/pdf-viewer").then((m) => m.PdfViewer), {
  ssr: false,
  loading: () => <div className="flex h-[60dvh] items-center justify-center"><Spinner /></div>,
});

type Preview = { type: "html"; html: string } | { type: "pages"; label: string; pages: { page: number; content: string }[] };

function DocumentInner({ id }: { id: string }) {
  const supabase = getSupabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const { subjectById, chapterById, user } = useAppData();
  const { toast } = useFeedback();
  const del = useDeleteDocument();
  const [editOpen, setEditOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [tab, setTab] = useState<"view" | "text">("view");
  const [chatConv, setChatConv] = useState<string | null>(null);

  const { data, loading, reload, error } = useAsync(async () => {
    const { data: doc, error: e } = await supabase.from("documents").select("*").eq("id", id).single();
    if (e || !doc) throw new Error("Document introuvable");
    const [pages, fav, versions, signed] = await Promise.all([
      supabase.from("document_pages").select("page_number,content").eq("document_id", id).order("page_number"),
      supabase.from("favorites").select("id").eq("item_type", "document").eq("item_id", id).maybeSingle(),
      supabase.from("document_versions").select("*").eq("document_id", id).order("version", { ascending: false }),
      supabase.storage.from("documents").createSignedUrl((doc as DocumentRow).storage_path, 3600),
    ]);
    return {
      doc: doc as DocumentRow,
      pages: (pages.data ?? []) as { page_number: number; content: string }[],
      favorite: Boolean(fav.data),
      versions: (versions.data ?? []) as DocumentVersion[],
      url: signed.data?.signedUrl ?? null,
    };
  }, [id]);

  useEffect(() => {
    supabase.rpc("record_document_view", { doc: id }).then(() => {});
  }, [id, supabase]);

  const doc = data?.doc;
  const processing = doc && (doc.status === "uploaded" || doc.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => reload(true), 3000);
    return () => clearInterval(t);
  }, [processing, reload]);

  const needsPreview = doc && ["docx", "xlsx", "pptx", "txt", "md"].includes(doc.file_ext) && !processing;
  const { data: preview, loading: previewLoading } = useAsync<Preview | null>(
    async () => (needsPreview ? api<Preview>(`/api/documents/${id}/preview`) : null),
    [id, needsPreview, doc?.current_version],
  );

  if (loading && !data) return <div className="flex justify-center py-24"><Spinner /></div>;
  if (error || !doc) {
    return <EmptyState icon={<X className="h-5 w-5" />} title="Document introuvable" action={<Link href="/documents"><Button>Retour</Button></Link>} />;
  }

  const subject = subjectById(doc.subject_id);
  const chapter = chapterById(doc.chapter_id);
  const isImage = ["png", "jpg", "jpeg", "webp", "gif"].includes(doc.file_ext);
  const initialPage = Number(params.get("page")) || 1;

  const viewer = (() => {
    if (doc.file_ext === "pdf" && data!.url) {
      return <PdfViewer url={data!.url} initialPage={initialPage} initialQuery={params.get("q") ?? ""} pagesText={data!.pages} />;
    }
    if (isImage && data!.url) {
      return (
        <div className="overflow-auto rounded-[14px] border border-line bg-subtle p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={data!.url} alt={doc.title} className="mx-auto max-h-[75dvh] rounded-lg shadow-card" />
        </div>
      );
    }
    if (processing || previewLoading) {
      return <Card className="flex h-[40dvh] items-center justify-center"><Spinner /></Card>;
    }
    if (preview?.type === "html") {
      return (
        <Card className="max-h-[75dvh] overflow-auto p-6 sm:p-10">
          <div className="doc-html mx-auto max-w-3xl" dangerouslySetInnerHTML={{ __html: preview.html }} />
        </Card>
      );
    }
    if (preview?.type === "pages") {
      return (
        <div className="max-h-[75dvh] space-y-3 overflow-auto">
          {preview.pages.map((p) => (
            <Card key={p.page} id={`p${p.page}`} className="p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">{preview.label} {p.page}</p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{p.content}</p>
            </Card>
          ))}
          {preview.pages.length === 0 && <p className="text-sm text-muted">Aucun contenu extrait.</p>}
        </div>
      );
    }
    return <Card className="p-6 text-sm text-muted">Aperçu indisponible. Télécharge le fichier original.</Card>;
  })();

  return (
    <div className="animate-fade-in">
      <button onClick={() => router.back()} className="mb-3 flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Retour
      </button>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-bold tracking-tight sm:text-[26px]">{doc.title}</h1>
            <StatusBadge status={doc.status} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {subject ? <Link href={`/subjects/${subject.id}`} className="hover:text-accent">{subject.name}</Link> : "Non classé"}
            {doc.subject_id && ` · ${categoryLabel(doc.category)}`}
            {chapter && ` · ${chapter.name}`}
            {` · ${fileTypeLabel(doc.file_ext)} · ${formatBytes(doc.size_bytes)}`}
            {doc.page_count ? ` · ${doc.page_count} page${doc.page_count > 1 ? "s" : ""}` : ""}
            {` · ajouté le ${formatDate(doc.created_at)}`}
          </p>
          {doc.description && <p className="mt-1.5 max-w-3xl text-sm">{doc.description}</p>}
          {doc.theme && <Badge className="mt-2">{doc.theme}</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setChatOpen(true)} disabled={Boolean(processing)}>
            <MessageSquareText className="h-4 w-4" /> Interroger Claude sur ce document
          </Button>
          <Button
            size="icon"
            aria-label="Favori"
            onClick={async () => {
              await toggleFavorite("document", id, data!.favorite, user!.id);
              reload(true);
            }}
          >
            <Star className={cn("h-4 w-4", data!.favorite && "fill-[#FFD60A] text-[#FFD60A]")} />
          </Button>
          <Button size="icon" aria-label="Modifier" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" /></Button>
          <Button size="icon" aria-label="Télécharger" onClick={() => downloadDocument(doc).catch((e) => toast(e.message, "error"))}><Download className="h-4 w-4" /></Button>
          <Button size="icon" aria-label="Versions" onClick={() => setVersionsOpen(true)}><History className="h-4 w-4" /></Button>
          <Button
            size="icon"
            aria-label="Relancer l'analyse"
            onClick={async () => {
              await api(`/api/documents/${id}/process`, { method: "POST" });
              toast("Analyse relancée", "info");
              reload(true);
            }}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            aria-label="Supprimer"
            onClick={async () => {
              if (await del(doc)) router.push("/documents");
            }}
          >
            <Trash2 className="h-4 w-4 text-danger" />
          </Button>
        </div>
      </div>

      {processing && (
        <Card className="mb-4 flex items-center gap-3 p-4 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-accent" /> Extraction du texte, indexation et analyse par Claude en cours…
        </Card>
      )}
      {doc.status === "error" && (
        <Card className="mb-4 p-4 text-sm text-danger">
          {doc.error_message ?? "Le traitement a échoué."} Tu peux relancer l&apos;analyse.
        </Card>
      )}
      {doc.status !== "error" && doc.error_message && doc.status !== "needs_review" && (
        <Card className="mb-4 p-4 text-sm text-warning">{doc.error_message}</Card>
      )}
      {doc.status === "needs_review" && (
        <div className="mb-4">
          <ReviewCard doc={doc} onDone={() => reload(true)} />
        </div>
      )}

      <Segmented
        className="mb-3"
        value={tab}
        onChange={setTab}
        options={[
          { value: "view", label: "Aperçu" },
          { value: "text", label: `Texte extrait${data!.pages.length ? ` (${data!.pages.length})` : ""}` },
        ]}
      />
      {tab === "view" ? (
        viewer
      ) : (
        <div className="max-h-[75dvh] space-y-3 overflow-auto">
          {data!.pages.length === 0 && <Card className="p-6 text-sm text-muted">Aucun texte extrait pour ce document.</Card>}
          {data!.pages.map((p) => (
            <Card key={p.page_number} className="p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">Page {p.page_number}</p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{p.content}</p>
            </Card>
          ))}
        </div>
      )}

      {/* Panneau Claude */}
      {chatOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/20 animate-fade-in lg:bg-transparent" onClick={() => setChatOpen(false)} />
          <aside className="relative flex h-full w-full max-w-[460px] flex-col border-l border-line bg-bg shadow-pop animate-slide-up">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Claude</p>
                <p className="truncate text-xs text-muted">{doc.title}</p>
              </div>
              <div className="flex items-center gap-1">
                {chatConv && (
                  <Link href={`/assistant?c=${chatConv}`} className="rounded-lg px-2 py-1 text-xs text-accent hover:bg-hover">
                    Ouvrir en grand
                  </Link>
                )}
                <button className="rounded-full p-1.5 text-muted hover:bg-hover" onClick={() => setChatOpen(false)} aria-label="Fermer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <ChatPanel
              compact
              scope={{ type: "document", document_id: id }}
              conversationId={chatConv}
              onConversationCreated={setChatConv}
              placeholder="Une question sur ce document ?"
            />
          </aside>
        </div>
      )}

      <DocumentEditModal doc={doc} open={editOpen} onClose={() => setEditOpen(false)} onSaved={() => reload(true)} />
      <Modal open={versionsOpen} onClose={() => setVersionsOpen(false)} title="Versions du document">
        <p className="mb-3 text-sm text-muted">
          Pour ajouter une version, importe un fichier portant le même nom et choisis « Nouvelle version ». Les anciennes versions restent téléchargeables.
        </p>
        <ul className="divide-y divide-line rounded-[12px] border border-line">
          {data!.versions.map((v) => (
            <li key={v.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <Badge tone={v.version === doc.current_version ? "accent" : "neutral"}>v{v.version}</Badge>
              <div className="min-w-0 flex-1">
                <p className="truncate">{v.original_filename}</p>
                <p className="text-xs text-muted">{formatDate(v.created_at, true)} · {formatBytes(v.size_bytes)}</p>
              </div>
              <Button size="sm" onClick={() => downloadDocument(v).catch((e) => toast(e.message, "error"))}>
                <Download className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

export default function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense>
      <DocumentInner id={id} />
    </Suspense>
  );
}
