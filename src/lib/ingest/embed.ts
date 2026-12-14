import "server-only";
import { serverEnv } from "@/lib/env";

/**
 * Embeddings multilingues calculés localement sur le serveur (aucune clé API requise) :
 * modèle multilingual-e5-small (384 dimensions), téléchargé au premier usage puis mis en cache.
 * Si le modèle ne peut pas être chargé, la recherche plein texte reste disponible.
 */
type Extractor = (texts: string[], opts: { pooling: "mean"; normalize: boolean }) => Promise<{
  tolist(): number[][];
}>;

let extractorPromise: Promise<Extractor> | null = null;
let lastError: string | null = null;

async function getExtractor(): Promise<Extractor> {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.cacheDir = process.env.EMBEDDINGS_CACHE_DIR || "./.models-cache";
      const extractor = await pipeline("feature-extraction", serverEnv().embeddingsModel, {
        dtype: "q8",
      });
      return extractor as unknown as Extractor;
    })().catch((err) => {
      extractorPromise = null;
      lastError = err instanceof Error ? err.message : String(err);
      throw err;
    });
  }
  return extractorPromise;
}

export const EMBEDDING_DIM = 384;

async function embed(texts: string[], prefix: "query: " | "passage: "): Promise<number[][]> {
  const extractor = await getExtractor();
  const out: number[][] = [];
  const batch = 16;
  for (let i = 0; i < texts.length; i += batch) {
    const slice = texts.slice(i, i + batch).map((t) => prefix + t.slice(0, 2000));
    const tensor = await extractor(slice, { pooling: "mean", normalize: true });
    out.push(...tensor.tolist());
  }
  return out;
}

export async function embedPassages(texts: string[]): Promise<number[][] | null> {
  try {
    return await embed(texts, "passage: ");
  } catch (err) {
    console.error("[embeddings] indisponibles :", err);
    return null;
  }
}

export async function embedQuery(text: string): Promise<number[] | null> {
  try {
    const [v] = await embed([text], "query: ");
    return v;
  } catch (err) {
    console.error("[embeddings] indisponibles :", err);
    return null;
  }
}

export function embeddingsStatus() {
  return { lastError };
}

/** Format attendu par pgvector. */
export function toPgVector(v: number[] | null): string | null {
  return v ? `[${v.map((x) => x.toFixed(6)).join(",")}]` : null;
}
