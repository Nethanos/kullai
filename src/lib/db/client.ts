import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServiceEnv } from "@/env";
import type { Database } from "./database.types";

export type Db = SupabaseClient<Database>;

let serviceClient: Db | null = null;

/**
 * Cliente com service role: ignora RLS. Uso exclusivo da ingestão (webhook/harness),
 * que não tem usuário logado. A interface usa `getUserDb()`.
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
