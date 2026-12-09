import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getAppEnv, getGoogleEnv } from "@/env";
import { exchangeGoogleCode, GOOGLE_OAUTH_COOKIE, GoogleOAuthStateSchema } from "@/lib/auth/google";
import { safeNextPath } from "@/lib/redirect";
import { getUserDb } from "@/lib/supabase/server";

function parseSaved(raw: string | undefined) {
  if (!raw) return null;
  try {
    const parsed = GoogleOAuthStateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Google returns here (`redirect_uri`) after the user picks an account. Checks `state`
 * against the cookie set by `googleSignInAction`, exchanges the code for an ID token
 * and creates the Supabase session with it. Redirects are built on SITE_URL (see /auth/confirm).
 */
export async function GET(request: NextRequest) {
  // Read the request (cookies) before the env: that makes the route dynamic, so the build
  // does not try to prerender it (SITE_URL only exists at runtime).
  const cookieStore = await cookies();
  const saved = parseSaved(cookieStore.get(GOOGLE_OAUTH_COOKIE)?.value);
  cookieStore.delete(GOOGLE_OAUTH_COOKIE);

  const origin = getAppEnv().SITE_URL;
  const failure = NextResponse.redirect(new URL("/login?erro=google", origin));

  const google = getGoogleEnv();
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  if (!google || !saved || !code || searchParams.get("state") !== saved.state) return failure;

  let idToken: string;
  try {
    idToken = await exchangeGoogleCode(google, origin, code);
  } catch (error) {
    console.error("[auth/google]", error instanceof Error ? error.message : error);
    return failure;
  }

  const db = await getUserDb();
  const { error } = await db.auth.signInWithIdToken({ provider: "google", token: idToken, nonce: saved.nonce });
  if (error) {
    console.error("[auth/google] signInWithIdToken:", error.code ?? error.message);
    return failure;
  }

  return NextResponse.redirect(new URL(safeNextPath(saved.next, "/"), origin));
}
