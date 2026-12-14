import "server-only";
import { serverEnv } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "./crypto";

/**
 * Permission minimale : drive.file. L'application n'accède qu'aux fichiers que
 * l'utilisateur choisit explicitement dans le sélecteur Google (Picker).
 * Elle ne peut ni lister tout le Drive, ni modifier/supprimer les originaux.
 */
export const DRIVE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"];

export function redirectUri() {
  return `${serverEnv().appUrl}/api/drive/callback`;
}

export function authorizationUrl(state: string) {
  const env = serverEnv();
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: DRIVE_SCOPES.join(" "),
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

export async function exchangeCode(code: string): Promise<TokenResponse> {
  const env = serverEnv();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  const json = (await res.json()) as TokenResponse;
  if (!res.ok) throw new Error(json.error_description || json.error || "Échange du code Google impossible");
  return json;
}

export function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

export async function saveConnection(userId: string, tokens: TokenResponse) {
  if (!tokens.refresh_token) {
    throw new Error("Google n'a pas fourni de jeton d'actualisation. Déconnecte puis reconnecte Google Drive.");
  }
  const { error } = await getSupabaseAdmin()
    .from("google_connections")
    .upsert({
      user_id: userId,
      google_email: emailFromIdToken(tokens.id_token),
      refresh_token_encrypted: encryptSecret(tokens.refresh_token),
      scope: tokens.scope,
      connected_at: new Date().toISOString(),
    });
  if (error) throw new Error(error.message);
}

export async function getConnection(userId: string) {
  const { data } = await getSupabaseAdmin()
    .from("google_connections")
    .select("google_email,scope,connected_at,refresh_token_encrypted")
    .eq("user_id", userId)
    .maybeSingle();
  return data as
    | { google_email: string | null; scope: string; connected_at: string; refresh_token_encrypted: string }
    | null;
}

export class DriveNotConnectedError extends Error {
  constructor() {
    super("Google Drive n'est pas connecté.");
  }
}

/** Jeton d'accès de courte durée (1 h), obtenu à partir du jeton d'actualisation chiffré. */
export async function getAccessToken(userId: string): Promise<string> {
  const conn = await getConnection(userId);
  if (!conn) throw new DriveNotConnectedError();
  const env = serverEnv();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: decryptSecret(conn.refresh_token_encrypted),
      grant_type: "refresh_token",
    }),
  });
  const json = (await res.json()) as TokenResponse;
  if (!res.ok) {
    if (json.error === "invalid_grant") {
      await getSupabaseAdmin().from("google_connections").delete().eq("user_id", userId);
      throw new Error("L'accès Google a expiré ou a été révoqué. Reconnecte Google Drive.");
    }
    throw new Error(json.error_description || "Actualisation du jeton Google impossible");
  }
  return json.access_token;
}

/** Déconnexion sécurisée : révocation du jeton chez Google puis suppression locale. */
export async function disconnect(userId: string) {
  const conn = await getConnection(userId);
  if (conn) {
    try {
      const token = decryptSecret(conn.refresh_token_encrypted);
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      });
    } catch (err) {
      console.error("[drive] révocation", err);
    }
  }
  await getSupabaseAdmin().from("google_connections").delete().eq("user_id", userId);
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
}

async function driveFetch(token: string, url: string) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const text = await res.text();
    let message = `Erreur Google Drive (${res.status})`;
    try {
      message = JSON.parse(text).error?.message ?? message;
    } catch {}
    throw new Error(message);
  }
  return res;
}

export async function getFileMeta(token: string, fileId: string): Promise<DriveFileMeta> {
  const res = await driveFetch(
    token,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime&supportsAllDrives=true`,
  );
  return res.json();
}

/** Lecture seule : télécharge (ou exporte pour les formats Google) sans jamais modifier l'original. */
export async function downloadFile(token: string, fileId: string, exportMime?: string): Promise<Buffer> {
  const id = encodeURIComponent(fileId);
  const url = exportMime
    ? `https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(exportMime)}`
    : `https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`;
  const res = await driveFetch(token, url);
  return Buffer.from(await res.arrayBuffer());
}

/** Fichiers auxquels l'application a déjà eu accès (sélectionnés auparavant). */
export async function listAccessibleFiles(token: string, query?: string): Promise<DriveFileMeta[]> {
  const q = ["trashed = false", "mimeType != 'application/vnd.google-apps.folder'"];
  if (query) q.push(`name contains '${query.replace(/['\\]/g, "\\$&")}'`);
  const params = new URLSearchParams({
    q: q.join(" and "),
    fields: "files(id,name,mimeType,size,modifiedTime,iconLink)",
    orderBy: "modifiedTime desc",
    pageSize: "50",
  });
  const res = await driveFetch(token, `https://www.googleapis.com/drive/v3/files?${params}`);
  return ((await res.json()) as { files: DriveFileMeta[] }).files;
}
