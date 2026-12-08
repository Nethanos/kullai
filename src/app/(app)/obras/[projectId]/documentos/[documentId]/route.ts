import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { documentLink } from "@/lib/db/documents";
import { requireUser } from "@/lib/supabase/server";

/**
 * Opens a project document: checks access (RLS on the table and the bucket) and redirects
 * to a 60 s temporary link. The link never stays on the page or in the group history.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/obras/[projectId]/documentos/[documentId]">) {
  const ids = z.object({ projectId: z.uuid(), documentId: z.uuid() }).safeParse(await ctx.params);
  if (!ids.success) return new NextResponse("Documento não encontrado.", { status: 404 });

  const { db } = await requireUser();
  const url = await documentLink(db, ids.data.projectId, ids.data.documentId);
  if (url === null) return new NextResponse("Documento não encontrado.", { status: 404 });

  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
