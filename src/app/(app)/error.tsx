"use client";

import { Button } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
      <p className="text-lg font-semibold">Une erreur est survenue</p>
      <p className="max-w-md text-sm text-muted">{error.message || "Réessaie dans un instant."}</p>
      <Button onClick={reset}>Réessayer</Button>
    </div>
  );
}
