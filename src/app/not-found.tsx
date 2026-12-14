import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-5xl font-bold tracking-tight">404</p>
      <p className="text-muted">Cette page n&apos;existe pas.</p>
      <Link href="/" className="text-accent">Retour au tableau de bord</Link>
    </main>
  );
}
