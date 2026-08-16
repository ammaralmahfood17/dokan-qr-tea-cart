// Menu-image storage backed by Supabase Storage.
// Uses the service-role key server-side only; images are served from the
// bucket's public URL directly, so the client never talks to Supabase.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ENV } from "./_core/env";

let _client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) {
    throw new Error(
      "Storage config missing: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }
  if (!_client) {
    _client = createClient(ENV.supabaseUrl, ENV.supabaseServiceRoleKey, {
      auth: { persistSession: false },
    });
  }
  return _client;
}

function normalizeKey(relKey: string): string {
  return relKey.replace(/^\/+/, "");
}

function appendHashSuffix(relKey: string): string {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

/**
 * Uploads a file to the Supabase "menu-images" bucket (public, read-only for
 * anonymous requests) and returns its storage key plus a directly usable
 * public URL. The bucket must exist and be set to public in the Supabase
 * dashboard, or created once via `supabase.storage.createBucket`.
 */
export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  const client = getClient();
  const key = appendHashSuffix(normalizeKey(relKey));
  const bucket = ENV.supabaseStorageBucket;

  const body = typeof data === "string" ? Buffer.from(data, "utf-8") : data;

  const { error } = await client.storage.from(bucket).upload(key, body, {
    contentType,
    upsert: false,
  });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  const { data: publicUrlData } = client.storage.from(bucket).getPublicUrl(key);
  return { key, url: publicUrlData.publicUrl };
}

export async function storageGet(relKey: string): Promise<{ key: string; url: string }> {
  const client = getClient();
  const key = normalizeKey(relKey);
  const { data } = client.storage.from(ENV.supabaseStorageBucket).getPublicUrl(key);
  return { key, url: data.publicUrl };
}

/**
 * Only needed if the bucket is private. Returns a time-limited signed URL.
 * Not used while the menu-images bucket is public, but kept available in
 * case the bucket policy changes later.
 */
export async function storageGetSignedUrl(relKey: string, expiresInSeconds = 3600): Promise<string> {
  const client = getClient();
  const key = normalizeKey(relKey);
  const { data, error } = await client.storage
    .from(ENV.supabaseStorageBucket)
    .createSignedUrl(key, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(`Storage signed URL failed: ${error?.message ?? "unknown error"}`);
  }
  return data.signedUrl;
}
