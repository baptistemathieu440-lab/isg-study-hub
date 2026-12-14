"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { CheckCircle2, LogOut, Monitor, Moon, Sun, XCircle } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { Button, Card, Input, Label, PageHeader, Segmented } from "@/components/ui";

function Row({ ok, label, hint }: { ok: boolean | undefined; label: string; hint: string }) {
  return (
    <div className="flex items-start gap-3 py-3">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-success" /> : <XCircle className="mt-0.5 h-4 w-4 text-danger" />}
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const supabase = getSupabaseBrowser();
  const { profile, user, status, reload } = useAppData();
  const { toast, confirm } = useFeedback();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [name, setName] = useState("");
  const [program, setProgram] = useState("");
  const [autoClassify, setAutoClassify] = useState(true);
  const [threshold, setThreshold] = useState(75);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name ?? "");
    setProgram(profile.program);
    setAutoClassify(profile.settings?.autoClassify ?? true);
    setThreshold(Math.round((profile.settings?.confidenceThreshold ?? 0.75) * 100));
  }, [profile]);

  async function save() {
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: name.trim() || null,
        program: program.trim() || "Bachelor Business & Management",
        settings: { autoClassify, confidenceThreshold: threshold / 100 },
      })
      .eq("id", user!.id);
    if (error) return toast(error.message, "error");
    toast("Paramètres enregistrés");
    reload();
  }

  async function signOut() {
    if (!(await confirm({ title: "Se déconnecter ?", message: "Tu devras te reconnecter pour accéder à tes documents.", confirmLabel: "Se déconnecter" }))) return;
    await supabase.auth.signOut();
    window.location.assign(new URL("/login", window.location.origin));
  }


  return (
    <div className="max-w-2xl animate-fade-in">
      <PageHeader title="Paramètres" />

      <h2 className="mb-2 text-[15px] font-semibold">Apparence</h2>
      <Card className="mb-6 p-5">
        {mounted && (
          <Segmented
            value={(theme ?? "system") as "light" | "dark" | "system"}
            onChange={setTheme}
            options={[
              { value: "light", label: <span className="flex items-center gap-1.5"><Sun className="h-3.5 w-3.5" />Clair</span> },
              { value: "dark", label: <span className="flex items-center gap-1.5"><Moon className="h-3.5 w-3.5" />Sombre</span> },
              { value: "system", label: <span className="flex items-center gap-1.5"><Monitor className="h-3.5 w-3.5" />Système</span> },
            ]}
          />
        )}
      </Card>

      <h2 className="mb-2 text-[15px] font-semibold">Profil</h2>
      <Card className="mb-6 space-y-4 p-5">
        <label className="block"><Label>Prénom</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block"><Label>Formation</Label><Input value={program} onChange={(e) => setProgram(e.target.value)} /></label>
        <p className="text-xs text-muted">Compte : {user?.email}</p>
      </Card>

      <h2 className="mb-2 text-[15px] font-semibold">Classement intelligent</h2>
      <Card className="mb-6 space-y-4 p-5">
        <label className="flex items-center justify-between gap-4">
          <span>
            <span className="block text-sm font-medium">Ranger automatiquement les documents</span>
            <span className="block text-xs text-muted">Sinon, chaque suggestion de Claude doit être confirmée.</span>
          </span>
          <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={autoClassify} onChange={(e) => setAutoClassify(e.target.checked)} />
        </label>
        <label className="block">
          <Label>Seuil de confiance pour le rangement automatique : {threshold} %</Label>
          <input type="range" min={50} max={95} step={5} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full accent-[var(--accent)]" disabled={!autoClassify} />
          <span className="text-xs text-muted">En dessous de ce seuil, ou si Claude propose une nouvelle matière, il te demande confirmation.</span>
        </label>
      </Card>
      <div className="mb-8 flex justify-end"><Button variant="primary" onClick={save}>Enregistrer</Button></div>

      <h2 className="mb-2 text-[15px] font-semibold">Intégrations (serveur)</h2>
      <Card className="mb-6 divide-y divide-line px-5">
        <Row ok={status?.claude} label="API Claude (Anthropic)" hint={status?.claude ? "Clé configurée côté serveur — jamais exposée au navigateur." : "Ajoute ANTHROPIC_API_KEY dans les variables d'environnement du serveur."} />
        <Row ok={status?.googleDrive} label="Google Drive (OAuth)" hint={status?.googleDrive ? "Identifiants OAuth configurés." : "Ajoute GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, TOKEN_ENCRYPTION_KEY, NEXT_PUBLIC_GOOGLE_API_KEY, NEXT_PUBLIC_GOOGLE_APP_ID."} />
        <Row ok={status?.serviceRole} label="Traitement des documents" hint={status?.serviceRole ? "Clé de service Supabase configurée." : "Ajoute SUPABASE_SERVICE_ROLE_KEY (côté serveur uniquement)."} />
        <Row
          ok={!status?.embeddings?.lastError}
          label="Recherche sémantique"
          hint={status?.embeddings?.lastError ? `Modèle d'embeddings indisponible : ${status.embeddings.lastError}. La recherche plein texte reste active.` : "Modèle multilingue local (téléchargé au premier usage)."}
        />
      </Card>
      <p className="mb-8 text-xs text-muted">Le détail de chaque configuration se trouve dans le README du projet. <Link href="/drive" className="text-accent">Gérer Google Drive</Link></p>

      <Button onClick={signOut}><LogOut className="h-4 w-4" /> Se déconnecter</Button>
    </div>
  );
}
