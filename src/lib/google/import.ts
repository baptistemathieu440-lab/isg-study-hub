import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { driveTargetFor, mimeForExtension, safeStorageName, titleFromFilename } from "@/lib/ingest/file-types";
import { logActivity, processDocument } from "@/lib/ingest/process";
import { downloadFile, getAccessToken, getFileMeta } from "./drive";

const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Importe des fichiers Drive dans la bibliothèque : copie indépendante dans le stockage
 * privé de l'application, puis traitement (extraction, indexation, classement IA).
 */
export async function runDriveImports(userId: string, importIds: string[]) {
  const db = getSupabaseAdmin();
  let token: string;
  try {
    token = await getAccessToken(userId);
  } catch (err) {
    await db
      .from("drive_imports")
      .update({ status: "error", error_message: err instanceof Error ? err.message : "Connexion Drive impossible" })
      .in("id", importIds);
    return;
  }

  for (const importId of importIds) {
    const { data: job } = await db
      .from("drive_imports")
      .select("*")
      .eq("id", importId)
      .eq("user_id", userId)
      .single();
    if (!job || job.status !== "pending") continue;
    await db.from("drive_imports").update({ status: "importing" }).eq("id", importId);
    try {
      const meta = await getFileMeta(token, job.drive_file_id);
      const target = driveTargetFor(meta.name, meta.mimeType);
      if (!target) throw new Error("Format non pris en charge (dossier, formulaire, dessin…)");
      if (meta.size && Number(meta.size) > MAX_BYTES) throw new Error("Fichier trop volumineux (50 Mo maximum)");

      const buffer = await downloadFile(token, meta.id, target.exportMime);
      if (buffer.length > MAX_BYTES) throw new Error("Fichier trop volumineux (50 Mo maximum)");
      const hash = createHash("sha256").update(buffer).digest("hex");

      const { data: dup } = await db
        .from("documents")
        .select("id")
        .eq("user_id", userId)
        .eq("content_hash", hash)
        .limit(1)
        .maybeSingle();
      if (dup) {
        await db
          .from("drive_imports")
          .update({ status: "duplicate", document_id: dup.id, error_message: "Ce fichier est déjà dans ta bibliothèque" })
          .eq("id", importId);
        continue;
      }

      const filename = target.exportMime && !meta.name.toLowerCase().endsWith(`.${target.ext}`)
        ? `${meta.name}.${target.ext}`
        : meta.name;
      const docId = randomUUID();
      const path = `${userId}/${docId}/v1/${safeStorageName(filename)}`;
      const mime = mimeForExtension(target.ext);
      const { error: upErr } = await db.storage.from("documents").upload(path, buffer, { contentType: mime, upsert: false });
      if (upErr) throw new Error(`Stockage : ${upErr.message}`);

      const { error: insErr } = await db.from("documents").insert({
        id: docId,
        user_id: userId,
        title: titleFromFilename(filename),
        original_filename: filename,
        mime_type: mime,
        file_ext: target.ext,
        size_bytes: buffer.length,
        storage_path: path,
        content_hash: hash,
        source: "drive",
        drive_file_id: meta.id,
        status: "uploaded",
      });
      if (insErr) throw new Error(insErr.message);
      await db.from("document_versions").insert({
        document_id: docId,
        user_id: userId,
        version: 1,
        storage_path: path,
        content_hash: hash,
        size_bytes: buffer.length,
        original_filename: filename,
      });
      await db.from("drive_imports").update({ status: "done", document_id: docId, error_message: null }).eq("id", importId);
      await logActivity(userId, "drive_import", `Import Drive de « ${titleFromFilename(filename)} »`, "document", docId);
      await processDocument(docId, userId, { classify: true });
    } catch (err) {
      await db
        .from("drive_imports")
        .update({ status: "error", error_message: err instanceof Error ? err.message : "Erreur inconnue" })
        .eq("id", importId);
    }
  }
}
