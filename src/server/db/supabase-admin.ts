import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(
    url &&
      key &&
      !/^https:\/\/your-project/i.test(url) &&
      !/^your_|^paste_your_/i.test(key)
  );
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = "";

/**
 * Returns a server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Never import this module into client components.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new DatabaseConfigError(
      "Supabase persistence is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local (or Vercel Environment Variables) and run the migration in supabase/migrations/."
    );
  }

  const url = process.env.SUPABASE_URL!.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  const cacheKey = `${url}|${serviceRoleKey.length}`;

  if (cachedClient && cachedKey === cacheKey) {
    return cachedClient;
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedKey = cacheKey;
  return cachedClient;
}
