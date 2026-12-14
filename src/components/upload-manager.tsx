"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronDown, CloudUpload, Copy, Loader2, Sparkles, X, XCircle } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { publicEnv } from "@/lib/env";
import { api, formatBytes, sha256Hex } from "@/lib/client";
import { ACCEPT_ATTR, CATEGORIES, MAX_FILE_BYTES } from "@/lib/constants";
import { isSupportedFilename, safeStorageName } from "@/lib/ingest/file-types";
import type { DocumentCategory, DocumentStatus } from "@/lib/types";
import { Button, Label, Modal, ProgressBar, Select, cn } from "./ui";
import { useAppData } from "./app-data";
import { useFeedback } from "./feedback";
import { FileIcon } from "./file-icon";
import { extensionOf } from "@/lib/ingest/file-types";

type ItemState =
  | "analyzing"
  | "conflict"
  | "ready"
  | "uploading"
  | "processing"
  | "done"
  | "review"
  | "skipped"
  | "error";

interface UploadItem {
  key: string;
  file: File;
  hash?: string;
  state: ItemState;
  progress: number;
  error?: string;
  documentId?: string;
  identical?: { id: string; title: string } | null;
  sameName?: { id: string; title: string; version: number } | null;
  decision?: "skip" | "copy" | "version" | "separate";
}

interface Target {
  subject_id?: string | null;
  category?: DocumentCategory | null;
  chapter_id?: string | null;
}

interface UploadCtx {
  openUpload: (target?: Target) => void;
  addFiles: (files: File[], target?: Target) => void;
  onDocumentsChanged: (cb: () => void) => () => void;
}

const Ctx = createContext<UploadCtx | null>(null);

function uploadWithProgress(path: string, file: File, token: string, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${publicEnv.supabaseUrl}/storage/v1/object/documents/${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", publicEnv.supabaseAnonKey);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else {
        let msg = `Envoi refusé (${xhr.status})`;
        try {
          msg = JSON.parse(xhr.responseText).message ?? msg;
        } catch {}
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error("Connexion interrompue pendant l'envoi"));
    xhr.send(file);
  });
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const supabase = getSupabaseBrowser();
  const { subjects, chapters, user } = useAppData();
  const { toast } = useFeedback();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [target, setTarget] = useState<Target>({});
  const [panelOpen, setPanelOpen] = useState(true);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listeners = useRef(new Set<() => void>());

  const notify = useCallback(() => listeners.current.forEach((cb) => cb()), []);
  const update = useCallback((key: string, patch: Partial<UploadItem>) => {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }, []);

  const addFiles = useCallback(
    async (files: File[], t?: Target) => {
      if (t) setTarget(t);
      setDialogOpen(true);
      const fresh: UploadItem[] = files.map((file) => {
        const key = `${file.name}-${file.size}-${crypto.randomUUID()}`;
        if (!isSupportedFilename(file.name)) {
          return { key, file, state: "error", progress: 0, error: "Format non pris en charge" };
        }
        if (file.size > MAX_FILE_BYTES) {
          return { key, file, state: "error", progress: 0, error: "Fichier trop volumineux (50 Mo max.)" };
        }
        return { key, file, state: "analyzing", progress: 0 };
      });
      setItems((list) => [...list.filter((i) => !["done", "skipped", "review"].includes(i.state)), ...fresh]);
      const toCheck = fresh.filter((i) => i.state === "analyzing");
      if (!toCheck.length) return;
      try {
        const hashed = await Promise.all(toCheck.map(async (i) => ({ ...i, hash: await sha256Hex(i.file) })));
        const { results } = await api<{
          results: { key: string; identical: UploadItem["identical"]; sameName: UploadItem["sameName"] }[];
        }>("/api/documents/check", {
          method: "POST",
          json: { files: hashed.map((i) => ({ key: i.key, hash: i.hash!, filename: i.file.name })) },
        });
        // Doublons à l'intérieur de la même sélection
        const seen = new Set<string>();
        setItems((list) =>
          list.map((i) => {
            const h = hashed.find((x) => x.key === i.key);
            if (!h) return i;
            const r = results.find((x) => x.key === i.key);
            if (seen.has(h.hash!)) {
              return { ...i, hash: h.hash, state: "skipped", error: "Fichier identique déjà dans cette sélection" };
            }
            seen.add(h.hash!);
            const conflict = Boolean(r?.identical || r?.sameName);
            return {
              ...i,
              hash: h.hash,
              identical: r?.identical ?? null,
              sameName: r?.sameName ?? null,
              state: conflict ? "conflict" : "ready",
              decision: r?.identical ? "skip" : r?.sameName ? "version" : undefined,
            };
          }),
        );
      } catch (err) {
        for (const i of toCheck) update(i.key, { state: "error", error: err instanceof Error ? err.message : "Analyse impossible" });
      }
    },
    [update],
  );

  const openUpload = useCallback((t?: Target) => {
    setTarget(t ?? {});
    setDialogOpen(true);
  }, []);

  const startUpload = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token || !user) {
      toast("Session expirée, reconnecte-toi.", "error");
      return;
    }
    const queue = items.filter((i) => i.state === "ready" || i.state === "conflict");
    setDialogOpen(false);
    setPanelOpen(true);
    const run = async (item: UploadItem) => {
      if (item.state === "conflict" && item.decision === "skip") {
        update(item.key, { state: "skipped", error: "Déjà importé — ignoré" });
        return;
      }
      const isVersion = item.state === "conflict" && item.decision === "version" && item.sameName;
      const docId = crypto.randomUUID();
      const folder = isVersion ? item.sameName!.id : docId;
      const versionLabel = isVersion ? `v${item.sameName!.version + 1}` : "v1";
      const path = `${user.id}/${folder}/${versionLabel}-${Date.now()}/${safeStorageName(item.file.name)}`;
      try {
        update(item.key, { state: "uploading", progress: 0 });
        await uploadWithProgress(path, item.file, token, (p) => update(item.key, { progress: p }));
        const res = await api<{ id: string }>("/api/documents", {
          method: "POST",
          json: {
            id: docId,
            filename: item.file.name,
            size: item.file.size,
            hash: item.hash,
            storage_path: path,
            mode: isVersion ? "version" : "new",
            target_document_id: isVersion ? item.sameName!.id : undefined,
            subject_id: target.subject_id ?? null,
            category: target.category ?? null,
            chapter_id: target.chapter_id ?? null,
          },
        });
        update(item.key, { state: "processing", documentId: res.id, progress: 100 });
        notify();
      } catch (err) {
        update(item.key, { state: "error", error: err instanceof Error ? err.message : "Échec de l'import" });
      }
    };
    // 3 envois en parallèle au maximum
    const pool = [...queue];
    await Promise.all(
      Array.from({ length: Math.min(3, pool.length) }, async () => {
        while (pool.length) await run(pool.shift()!);
      }),
    );
  }, [items, supabase, target, toast, update, user, notify]);

  // Suivi du traitement serveur (extraction, indexation, classement IA)
  const processingIds = items.filter((i) => i.state === "processing" && i.documentId).map((i) => i.documentId!);
  const processingKey = processingIds.join(",");
  useEffect(() => {
    if (!processingKey) return;
    const ids = processingKey.split(",");
    const timer = setInterval(async () => {
      const { data } = await supabase.from("documents").select("id,status,error_message").in("id", ids);
      let changed = false;
      for (const d of (data ?? []) as { id: string; status: DocumentStatus; error_message: string | null }[]) {
        const state: ItemState | null =
          d.status === "ready" ? "done" : d.status === "needs_review" ? "review" : d.status === "error" ? "error" : null;
        if (state) {
          changed = true;
          setItems((list) =>
            list.map((i) => (i.documentId === d.id && i.state === "processing" ? { ...i, state, error: d.error_message ?? undefined } : i)),
          );
        }
      }
      if (changed) notify();
    }, 2500);
    return () => clearInterval(timer);
  }, [processingKey, supabase, notify]);

  // Glisser-déposer n'importe où dans l'application
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) addFiles(files, {});
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [addFiles]);

  const onDocumentsChanged = useCallback((cb: () => void) => {
    listeners.current.add(cb);
    return () => {
      listeners.current.delete(cb);
    };
  }, []);

  const pendingDecision = items.filter((i) => ["analyzing", "ready", "conflict"].includes(i.state));
  const active = items.filter((i) => ["uploading", "processing", "done", "review", "error", "skipped"].includes(i.state));
  const busy = items.some((i) => ["uploading", "processing"].includes(i.state));
  const targetChapters = chapters.filter((c) => c.subject_id === target.subject_id);

  return (
    <Ctx.Provider value={{ openUpload, addFiles, onDocumentsChanged }}>
      {children}

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) addFiles(files);
        }}
      />

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-accent/10 backdrop-blur-[2px] animate-fade-in">
          <div className="rounded-[20px] border-2 border-dashed border-accent bg-elevated/90 px-10 py-8 text-center shadow-pop">
            <CloudUpload className="mx-auto mb-2 h-8 w-8 text-accent" />
            <p className="font-semibold">Dépose tes fichiers pour les importer</p>
            <p className="text-sm text-muted">PDF, Word, PowerPoint, Excel, texte, images</p>
          </div>
        </div>
      )}

      <Modal
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Importer des documents"
        size="lg"
        footer={
          <>
            <Button onClick={() => setDialogOpen(false)}>Fermer</Button>
            <Button
              variant="primary"
              disabled={!pendingDecision.some((i) => i.state === "ready" || i.state === "conflict") || pendingDecision.some((i) => i.state === "analyzing")}
              onClick={startUpload}
            >
              Importer {pendingDecision.filter((i) => i.state !== "analyzing").length || ""}
            </Button>
          </>
        }
      >
        <button
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center rounded-[14px] border-2 border-dashed border-line-strong px-6 py-8 text-center transition hover:border-accent hover:bg-accent-soft/40"
        >
          <CloudUpload className="mb-2 h-7 w-7 text-accent" />
          <span className="font-medium">Glisse tes fichiers ici ou clique pour parcourir</span>
          <span className="mt-1 text-xs text-muted">PDF, DOCX, PPTX, XLSX, TXT, images · 50 Mo max. par fichier</span>
        </button>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="block">
            <Label>Matière</Label>
            <Select
              value={target.subject_id ?? ""}
              onChange={(e) => setTarget({ subject_id: e.target.value || null, category: target.category, chapter_id: null })}
            >
              <option value="">Classement automatique (IA)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <Label>Catégorie</Label>
            <Select
              disabled={!target.subject_id}
              value={target.category ?? ""}
              onChange={(e) => setTarget({ ...target, category: (e.target.value || null) as DocumentCategory | null })}
            >
              <option value="">{target.subject_id ? "Cours" : "Déterminée par l'IA"}</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <Label>Chapitre</Label>
            <Select
              disabled={!target.subject_id}
              value={target.chapter_id ?? ""}
              onChange={(e) => setTarget({ ...target, chapter_id: e.target.value || null })}
            >
              <option value="">Aucun</option>
              {targetChapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
        </div>
        {!target.subject_id && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
            <Sparkles className="h-3.5 w-3.5 text-accent" /> Claude analysera chaque document et proposera sa matière, sa
            catégorie et son chapitre. En cas de doute, il te demandera confirmation.
          </p>
        )}

        {pendingDecision.length > 0 && (
          <ul className="mt-4 divide-y divide-line rounded-[12px] border border-line">
            {pendingDecision.map((i) => (
              <li key={i.key} className="flex flex-col gap-2 px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <FileIcon ext={extensionOf(i.file.name)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{i.file.name}</p>
                    <p className="text-xs text-muted">{formatBytes(i.file.size)}</p>
                  </div>
                  {i.state === "analyzing" && <Loader2 className="h-4 w-4 animate-spin text-muted" />}
                  <button
                    className="rounded-full p-1 text-muted hover:bg-hover"
                    aria-label="Retirer"
                    onClick={() => setItems((l) => l.filter((x) => x.key !== i.key))}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {i.state === "conflict" && (
                  <div className="ml-12 rounded-[10px] bg-warning-soft px-3 py-2 text-xs">
                    <p className="mb-2 flex items-center gap-1.5 font-medium text-fg">
                      <AlertTriangle className="h-3.5 w-3.5 text-warning" />
                      {i.identical
                        ? `Fichier identique déjà importé (« ${i.identical.title} »).`
                        : `Un document porte déjà ce nom (« ${i.sameName!.title} », v${i.sameName!.version}).`}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(i.identical
                        ? [
                            { v: "skip", l: "Ne pas importer" },
                            { v: "copy", l: "Importer une copie" },
                          ]
                        : [
                            { v: "version", l: "Nouvelle version" },
                            { v: "separate", l: "Document séparé" },
                          ]
                      ).map((o) => (
                        <button
                          key={o.v}
                          onClick={() => update(i.key, { decision: o.v as UploadItem["decision"] })}
                          className={cn(
                            "rounded-full border px-2.5 py-1 font-medium transition",
                            i.decision === o.v ? "border-accent bg-accent text-white" : "border-line bg-elevated hover:bg-hover",
                          )}
                        >
                          {o.l}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {active.length > 0 && (
        <div className="fixed bottom-20 right-3 z-40 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-[16px] border border-line bg-elevated/95 shadow-pop backdrop-blur md:bottom-5 md:right-5 animate-slide-up">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5">
            <button className="flex items-center gap-2 text-sm font-semibold" onClick={() => setPanelOpen((o) => !o)}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin text-accent" /> : <CheckCircle2 className="h-4 w-4 text-success" />}
              {busy ? "Import en cours…" : "Imports terminés"}
              <ChevronDown className={cn("h-4 w-4 text-muted transition", !panelOpen && "-rotate-90")} />
            </button>
            {!busy && (
              <button
                className="rounded-full p-1 text-muted hover:bg-hover"
                aria-label="Fermer"
                onClick={() => setItems((l) => l.filter((i) => !["done", "review", "error", "skipped"].includes(i.state)))}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {panelOpen && (
            <ul className="max-h-72 divide-y divide-line overflow-y-auto border-t border-line">
              {active.map((i) => (
                <li key={i.key} className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-[13px] font-medium">{i.file.name}</p>
                    {i.state === "done" && <CheckCircle2 className="h-4 w-4 text-success" />}
                    {i.state === "error" && <XCircle className="h-4 w-4 text-danger" />}
                    {i.state === "skipped" && <Copy className="h-4 w-4 text-muted" />}
                    {i.state === "review" && <AlertTriangle className="h-4 w-4 text-warning" />}
                  </div>
                  {i.state === "uploading" && <ProgressBar className="mt-1.5" value={i.progress} />}
                  <p className="mt-0.5 text-xs text-muted">
                    {i.state === "uploading" && `Envoi… ${i.progress} %`}
                    {i.state === "processing" && "Analyse du contenu et classement par Claude…"}
                    {i.state === "done" && (
                      <Link className="text-accent" href={`/documents/${i.documentId}`}>
                        Prêt — ouvrir
                      </Link>
                    )}
                    {i.state === "review" && (
                      <Link className="text-accent" href="/documents?view=review">
                        Classement à confirmer
                      </Link>
                    )}
                    {(i.state === "error" || i.state === "skipped") && i.error}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useUpload() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useUpload hors UploadProvider");
  return ctx;
}

/** Recharge une liste quand des imports se terminent. */
export function useDocumentsChanged(cb: () => void) {
  const { onDocumentsChanged } = useUpload();
  const ref = useRef(cb);
  useEffect(() => {
    ref.current = cb;
  });
  useEffect(() => onDocumentsChanged(() => ref.current()), [onDocumentsChanged]);
}
