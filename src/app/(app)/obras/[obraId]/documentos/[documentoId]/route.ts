import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { linkDoDocumento } from "@/lib/db/documentos";
import { requireUser } from "@/lib/supabase/server";

/**
 * Abre um documento da obra: confere o acesso (RLS na tabela e no bucket) e redireciona
 * para um link temporário de 60 s. O link nunca fica na página nem no histórico do grupo.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/obras/[obraId]/documentos/[documentoId]">) {
  const ids = z.object({ obraId: z.uuid(), documentoId: z.uuid() }).safeParse(await ctx.params);
  if (!ids.success) return new NextResponse("Documento não encontrado.", { status: 404 });

  const { db } = await requireUser();
  const url = await linkDoDocumento(db, ids.data.obraId, ids.data.documentoId);
  if (url === null) return new NextResponse("Documento não encontrado.", { status: 404 });

  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
