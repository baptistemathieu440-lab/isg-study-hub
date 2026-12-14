"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { Button, Input, Label, Segmented } from "@/components/ui";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"signin" | "signup" | "magic">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(
    params.get("error") ? { tone: "error", text: "Lien invalide ou expiré. Réessaie." } : null,
  );

  const next = params.get("next") ?? "/";
  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    const supabase = getSupabaseBrowser();
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectTo(), data: { display_name: name || undefined } },
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else {
          setMessage({ tone: "info", text: "Compte créé. Confirme ton adresse via l'e-mail reçu, puis connecte-toi." });
        }
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo(), shouldCreateUser: false } });
        if (error) throw error;
        setMessage({ tone: "info", text: "Lien de connexion envoyé. Ouvre l'e-mail sur cet appareil." });
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : "Erreur";
      setMessage({
        tone: "error",
        text: /Invalid login credentials/i.test(text)
          ? "E-mail ou mot de passe incorrect."
          : /Email not confirmed/i.test(text)
            ? "Adresse e-mail non confirmée. Vérifie ta boîte de réception."
            : text,
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-[380px] animate-pop-in">
      <div className="mb-7 flex flex-col items-center text-center">
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-[16px] bg-gradient-to-br from-[#0A84FF] to-[#5E5CE6] text-white shadow-card">
          <GraduationCap className="h-7 w-7" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">ISG Study Hub</h1>
        <p className="mt-1 text-sm text-muted">Ton espace de travail universitaire</p>
      </div>
      <div className="rounded-[18px] border border-line bg-elevated p-6 shadow-card">
        <Segmented
          className="mb-5 w-full [&>button]:flex-1"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setMessage(null);
          }}
          options={[
            { value: "signin", label: "Connexion" },
            { value: "signup", label: "Créer un compte" },
            { value: "magic", label: "Lien e-mail" },
          ]}
        />
        <form onSubmit={submit} className="space-y-3.5">
          {mode === "signup" && (
            <label className="block">
              <Label>Prénom</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
            </label>
          )}
          <label className="block">
            <Label>Adresse e-mail</Label>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
          {mode !== "magic" && (
            <label className="block">
              <Label>Mot de passe</Label>
              <Input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
              />
            </label>
          )}
          {message && (
            <p className={message.tone === "error" ? "text-sm text-danger" : "text-sm text-accent"}>{message.text}</p>
          )}
          <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={loading}>
            {mode === "signin" ? "Se connecter" : mode === "signup" ? "Créer mon compte" : "Recevoir le lien"}
          </Button>
        </form>
      </div>
    </div>
  );
}
