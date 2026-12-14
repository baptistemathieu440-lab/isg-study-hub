import { NextResponse, after } from "next/server";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { processDocument } from "@/lib/ingest/process";

export const maxDuration = 300;

/** Relance le traitement d'un document (import interrompu, erreur, ré-analyse IA). */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { supabase, user } = await requireUser();
  const { data: doc } = await supabase.from("documents").select("id,subject_id").eq("id", id).single();
  if (!doc) throw new HttpError(404, "Document introuvable");
  const url = new URL(req.url);
  const reclassify = url.searchParams.get("reclassify") === "1";
  if (reclassify) {
    await supabase.from("documents").update({ subject_id: null, chapter_id: null, category: null }).eq("id", id);
  }
  await supabase.from("documents").update({ status: "uploaded", error_message: null }).eq("id", id);
  after(() => processDocument(id, user.id, { classify: true }));
  return NextResponse.json({ ok: true });
});
