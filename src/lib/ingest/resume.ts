import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { processDocument } from "./process";
import { runDriveImports } from "@/lib/google/import";

export async function resumeInterruptedWork() {
  const db = getSupabaseAdmin();
  const { data: docs } = await db
    .from("documents")
    .select("id,user_id,subject_id")
    .in("status", ["uploaded", "processing"])
    .limit(200);
  const { data: jobs } = await db
    .from("drive_imports")
    .select("id,user_id")
    .in("status", ["pending", "importing"])
    .limit(200);
  if (jobs?.length) {
    await db.from("drive_imports").update({ status: "pending" }).in("id", jobs.map((j) => j.id));
    const byUser = new Map<string, string[]>();
    for (const j of jobs) byUser.set(j.user_id, [...(byUser.get(j.user_id) ?? []), j.id]);
    for (const [userId, ids] of byUser) await runDriveImports(userId, ids);
  }
  for (const d of docs ?? []) {
    await processDocument(d.id, d.user_id, { classify: !d.subject_id });
  }
  if (docs?.length || jobs?.length) {
    console.log(`[resume] ${docs?.length ?? 0} document(s) et ${jobs?.length ?? 0} import(s) Drive repris`);
  }
}
