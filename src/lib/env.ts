/**
 * Accès centralisé aux variables d'environnement.
 * Les variables sans préfixe NEXT_PUBLIC_ ne sont JAMAIS envoyées au navigateur.
 */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  googleApiKey: process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? "",
  googleAppId: process.env.NEXT_PUBLIC_GOOGLE_APP_ID ?? "",
};

export function isSupabaseConfigured() {
  return Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);
}

export function serverEnv() {
  if (typeof window !== "undefined") {
    throw new Error("serverEnv() ne doit être appelé que côté serveur");
  }
  return {
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
    anthropicModel: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
    googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY ?? "",
    appUrl: (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),
    embeddingsModel: process.env.EMBEDDINGS_MODEL || "Xenova/multilingual-e5-small",
  };
}

export function integrationStatus() {
  const env = serverEnv();
  return {
    claude: Boolean(env.anthropicApiKey),
    googleDrive: Boolean(
      env.googleClientId && env.googleClientSecret && env.tokenEncryptionKey &&
        publicEnv.googleApiKey,
    ),
    serviceRole: Boolean(env.supabaseServiceRoleKey),
  };
}
