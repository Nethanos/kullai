import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { safeNextPath } from "@/lib/redirect";
import { getUserDb } from "@/lib/supabase/server";

const EmailOtpTypeSchema = z.enum(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

/**
 * Destino dos links enviados por email (confirmação de cadastro e recuperação de senha).
 * Aceita o fluxo PKCE (`?code=`) e o fluxo por `token_hash` (templates customizados).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"), "/");
  const db = await getUserDb();

  const code = searchParams.get("code");
  if (code) {
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }

  const tokenHash = searchParams.get("token_hash");
  const type = EmailOtpTypeSchema.safeParse(searchParams.get("type"));
  if (tokenHash && type.success) {
    const { error } = await db.auth.verifyOtp({ type: type.data, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }

  return NextResponse.redirect(new URL("/login?erro=link", origin));
}
