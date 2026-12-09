import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getAppEnv } from "@/env";
import { safeNextPath } from "@/lib/redirect";
import { getUserDb } from "@/lib/supabase/server";

const EmailOtpTypeSchema = z.enum(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

/**
 * Destination of links sent by email (sign-up confirmation and password recovery)
 * and of the Google OAuth return.
 * Accepts the PKCE flow (`?code=`) and the `token_hash` flow (custom templates).
 * Redirects are built on SITE_URL: behind the reverse proxy, `request.nextUrl.origin`
 * is the container's own address (https://localhost:3000), not the public one.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = getAppEnv().SITE_URL;
  const next = safeNextPath(searchParams.get("next"), "/");
  // OAuth (Google) cancelled or refused: Supabase returns `?error=` instead of a code.
  if (searchParams.has("error")) return NextResponse.redirect(new URL("/login?erro=google", origin));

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
