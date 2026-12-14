import { NextResponse, after } from "next/server";
import { z } from "zod";
import { handler } from "@/lib/api/route";
import { requireUser } from "@/lib/supabase/server";
import { runDriveImports } from "@/lib/google/import";

export const maxDuration = 300;

const Body = z.object({
  files: z.array(z.object({ id: z.string().min(1).max(200), name: z.string().max(300), mimeType: z.string().max(200) })).min(1).max(50),
  force: z.boolean().default(false),
});

/** Lance l'import de fichiers Drive. La progression est suivie via la table drive_imports. */
export const POST = handler(async (req: Request) => {
  const { supabase, user } = await requireUser();
  const { files, force } = Body.parse(await req.json());

  const { data: existing } = await supabase
    .from("documents")
    .select("id,drive_file_id")
    .in("drive_file_id", files.map((f) => f.id));
  const already = new Map((existing ?? []).map((d) => [d.drive_file_id, d.id]));

  const rows = files.map((f) => ({
    user_id: user.id,
    drive_file_id: f.id,
    name: f.name,
    mime_type: f.mimeType,
    status: !force && already.has(f.id) ? "duplicate" : "pending",
    document_id: !force ? already.get(f.id) ?? null : null,
    error_message: !force && already.has(f.id) ? "Déjà importé depuis Drive" : null,
  }));
  const { data: jobs, error } = await supabase.from("drive_imports").insert(rows).select("id,status");
  if (error) throw new Error(error.message);
  const pending = (jobs ?? []).filter((j) => j.status === "pending").map((j) => j.id);
  if (pending.length) after(() => runDriveImports(user.id, pending));
  return NextResponse.json({ jobs: (jobs ?? []).map((j) => j.id) });
});
