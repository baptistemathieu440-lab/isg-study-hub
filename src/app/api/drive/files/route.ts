import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { requireUser } from "@/lib/supabase/server";
import { getAccessToken, listAccessibleFiles } from "@/lib/google/drive";

/** Fichiers Drive déjà sélectionnés via le Picker, avec leur statut d'import. */
export const GET = handler(async (req: Request) => {
  const { supabase, user } = await requireUser();
  const q = new URL(req.url).searchParams.get("q") ?? undefined;
  const token = await getAccessToken(user.id);
  const files = await listAccessibleFiles(token, q?.slice(0, 100));
  const { data: imported } = await supabase
    .from("documents")
    .select("id,drive_file_id")
    .in("drive_file_id", files.map((f) => f.id));
  const map = new Map((imported ?? []).map((d) => [d.drive_file_id, d.id]));
  return NextResponse.json({ files: files.map((f) => ({ ...f, imported_document_id: map.get(f.id) ?? null })) });
});
