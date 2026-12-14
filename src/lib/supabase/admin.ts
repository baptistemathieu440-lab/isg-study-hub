import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv, serverEnv } from "@/lib/env";

let admin: SupabaseClient | undefined;

/**
 * Client "service role" : contourne la RLS. Réservé aux traitements serveur
 * (ingestion en arrière-plan, jetons Google). Toujours filtrer par user_id.
 */
export function getSupabaseAdmin(): SupabaseClient {
  const key = serverEnv().supabaseServiceRoleKey;
  if (!key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY manquante côté serveur");
  }
  if (!admin) {
    admin = createClient(publicEnv.supabaseUrl, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}
