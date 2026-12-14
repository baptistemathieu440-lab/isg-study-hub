import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { serverEnv } from "@/lib/env";

let client: Anthropic | undefined;

export class ClaudeNotConfiguredError extends Error {
  constructor() {
    super(
      "L'API Claude n'est pas configurée : ajoute ANTHROPIC_API_KEY dans les variables d'environnement du serveur.",
    );
  }
}

/** Client Anthropic côté serveur uniquement. La clé n'est jamais exposée au navigateur. */
export function getClaude(): Anthropic {
  const { anthropicApiKey } = serverEnv();
  if (!anthropicApiKey) throw new ClaudeNotConfiguredError();
  if (!client) client = new Anthropic({ apiKey: anthropicApiKey });
  return client;
}

export function claudeModel() {
  return serverEnv().anthropicModel;
}

/** Bêta de repli côté serveur : si le modèle principal refuse, l'API relance sur un modèle de repli. */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** Traduit les erreurs de l'API en messages compréhensibles. */
export function claudeErrorMessage(err: unknown): string {
  if (err instanceof ClaudeNotConfiguredError) return err.message;
  if (err instanceof Anthropic.AuthenticationError) {
    return "Clé API Claude invalide. Vérifie ANTHROPIC_API_KEY.";
  }
  if (err instanceof Anthropic.RateLimitError) {
    return "Limite d'utilisation de Claude atteinte. Réessaie dans un instant.";
  }
  if (err instanceof Anthropic.BadRequestError) {
    return `Requête refusée par Claude : ${err.message}`;
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return "Impossible de joindre l'API Claude. Vérifie la connexion du serveur.";
  }
  if (err instanceof Anthropic.APIError) {
    return `Erreur de l'API Claude (${err.status ?? "?"}).`;
  }
  return err instanceof Error ? err.message : "Erreur inconnue";
}
