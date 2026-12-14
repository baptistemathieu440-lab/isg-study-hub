import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { requireUser } from "@/lib/supabase/server";
import { getConnection } from "@/lib/google/drive";
import { integrationStatus } from "@/lib/env";

export const GET = handler(async () => {
  const { user } = await requireUser();
  const configured = integrationStatus().googleDrive;
  const conn = configured ? await getConnection(user.id) : null;
  return NextResponse.json({
    configured,
    connected: Boolean(conn),
    email: conn?.google_email ?? null,
    connected_at: conn?.connected_at ?? null,
  });
});
