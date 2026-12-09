import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAppEnv } from "@/env";
import { CURRENT_PROJECT_COOKIE } from "@/proxy";

/**
 * Forgets the remembered last project (cookie set by the proxy) and goes to the project list.
 * Reached when that project no longer exists or the user lost access to it.
 */
export async function GET() {
  const cookieStore = await cookies();
  cookieStore.delete(CURRENT_PROJECT_COOKIE);
  return NextResponse.redirect(new URL("/obras", getAppEnv().SITE_URL));
}
