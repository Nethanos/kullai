import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSupabaseEnv } from "@/env";
import type { Db } from "@/lib/db/client";
import type { Database } from "@/lib/db/database.types";

/**
 * Cliente Supabase com a sessão do usuário (anon key + cookies).
 * Todo acesso a dados da interface passa por aqui: o isolamento entre clientes é feito por RLS.
 */
export async function getUserDb(): Promise<Db> {
  const cookieStore = await cookies();
  // O cliente lê o relógio (expiração do JWT): sinaliza IO para não entrar no prerender.
  await io();
  const env = getSupabaseEnv();
  return createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components não podem gravar cookies; o proxy renova a sessão a cada requisição.
        }
      },
    },
  });
}

export interface SessionUser {
  id: string;
  email: string;
}

/** Usuário autenticado (JWT verificado) ou redirect para o login. */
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
