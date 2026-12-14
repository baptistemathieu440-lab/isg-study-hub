"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessageSquarePlus, PanelLeft, Trash2 } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { timeAgo, useAsync } from "@/lib/client";
import { CATEGORIES } from "@/lib/constants";
import type { ChatScope, Conversation, DocumentCategory } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { ChatPanel } from "@/components/chat-panel";
import { Select, cn } from "@/components/ui";

function AssistantInner() {
  const supabase = getSupabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const { subjects } = useAppData();
  const { confirm } = useFeedback();
  const [conversationId, setConversationId] = useState<string | null>(params.get("c"));
  const [scope, setScope] = useState<ChatScope>(() => {
    const doc = params.get("document");
    const subject = params.get("subject");
    if (doc) return { type: "document", document_id: doc };
    if (subject) return { type: "subject", subject_id: subject };
    return { type: "all" };
  });
  const [listOpen, setListOpen] = useState(false);
  const [chatKey, setChatKey] = useState(0);

  const { data: conversations, reload } = useAsync(async () => {
    const { data } = await supabase.from("conversations").select("*").order("updated_at", { ascending: false }).limit(100);
    return (data ?? []) as Conversation[];
  }, []);

  const { data: scopedDoc } = useAsync(async () => {
    if (scope.type !== "document") return null;
    const { data } = await supabase.from("documents").select("id,title").eq("id", scope.document_id).single();
    return data as { id: string; title: string } | null;
  }, [scope.type === "document" ? scope.document_id : null]);

  useEffect(() => {
    const c = params.get("c");
    if (c && c !== conversationId) {
      setConversationId(c);
      setChatKey((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    if (!conversationId || !conversations) return;
    const conv = conversations.find((c) => c.id === conversationId);
    if (conv?.scope) setScope(conv.scope);
  }, [conversationId, conversations]);

  const scopeValue = useMemo(() => {
    if (scope.type === "all") return "all";
    if (scope.type === "document") return `doc:${scope.document_id}`;
    return `subject:${scope.subject_id}`;
  }, [scope]);

  function newConversation() {
    setConversationId(null);
    setChatKey((k) => k + 1);
    router.replace("/assistant");
    setListOpen(false);
  }

  function openConversation(id: string) {
    setConversationId(id);
    setChatKey((k) => k + 1);
    router.replace(`/assistant?c=${id}`);
    setListOpen(false);
  }

  async function deleteConversation(id: string) {
    const ok = await confirm({ title: "Supprimer la conversation ?", message: "Cette action est définitive.", confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    await supabase.from("conversations").delete().eq("id", id);
    if (id === conversationId) newConversation();
    reload(true);
  }

  const list = (
    <div className="flex h-full flex-col">
      <button
        onClick={newConversation}
        className="mb-2 flex items-center gap-2 rounded-[10px] border border-line bg-elevated px-3 py-2 text-sm font-medium shadow-soft hover:bg-hover"
      >
        <MessageSquarePlus className="h-4 w-4 text-accent" /> Nouvelle conversation
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {conversations?.length === 0 && <p className="px-2 py-4 text-xs text-muted">Aucune conversation.</p>}
        {conversations?.map((c) => (
          <div
            key={c.id}
            className={cn("group flex items-center rounded-[10px] transition", c.id === conversationId ? "bg-active" : "hover:bg-hover")}
          >
            <button onClick={() => openConversation(c.id)} className="min-w-0 flex-1 px-3 py-2 text-left">
              <p className="truncate text-[13px] font-medium">{c.title}</p>
              <p className="text-[11px] text-faint">{timeAgo(c.updated_at)}</p>
            </button>
            <button
              onClick={() => deleteConversation(c.id)}
              className="mr-1 rounded-md p-1.5 text-muted opacity-0 hover:bg-hover hover:text-danger group-hover:opacity-100"
              aria-label="Supprimer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="-mb-24 flex h-[calc(100dvh-7.5rem)] gap-5 md:-mb-10 md:h-[calc(100dvh-5rem)]">
      <aside className="hidden w-60 shrink-0 lg:block">{list}</aside>
      {listOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/30" onClick={() => setListOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 bg-bg p-3 shadow-pop animate-slide-up">{list}</div>
        </div>
      )}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <button className="rounded-lg p-2 hover:bg-hover lg:hidden" onClick={() => setListOpen(true)} aria-label="Conversations">
            <PanelLeft className="h-4 w-4" />
          </button>
          <h1 className="mr-auto text-[22px] font-bold tracking-tight">Assistant IA</h1>
          <Select
            className="w-auto max-w-[260px]"
            value={scopeValue}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "all") setScope({ type: "all" });
              else if (v.startsWith("subject:")) setScope({ type: "subject", subject_id: v.slice(8) });
              else if (v.startsWith("doc:")) setScope({ type: "document", document_id: v.slice(4) });
            }}
            aria-label="Périmètre"
          >
            <option value="all">Tous mes documents</option>
            {subjects.map((s) => (
              <option key={s.id} value={`subject:${s.id}`}>Matière : {s.name}</option>
            ))}
            {scope.type === "document" && <option value={scopeValue}>Document : {scopedDoc?.title ?? "…"}</option>}
          </Select>
          {scope.type === "subject" && (
            <Select
              className="w-auto"
              value={scope.category ?? ""}
              onChange={(e) => setScope({ ...scope, category: (e.target.value || null) as DocumentCategory | null })}
              aria-label="Catégorie"
            >
              <option value="">Toutes catégories</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-line bg-bg">
          <ChatPanel
            key={chatKey}
            scope={scope}
            conversationId={conversationId}
            onConversationCreated={(id) => {
              setConversationId(id);
              router.replace(`/assistant?c=${id}`);
              reload(true);
            }}
          />
        </div>
      </section>
    </div>
  );
}

export default function AssistantPage() {
  return (
    <Suspense>
      <AssistantInner />
    </Suspense>
  );
}
