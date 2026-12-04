import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedKey: string | null = null;

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const publishableKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim();

  if (!url || !publishableKey) {
    return null;
  }

  // Defense-in-depth: never allow a secret/service_role key in browser config.
  if (publishableKey.startsWith("sb_secret_") || publishableKey.includes("service_role")) {
    throw new Error("Invalid browser configuration: server secret key must never be used in frontend.");
  }

  return { url, publishableKey };
}

export function isCloudMode(): boolean {
  return getSupabaseConfig() !== null;
}

export function getSupabaseClient(): SupabaseClient {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase cloud mode is not configured.");
  }
  const cacheIdentity = `${cfg.url}::${cfg.publishableKey}`;
  if (!cachedClient || cachedKey !== cacheIdentity) {
    cachedClient = createClient(cfg.url, cfg.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    cachedKey = cacheIdentity;
  }
  return cachedClient;
}
