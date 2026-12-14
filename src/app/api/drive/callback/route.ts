import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/supabase/server";
import { exchangeCode, saveConnection } from "@/lib/google/drive";
import { logActivity } from "@/lib/ingest/process";
import { serverEnv } from "@/lib/env";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (status: string, message?: string) => {
    const target = new URL("/drive", serverEnv().appUrl);
    target.searchParams.set("status", status);
    if (message) target.searchParams.set("message", message);
    return NextResponse.redirect(target);
  };
  try {
    const { user } = await requireUser();
    const store = await cookies();
    const expected = store.get("g_oauth_state")?.value;
    store.delete({ name: "g_oauth_state", path: "/api/drive" });
    if (url.searchParams.get("error")) return back("error", "Connexion annulée.");
    const state = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (!expected || !state || state !== expected || !code) return back("error", "Requête invalide, réessaie.");
    const tokens = await exchangeCode(code);
    await saveConnection(user.id, tokens);
    await logActivity(user.id, "drive_connected", "Google Drive connecté");
    return back("connected");
  } catch (err) {
    return back("error", err instanceof Error ? err.message : "Connexion impossible");
  }
}
