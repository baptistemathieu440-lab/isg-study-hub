import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { authorizationUrl } from "@/lib/google/drive";
import { integrationStatus } from "@/lib/env";

/** Démarre le consentement OAuth Google (protection CSRF par paramètre "state"). */
export const GET = handler(async () => {
  await requireUser();
  if (!integrationStatus().googleDrive) {
    throw new HttpError(503, "Google Drive n'est pas configuré sur le serveur (voir README).");
  }
  const state = randomBytes(24).toString("base64url");
  const store = await cookies();
  store.set("g_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/api/drive",
  });
  return NextResponse.redirect(authorizationUrl(state));
});
