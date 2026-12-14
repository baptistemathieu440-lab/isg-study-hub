/**
 * Au démarrage du serveur : reprend les imports interrompus (redémarrage, déploiement).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return;
  setTimeout(async () => {
    try {
      const { resumeInterruptedWork } = await import("./lib/ingest/resume");
      await resumeInterruptedWork();
    } catch (err) {
      console.error("[resume]", err);
    }
  }, 5000);
}
