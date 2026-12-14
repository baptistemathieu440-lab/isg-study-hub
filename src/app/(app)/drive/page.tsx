"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle, CheckCircle2, Cloud, CloudOff, Copy, FolderSearch, Loader2, LogOut, RefreshCw, ShieldCheck, XCircle,
} from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { publicEnv } from "@/lib/env";
import { api, formatDate, useAsync } from "@/lib/client";
import { useFeedback } from "@/components/feedback";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Spinner } from "@/components/ui";

interface DriveStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  connected_at: string | null;
}

interface ImportJob {
  id: string;
  drive_file_id: string;
  name: string;
  status: "pending" | "importing" | "done" | "duplicate" | "error";
  document_id: string | null;
  error_message: string | null;
  created_at: string;
}

interface PickerDoc {
  id: string;
  name: string;
  mimeType: string;
}

declare global {
  interface Window {
    gapi?: { load: (lib: string, cb: () => void) => void };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: any;
  }
}

function loadPicker(): Promise<void> {
  return new Promise((resolve, reject) => {
    const ready = () => window.gapi!.load("picker", () => resolve());
    if (window.gapi) return ready();
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = ready;
    s.onerror = () => reject(new Error("Chargement du sélecteur Google impossible"));
    document.body.appendChild(s);
  });
}

function DriveInner() {
  const supabase = getSupabaseBrowser();
  const params = useSearchParams();
  const router = useRouter();
  const { toast, confirm } = useFeedback();
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState("");

  const { data: status, loading, reload: reloadStatus } = useAsync(() => api<DriveStatus>("/api/drive/status"), []);
  const { data: jobs, reload: reloadJobs } = useAsync(async () => {
    const { data } = await supabase.from("drive_imports").select("*").order("created_at", { ascending: false }).limit(50);
    return (data ?? []) as ImportJob[];
  }, []);
  const { data: files, loading: filesLoading, reload: reloadFiles } = useAsync(
    async () =>
      status?.connected
        ? (await api<{ files: (PickerDoc & { modifiedTime?: string; imported_document_id: string | null })[] }>(
            `/api/drive/files${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`,
          )).files
        : [],
    [status?.connected],
  );

  useEffect(() => {
    const s = params.get("status");
    if (s === "connected") toast("Google Drive connecté");
    if (s === "error") toast(params.get("message") ?? "Connexion à Google Drive impossible", "error");
    if (s) router.replace("/drive");
  }, [params, router, toast]);

  const active = jobs?.some((j) => j.status === "pending" || j.status === "importing");
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => reloadJobs(true), 2000);
    return () => clearInterval(t);
  }, [active, reloadJobs]);
  useEffect(() => {
    if (!active && jobs?.length) reloadFiles(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const importFiles = useCallback(
    async (docs: PickerDoc[], force = false) => {
      try {
        await api("/api/drive/import", { method: "POST", json: { files: docs, force } });
        toast(`${docs.length} fichier(s) en cours d'import`, "info");
        reloadJobs(true);
      } catch (err) {
        toast(err instanceof Error ? err.message : "Import impossible", "error");
      }
    },
    [reloadJobs, toast],
  );

  async function openPicker() {
    setPicking(true);
    try {
      const [{ access_token }] = await Promise.all([api<{ access_token: string }>("/api/drive/token"), loadPicker()]);
      const g = window.google;
      const view = new g.picker.DocsView(g.picker.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(g.picker.DocsViewMode.LIST);
      const picker = new g.picker.PickerBuilder()
        .addView(view)
        .addView(new g.picker.DocsView(g.picker.ViewId.RECENTLY_PICKED))
        .enableFeature(g.picker.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(access_token)
        .setDeveloperKey(publicEnv.googleApiKey)
        .setAppId(publicEnv.googleAppId)
        .setLocale("fr")
        .setTitle("Choisis les fichiers à importer dans ISG Study Hub")
        .setCallback((data: { action: string; docs?: PickerDoc[] }) => {
          if (data.action === g.picker.Action.PICKED && data.docs?.length) {
            importFiles(data.docs.map((d) => ({ id: d.id, name: d.name, mimeType: d.mimeType })));
          }
        })
        .build();
      picker.setVisible(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Ouverture du sélecteur impossible", "error");
      reloadStatus(true);
    } finally {
      setPicking(false);
    }
  }

  async function disconnect() {
    const ok = await confirm({
      title: "Déconnecter Google Drive ?",
      message: "L'accès sera révoqué chez Google. Les documents déjà importés restent dans ta bibliothèque.",
      confirmLabel: "Déconnecter",
      danger: true,
    });
    if (!ok) return;
    await api("/api/drive/disconnect", { method: "POST" });
    toast("Google Drive déconnecté");
    reloadStatus();
  }

  if (loading) return <div className="flex justify-center py-24"><Spinner /></div>;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Google Drive"
        subtitle="Importe une copie de tes fichiers Drive dans ta bibliothèque. Les originaux ne sont jamais modifiés."
        actions={
          status?.connected && (
            <>
              <Button variant="primary" loading={picking} onClick={openPicker}>
                <FolderSearch className="h-4 w-4" /> Parcourir mon Drive
              </Button>
              <Button onClick={disconnect}>
                <LogOut className="h-4 w-4" /> Déconnecter
              </Button>
            </>
          )
        }
      />

      {!status?.configured ? (
        <EmptyState
          icon={<CloudOff className="h-5 w-5" />}
          title="Google Drive n'est pas encore configuré"
          description="Il faut créer un identifiant OAuth Google et renseigner les variables GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, TOKEN_ENCRYPTION_KEY, NEXT_PUBLIC_GOOGLE_API_KEY et NEXT_PUBLIC_GOOGLE_APP_ID sur le serveur. Le README détaille chaque étape."
          action={<Link href="/settings"><Button>Voir l&apos;état des intégrations</Button></Link>}
        />
      ) : !status.connected ? (
        <Card className="mx-auto max-w-lg p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Cloud className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold">Connecte ton Google Drive</h2>
          <p className="mt-1 text-sm text-muted">Connexion sécurisée via Google (OAuth 2.0).</p>
          <ul className="mx-auto mt-5 max-w-sm space-y-2 text-left text-sm">
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /> Accès limité aux seuls fichiers que tu sélectionnes (permission « drive.file »).</li>
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /> Lecture uniquement : rien n&apos;est modifié ni supprimé dans ton Drive.</li>
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /> Jeton chiffré côté serveur, révocable à tout moment.</li>
          </ul>
          <a href="/api/drive/connect">
            <Button variant="primary" size="lg" className="mt-6">Se connecter avec Google</Button>
          </a>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-5">
          <section className="lg:col-span-3">
            <Card className="mb-4 flex items-center gap-3 p-4 text-sm">
              <CheckCircle2 className="h-5 w-5 text-success" />
              <p className="flex-1">
                Connecté{status.email ? <> en tant que <span className="font-medium">{status.email}</span></> : ""}
                {status.connected_at && <span className="text-muted"> · depuis le {formatDate(status.connected_at)}</span>}
              </p>
            </Card>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold tracking-tight">Fichiers déjà sélectionnés</h2>
              <div className="flex gap-2">
                <Input
                  className="h-8 w-44 text-[13px]"
                  placeholder="Rechercher…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && reloadFiles()}
                />
                <Button size="sm" onClick={() => reloadFiles()} aria-label="Actualiser"><RefreshCw className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
            <p className="mb-3 text-xs text-muted">
              Par sécurité, l&apos;application ne voit que les fichiers que tu as choisis avec « Parcourir mon Drive ». Utilise ce bouton pour parcourir tes dossiers, rechercher et sélectionner plusieurs fichiers.
            </p>
            <Card className="divide-y divide-line">
              {filesLoading && <div className="flex justify-center p-6"><Spinner /></div>}
              {!filesLoading && files?.length === 0 && <p className="p-6 text-center text-sm text-muted">Aucun fichier sélectionné pour l&apos;instant.</p>}
              {files?.map((f) => (
                <div key={f.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{f.name}</p>
                    <p className="text-xs text-muted">{f.modifiedTime ? `Modifié le ${formatDate(f.modifiedTime)}` : f.mimeType}</p>
                  </div>
                  {f.imported_document_id ? (
                    <Link href={`/documents/${f.imported_document_id}`}><Badge tone="success">Importé</Badge></Link>
                  ) : (
                    <Button size="sm" onClick={() => importFiles([f])}>Importer</Button>
                  )}
                </div>
              ))}
            </Card>
          </section>
          <section className="lg:col-span-2">
            <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Imports récents</h2>
            <Card className="divide-y divide-line">
              {jobs?.length === 0 && <p className="p-6 text-center text-sm text-muted">Aucun import.</p>}
              {jobs?.map((j) => (
                <div key={j.id} className="flex items-start gap-3 px-4 py-2.5">
                  <span className="mt-0.5">
                    {(j.status === "pending" || j.status === "importing") && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
                    {j.status === "done" && <CheckCircle2 className="h-4 w-4 text-success" />}
                    {j.status === "duplicate" && <Copy className="h-4 w-4 text-muted" />}
                    {j.status === "error" && <XCircle className="h-4 w-4 text-danger" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    {j.document_id ? (
                      <Link href={`/documents/${j.document_id}`} className="block truncate text-sm font-medium hover:text-accent">{j.name}</Link>
                    ) : (
                      <p className="truncate text-sm font-medium">{j.name}</p>
                    )}
                    <p className="text-xs text-muted">
                      {j.status === "pending" && "En attente…"}
                      {j.status === "importing" && "Copie et analyse en cours…"}
                      {j.status === "done" && "Importé"}
                      {j.status === "duplicate" && (j.error_message ?? "Déjà importé")}
                      {j.status === "error" && <span className="text-danger">{j.error_message}</span>}
                    </p>
                  </div>
                  {j.status === "duplicate" && (
                    <button
                      className="text-xs text-accent"
                      onClick={() => importFiles([{ id: j.drive_file_id, name: j.name, mimeType: "" }], true)}
                    >
                      Réimporter
                    </button>
                  )}
                  {j.status === "error" && (
                    <button className="text-xs text-accent" onClick={() => importFiles([{ id: j.drive_file_id, name: j.name, mimeType: "" }], true)}>
                      Réessayer
                    </button>
                  )}
                </div>
              ))}
            </Card>
            {jobs?.some((j) => j.status === "error") && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
                <AlertTriangle className="h-3.5 w-3.5 text-warning" /> Formats acceptés : PDF, Word, PowerPoint, Excel, texte, images, Google Docs/Slides/Sheets.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function DrivePage() {
  return (
    <Suspense>
      <DriveInner />
    </Suspense>
  );
}
