"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, BookmarkPlus, FileText, Loader2, Sparkles, Square } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { streamNdjson } from "@/lib/client";
import type { ChatScope, Message, SourceRef } from "@/lib/types";
import { useAppData } from "./app-data";
import { useFeedback } from "./feedback";
import { Markdown } from "./markdown";
import { Button, Modal, Input, Label, Textarea, cn } from "./ui";

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceRef[];
  pending?: boolean;
  error?: string;
}

const SUGGESTIONS = [
  "Fais-moi une synthèse des points importants",
  "Explique-moi cette notion comme si je la découvrais",
  "Quelles sont les définitions à connaître ?",
  "Pose-moi 5 questions pour vérifier que j'ai compris",
];

export function ChatPanel({
  scope,
  conversationId,
  onConversationCreated,
  compact = false,
  placeholder,
}: {
  scope: ChatScope;
  conversationId: string | null;
  onConversationCreated?: (id: string) => void;
  compact?: boolean;
  placeholder?: string;
}) {
  const supabase = getSupabaseBrowser();
  const { status, user, subjects } = useAppData();
  const { toast } = useFeedback();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [notion, setNotion] = useState<{ term: string; note: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const convRef = useRef<string | null>(conversationId);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (convRef.current === conversationId && messages.length) return;
    convRef.current = conversationId;
    if (!conversationId) {
      setMessages([]);
      return;
    }
    setLoadingHistory(true);
    supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at")
      .then(({ data }) => {
        setMessages(((data ?? []) as Message[]).map((m) => ({ ...m, sources: m.sources ?? [] })));
        setLoadingHistory(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, supabase]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(text?: string) {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput("");
    setBusy(true);
    const assistantId = crypto.randomUUID();
    setMessages((m) => [
      ...m,
      { id: crypto.randomUUID(), role: "user", content, sources: [] },
      { id: assistantId, role: "assistant", content: "", sources: [], pending: true },
    ]);
    const controller = new AbortController();
    abortRef.current = controller;
    let pendingSources: SourceRef[] = [];
    try {
      await streamNdjson(
        "/api/chat",
        { conversation_id: convRef.current, message: content, scope },
        (e) => {
          if (e.type === "meta") {
            pendingSources = (e.sources as SourceRef[]) ?? [];
            if (!convRef.current && e.conversation_id) {
              convRef.current = e.conversation_id as string;
              onConversationCreated?.(convRef.current);
            }
          } else if (e.type === "text") {
            setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, content: x.content + (e.text as string), sources: pendingSources } : x)));
          } else if (e.type === "done") {
            setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, pending: false, sources: (e.sources as SourceRef[]) ?? [] } : x)));
          } else if (e.type === "error") {
            setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, pending: false, error: e.error as string } : x)));
          }
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, pending: false, error: (err as Error).message } : x)));
      } else {
        setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, pending: false } : x)));
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
      setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, pending: false } : x)));
    }
  }

  async function saveNotion() {
    if (!notion?.term.trim()) return;
    const subjectId = scope.type === "subject" ? scope.subject_id : null;
    const documentId = scope.type === "document" ? scope.document_id : null;
    const { error } = await supabase.from("difficult_notions").insert({
      user_id: user!.id,
      term: notion.term.trim(),
      note: notion.note.trim() || null,
      subject_id: subjectId,
      document_id: documentId,
    });
    if (error) toast(error.message, "error");
    else toast("Notion ajoutée à tes révisions");
    setNotion(null);
  }

  if (status && !status.claude) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted">
        L&apos;assistant nécessite la clé API Claude (ANTHROPIC_API_KEY) côté serveur. Voir la page Paramètres.
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cn("min-h-0 flex-1 overflow-y-auto", compact ? "px-3 py-3" : "px-1 py-4 sm:px-4")}>
        {loadingHistory && <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted" /></div>}
        {!loadingHistory && messages.length === 0 && (
          <div className={cn("mx-auto max-w-xl text-center", compact ? "pt-6" : "pt-[10vh]")}>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0A84FF] to-[#BF5AF2] text-white shadow-card">
              <Sparkles className="h-6 w-6" />
            </div>
            <p className="text-lg font-semibold tracking-tight">Pose ta question</p>
            <p className="mt-1 text-sm text-muted">
              Claude répond à partir de tes documents et cite ses sources. S&apos;il ne trouve pas, il te le dit.
            </p>
            <div className={cn("mt-5 grid gap-2", !compact && "sm:grid-cols-2")}>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-[12px] border border-line bg-elevated px-3 py-2.5 text-left text-[13px] shadow-soft transition hover:bg-hover"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className={cn("mx-auto space-y-5", compact ? "max-w-full" : "max-w-3xl")}>
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-md bg-accent px-4 py-2.5 text-[15px] text-white">
                  {m.content}
                </div>
              </div>
            ) : (
              <div key={m.id} className="group">
                {m.pending && !m.content ? (
                  <div className="flex items-center gap-2 text-sm text-muted">
                    <Loader2 className="h-4 w-4 animate-spin" /> Recherche dans tes documents…
                  </div>
                ) : (
                  <Markdown content={m.content} sources={m.sources} />
                )}
                {m.error && <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{m.error}</p>}
                {!m.pending && m.sources.length > 0 && <SourcesList sources={m.sources} />}
                {!m.pending && m.content && (
                  <div className="mt-2 flex gap-1 opacity-0 transition group-hover:opacity-100 max-md:opacity-100">
                    <button
                      onClick={() => setNotion({ term: "", note: m.content.slice(0, 600) })}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-hover"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" /> Notion difficile
                    </button>
                  </div>
                )}
              </div>
            ),
          )}
          <div ref={bottomRef} />
        </div>
      </div>
      <div className={cn("border-t border-line bg-bg/80 backdrop-blur", compact ? "p-2" : "px-1 pb-2 pt-3 sm:px-4")}>
        <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-[18px] border border-line bg-elevated p-1.5 shadow-soft focus-within:border-accent focus-within:ring-4 focus-within:ring-accent-soft">
          <Textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = Math.min(e.target.scrollHeight, 180) + "px";
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={placeholder ?? "Pose une question sur tes cours…"}
            className="max-h-[180px] min-h-[40px] border-0 bg-transparent py-2.5 shadow-none focus:ring-0"
          />
          {busy ? (
            <Button size="icon" variant="secondary" onClick={() => abortRef.current?.abort()} aria-label="Arrêter">
              <Square className="h-3.5 w-3.5 fill-current" />
            </Button>
          ) : (
            <Button size="icon" variant="primary" className="rounded-full" disabled={!input.trim()} onClick={() => send()} aria-label="Envoyer">
              <ArrowUp className="h-4 w-4" />
            </Button>
          )}
        </div>
        {!compact && <p className="mt-1.5 text-center text-[11px] text-faint">Claude peut se tromper : vérifie les informations importantes dans tes sources.</p>}
      </div>

      <Modal
        open={Boolean(notion)}
        onClose={() => setNotion(null)}
        title="Ajouter une notion difficile"
        footer={<><Button onClick={() => setNotion(null)}>Annuler</Button><Button variant="primary" onClick={saveNotion} disabled={!notion?.term.trim()}>Ajouter</Button></>}
      >
        <div className="space-y-3">
          <label className="block">
            <Label>Notion</Label>
            <Input autoFocus value={notion?.term ?? ""} onChange={(e) => setNotion((n) => n && { ...n, term: e.target.value })} placeholder="Ex. Effet de levier" />
          </label>
          <label className="block">
            <Label hint="(facultatif)">Note</Label>
            <Textarea rows={5} value={notion?.note ?? ""} onChange={(e) => setNotion((n) => n && { ...n, note: e.target.value })} />
          </label>
          {scope.type === "subject" && (
            <p className="text-xs text-muted">Matière : {subjects.find((s) => s.id === scope.subject_id)?.name}</p>
          )}
        </div>
      </Modal>
    </div>
  );
}

export function SourcesList({ sources }: { sources: SourceRef[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 text-xs font-medium text-muted hover:text-fg">
        <FileText className="h-3.5 w-3.5" /> {sources.length} source{sources.length > 1 ? "s" : ""} dans tes documents
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5">
          {sources.map((s) => (
            <li key={`${s.index}-${s.document_id}`}>
              <Link
                href={`/documents/${s.document_id}?page=${s.page ?? 1}`}
                className="block rounded-[10px] border border-line bg-elevated px-3 py-2 text-xs transition hover:bg-hover"
              >
                <span className="mr-1.5 rounded bg-accent-soft px-1 font-semibold text-accent">S{s.index}</span>
                <span className="font-medium">{s.title}</span>
                <span className="text-muted">
                  {[s.subject, s.chapter, s.page ? `p. ${s.page}` : null].filter(Boolean).map((x) => ` · ${x}`)}
                </span>
                <span className="mt-1 line-clamp-2 block text-faint">{s.excerpt}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
