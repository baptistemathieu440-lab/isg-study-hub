import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { requireUser } from "@/lib/supabase/server";
import { integrationStatus } from "@/lib/env";
import { embeddingsStatus } from "@/lib/ingest/embed";

/** État des intégrations (sans jamais exposer les clés). */
export const GET = handler(async () => {
  await requireUser();
  return NextResponse.json({ ...integrationStatus(), embeddings: embeddingsStatus() });
});
