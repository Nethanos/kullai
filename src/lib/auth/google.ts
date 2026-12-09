import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { GoogleEnv } from "@/env";

/**
 * Google OAuth handled by the app itself (authorization code flow on the server).
 * Google redirects back to `/auth/google` on the app domain, which exchanges the code
 * for an ID token and hands it to Supabase (`signInWithIdToken`). Result: the consent
 * screen says "continue to app.kullai.com.br" instead of the Supabase project domain.
 */

export const GOOGLE_OAUTH_COOKIE = "google_oauth";
export const GOOGLE_CALLBACK_PATH = "/auth/google";

/** What survives the round trip to Google, in an httpOnly cookie. */
export const GoogleOAuthStateSchema = z.object({
  state: z.string().min(16),
  nonce: z.string().min(16),
  next: z.string(),
});
export type GoogleOAuthState = z.infer<typeof GoogleOAuthStateSchema>;

const TokenResponseSchema = z.object({ id_token: z.string().min(1) });

function randomToken(): string {
  return randomBytes(24).toString("base64url");
}

export function newGoogleOAuthState(next: string): GoogleOAuthState {
  return { state: randomToken(), nonce: randomToken(), next };
}

/** Google receives the SHA-256 of the nonce; Supabase gets the raw value and compares the hashes. */
function hashNonce(nonce: string): string {
  return createHash("sha256").update(nonce).digest("hex");
}

export function googleAuthorizeUrl(env: GoogleEnv, siteUrl: string, oauth: GoogleOAuthState): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${siteUrl}${GOOGLE_CALLBACK_PATH}`,
    response_type: "code",
    scope: "openid email profile",
    state: oauth.state,
    nonce: hashNonce(oauth.nonce),
    prompt: "select_account",
  }).toString();
  return url.toString();
}

/** Exchanges the authorization code for the ID token (throws on any failure). */
export async function exchangeGoogleCode(env: GoogleEnv, siteUrl: string, code: string): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${siteUrl}${GOOGLE_CALLBACK_PATH}`,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Google token exchange failed: HTTP ${response.status}`);
  return TokenResponseSchema.parse(await response.json()).id_token;
}
