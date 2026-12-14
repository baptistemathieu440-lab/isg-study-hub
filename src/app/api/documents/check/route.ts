import { NextResponse } from "next/server";
import { z } from "zod";
import { handler } from "@/lib/api/route";
import { requireUser } from "@/lib/supabase/server";

const Body = z.object({
  files: z.array(z.object({ key: z.string(), hash: z.string().length(64), filename: z.string() })).max(100),
});

/**
 * Détection des doublons avant import :
 * - même contenu (empreinte SHA-256) => fichier identique déjà importé ;
 * - même nom de fichier, contenu différent => probablement une version mise à jour.
 */
export const POST = handler(async (req: Request) => {
  const { supabase } = await requireUser();
  const { files } = Body.parse(await req.json());
  const hashes = [...new Set(files.map((f) => f.hash))];
  const names = [...new Set(files.map((f) => f.filename))];

  const [{ data: sameHashDocs }, { data: sameHashVersions }, { data: sameName }] = await Promise.all([
    supabase.from("documents").select("id,title,original_filename,content_hash").in("content_hash", hashes),
    supabase.from("document_versions").select("document_id,content_hash,version").in("content_hash", hashes),
    supabase.from("documents").select("id,title,original_filename,current_version").in("original_filename", names),
  ]);

  const results = files.map((f) => {
    const identical =
      sameHashDocs?.find((d) => d.content_hash === f.hash) ??
      (() => {
        const v = sameHashVersions?.find((x) => x.content_hash === f.hash);
        return v ? { id: v.document_id, title: `version ${v.version}` } : undefined;
      })();
    const named = sameName?.find((d) => d.original_filename === f.filename);
    return {
      key: f.key,
      identical: identical ? { id: identical.id, title: identical.title } : null,
      sameName: !identical && named ? { id: named.id, title: named.title, version: named.current_version } : null,
    };
  });
  return NextResponse.json({ results });
});
