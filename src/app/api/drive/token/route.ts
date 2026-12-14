import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { DriveNotConnectedError, getAccessToken } from "@/lib/google/drive";

/**
 * Jeton d'accès de courte durée, limité au périmètre drive.file, transmis au sélecteur
 * Google (Picker) dans le navigateur. Le jeton d'actualisation reste chiffré côté serveur.
 */
export const GET = handler(async () => {
  const { user } = await requireUser();
  try {
    const token = await getAccessToken(user.id);
    return NextResponse.json({ access_token: token }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof DriveNotConnectedError) throw new HttpError(409, err.message);
    throw err;
  }
});
