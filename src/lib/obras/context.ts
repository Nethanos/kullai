import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getObraDoUsuario, listMinhasObras, type ObraComPapel } from "@/lib/db/obras";
import type { Db } from "@/lib/db/client";
import { requireUser, type SessionUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ObraContext {
  db: Db;
  user: SessionUser;
  obra: ObraComPapel;
}

/** Sessão do usuário, deduplicada por requisição. */
export const getSession = cache(requireUser);

/**
 * Obra acessível ao usuário logado (deduplicada por requisição, compartilhada
 * entre layout e página). Obra inexistente ou de outro cliente → 404.
 */
export const getObraContext = cache(async (obraId: string): Promise<ObraContext> => {
  if (!UUID.test(obraId)) notFound();
  const { db, user } = await getSession();
  const obra = await getObraDoUsuario(db, obraId, user.id);
  if (obra === null) notFound();
  return { db, user, obra };
});

export const getMinhasObras = cache(async (): Promise<ObraComPapel[]> => {
  const { db, user } = await getSession();
  return listMinhasObras(db, user.id);
});
