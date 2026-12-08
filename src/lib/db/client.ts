import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServiceEnv } from "@/env";
import type { Database } from "./database.types";

export type Db = SupabaseClient<Database>;

let serviceClient: Db | null = null;

/**
 * Service role client: bypasses RLS. Used exclusively by ingestion (webhook/harness),
 * which has no logged-in user. The UI uses `getUserDb()`.
 */
export function getServiceDb(): Db {
  if (serviceClient === null) {
    const env = getSupabaseServiceEnv();
    serviceClient = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return serviceClient;
}
