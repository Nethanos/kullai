import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSupabaseEnv } from "@/env";
import type { Db } from "@/lib/db/client";
import type { Database } from "@/lib/db/database.types";

/**
 * Supabase client with the user's session (anon key + cookies).
 * All UI data access goes through here: isolation between customers is enforced by RLS.
 */
export async function getUserDb(): Promise<Db> {
  const cookieStore = await cookies();
  // The client reads the clock (JWT expiration): signal IO so it is not prerendered.
  await io();
  const env = getSupabaseEnv();
  return createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot write cookies; the proxy refreshes the session on every request.
        }
      },
    },
  });
}

export interface SessionUser {
  id: string;
  email: string;
}

/** Authenticated user (verified JWT) or redirect to login. */
export async function requireUser(): Promise<{ db: Db; user: SessionUser }> {
  const db = await getUserDb();
  const { data, error } = await db.auth.getClaims();
  const sub = data?.claims.sub;
  if (error || typeof sub !== "string") {
    redirect("/login");
  }
  const email = data?.claims.email;
  return { db, user: { id: sub, email: typeof email === "string" ? email : "" } };
}
