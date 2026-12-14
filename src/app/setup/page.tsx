import { isSupabaseConfigured } from "@/lib/env";

export const metadata = { title: "Configuration" };

export default function SetupPage() {
  const ok = isSupabaseConfigured();
  return (
    <main className="mx-auto max-w-xl px-6 py-20">
      <h1 className="text-2xl font-bold tracking-tight">Configuration requise</h1>
      {ok ? (
        <p className="mt-3 text-muted">Supabase est configuré. <a className="text-accent" href="/login">Se connecter</a></p>
      ) : (
        <div className="mt-3 space-y-3 text-sm text-muted">
          <p>
            Les variables <code>NEXT_PUBLIC_SUPABASE_URL</code> et <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> ne sont pas
            définies sur ce serveur.
          </p>
          <p>Copie <code>.env.example</code> vers <code>.env.local</code>, renseigne les valeurs, puis redémarre l&apos;application. Le README détaille chaque étape.</p>
        </div>
      )}
    </main>
  );
}
