import { NextResponse, after } from "next/server";
import { z } from "zod";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { extensionOf, isSupportedFilename, mimeForExtension, titleFromFilename } from "@/lib/ingest/file-types";
import { processDocument, logActivity } from "@/lib/ingest/process";
import { integrationStatus } from "@/lib/env";

export const maxDuration = 300;

const Body = z.object({
  id: z.string().uuid(),
  filename: z.string().min(1).max(255),
  size: z.number().int().nonnegative(),
  hash: z.string().length(64),
  storage_path: z.string().min(1),
  mode: z.enum(["new", "version"]).default("new"),
  target_document_id: z.string().uuid().optional(),
  subject_id: z.string().uuid().nullable().optional(),
  category: z.enum(["cours", "exercices", "etudes_de_cas", "examens"]).nullable().optional(),
  chapter_id: z.string().uuid().nullable().optional(),
});

/** Enregistre un fichier déjà envoyé dans le stockage privé, puis lance son traitement. */
export const POST = handler(async (req: Request) => {
  const { supabase, user } = await requireUser();
  const body = Body.parse(await req.json());

  if (!isSupportedFilename(body.filename)) throw new HttpError(400, "Format non pris en charge");
  if (!body.storage_path.startsWith(`${user.id}/`)) throw new HttpError(403, "Chemin de stockage invalide");

  const ext = extensionOf(body.filename);
  const mime = mimeForExtension(ext);
  if (!integrationStatus().serviceRole) {
    throw new HttpError(500, "SUPABASE_SERVICE_ROLE_KEY manquante : le traitement des documents est impossible.");
  }

  if (body.mode === "version") {
    if (!body.target_document_id) throw new HttpError(400, "Document cible manquant");
    const { data: target } = await supabase
      .from("documents")
      .select("id,title,current_version")
      .eq("id", body.target_document_id)
      .single();
    if (!target) throw new HttpError(404, "Document introuvable");
    const version = target.current_version + 1;
    const { error: vErr } = await supabase.from("document_versions").insert({
      document_id: target.id,
      user_id: user.id,
      version,
      storage_path: body.storage_path,
      content_hash: body.hash,
      size_bytes: body.size,
      original_filename: body.filename,
    });
    if (vErr) throw new HttpError(500, vErr.message);
    const { error: uErr } = await supabase
      .from("documents")
      .update({
        current_version: version,
        storage_path: body.storage_path,
        content_hash: body.hash,
        size_bytes: body.size,
        original_filename: body.filename,
        mime_type: mime,
        file_ext: ext,
        status: "uploaded",
      })
      .eq("id", target.id);
    if (uErr) throw new HttpError(500, uErr.message);
    await logActivity(user.id, "document_version", `Nouvelle version (v${version}) de « ${target.title} »`, "document", target.id);
    after(() => processDocument(target.id, user.id, { classify: false }));
    return NextResponse.json({ id: target.id, version });
  }

  const manual = Boolean(body.subject_id);
  const { error } = await supabase.from("documents").insert({
    id: body.id,
    user_id: user.id,
    title: titleFromFilename(body.filename),
    original_filename: body.filename,
    mime_type: mime,
    file_ext: ext,
    size_bytes: body.size,
    storage_path: body.storage_path,
    content_hash: body.hash,
    subject_id: body.subject_id ?? null,
    category: body.category ?? (manual ? "cours" : null),
    chapter_id: body.chapter_id ?? null,
    status: "uploaded",
  });
  if (error) throw new HttpError(500, error.message);
  await supabase.from("document_versions").insert({
    document_id: body.id,
    user_id: user.id,
    version: 1,
    storage_path: body.storage_path,
    content_hash: body.hash,
    size_bytes: body.size,
    original_filename: body.filename,
  });
  await logActivity(user.id, "document_imported", `Import de « ${titleFromFilename(body.filename)} »`, "document", body.id);

  // Toujours analyser le contenu (thème, description) ; le classement n'est appliqué
  // automatiquement que si le document n'a pas été rangé manuellement.
  after(() => processDocument(body.id, user.id, { classify: true }));
  return NextResponse.json({ id: body.id });
});
