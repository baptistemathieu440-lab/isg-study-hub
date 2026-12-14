import { NextResponse } from "next/server";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/ingest/process";

/** Suppression définitive d'un document et de toutes ses versions. */
export const DELETE = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { supabase, user } = await requireUser();
  const { data: doc } = await supabase.from("documents").select("id,title,storage_path").eq("id", id).single();
  if (!doc) throw new HttpError(404, "Document introuvable");
  const { data: versions } = await supabase.from("document_versions").select("storage_path").eq("document_id", id);
  const paths = [...new Set([doc.storage_path, ...(versions ?? []).map((v) => v.storage_path)])];
  const { error: sErr } = await supabase.storage.from("documents").remove(paths);
  if (sErr) throw new HttpError(500, `Suppression du fichier impossible : ${sErr.message}`);
  await supabase.from("favorites").delete().eq("item_type", "document").eq("item_id", id);
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) throw new HttpError(500, error.message);
  await logActivity(user.id, "document_deleted", `« ${doc.title} » supprimé`);
  return NextResponse.json({ ok: true });
});
