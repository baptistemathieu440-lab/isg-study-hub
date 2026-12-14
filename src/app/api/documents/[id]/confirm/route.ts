import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { findByName } from "@/lib/ai/classification-logic";
import { logActivity } from "@/lib/ingest/process";

const Body = z.object({
  subject_id: z.string().uuid().nullable(),
  new_subject_name: z.string().trim().min(1).max(120).nullable().optional(),
  category: z.enum(["cours", "exercices", "etudes_de_cas", "examens"]),
  chapter_name: z.string().trim().max(200).nullable().optional(),
  title: z.string().trim().min(1).max(300),
});

/** Valide (ou corrige) le classement proposé par l'IA. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { supabase, user } = await requireUser();
  const body = Body.parse(await req.json());

  let subjectId = body.subject_id;
  if (!subjectId) {
    if (!body.new_subject_name) throw new HttpError(400, "Choisis une matière");
    const { data: existing } = await supabase.from("subjects").select("id,name");
    const match = findByName(existing ?? [], body.new_subject_name);
    if (match) subjectId = match.id;
    else {
      const { data: created, error } = await supabase
        .from("subjects")
        .insert({ user_id: user.id, name: body.new_subject_name, position: existing?.length ?? 0 })
        .select("id")
        .single();
      if (error || !created) throw new HttpError(500, error?.message ?? "Création impossible");
      subjectId = created.id;
      await logActivity(user.id, "subject_created", `Matière « ${body.new_subject_name} » créée`, "subject", created.id);
    }
  }

  let chapterId: string | null = null;
  if (body.chapter_name) {
    const { data: chapters } = await supabase.from("chapters").select("id,name").eq("subject_id", subjectId);
    const match = findByName(chapters ?? [], body.chapter_name);
    if (match) chapterId = match.id;
    else {
      const { data: created } = await supabase
        .from("chapters")
        .insert({ user_id: user.id, subject_id: subjectId, name: body.chapter_name, position: chapters?.length ?? 0 })
        .select("id")
        .single();
      chapterId = created?.id ?? null;
    }
  }

  const { error } = await supabase
    .from("documents")
    .update({
      subject_id: subjectId,
      category: body.category,
      chapter_id: chapterId,
      title: body.title,
      status: "ready",
      error_message: null,
    })
    .eq("id", id);
  if (error) throw new HttpError(500, error.message);
  await logActivity(user.id, "document_classified", `« ${body.title} » classé`, "document", id);
  return NextResponse.json({ ok: true, subject_id: subjectId, chapter_id: chapterId });
});
