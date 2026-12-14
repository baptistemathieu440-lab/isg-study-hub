import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { requireUser } from "@/lib/supabase/server";
import { disconnect } from "@/lib/google/drive";
import { logActivity } from "@/lib/ingest/process";

export const POST = handler(async () => {
  const { user } = await requireUser();
  await disconnect(user.id);
  await logActivity(user.id, "drive_disconnected", "Google Drive déconnecté");
  return NextResponse.json({ ok: true });
});
