import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/env";

const PUBLIC_PATHS = ["/login", "/cadastro", "/recuperar-senha", "/auth/"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CURRENT_PROJECT_COOKIE = "current_project";

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => (path.endsWith("/") ? pathname.startsWith(path) : pathname === path));
}

/**
 * Refreshes the Supabase Auth session on every request, requires login outside public
 * routes and remembers the last opened project (cookie `current_project`) to redirect `/`.
 * Webhook, harness and assets are left out of the matcher.
 */
export async function proxy(request: NextRequest) {
  const env = getSupabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims validates the JWT (and refreshes the session when expired).
  const { data } = await supabase.auth.getClaims();
  const authenticated = typeof data?.claims.sub === "string";
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  // Signed out, `/` is the landing page; signed in, it redirects to the last project (below).
  if (!authenticated && pathname === "/") {
    return response;
  }

  if (!authenticated && !isPublic(pathname)) {
    const next = encodeURIComponent(`${pathname}${search}`);
    return redirectTo(`/login?next=${next}`);
  }

  if (authenticated && (pathname === "/login" || pathname === "/cadastro")) {
    return redirectTo("/");
  }

  if (pathname === "/") {
    const lastProject = request.cookies.get(CURRENT_PROJECT_COOKIE)?.value;
    return redirectTo(lastProject && UUID.test(lastProject) ? `/obras/${lastProject}` : "/obras");
  }

  const projectMatch = /^\/obras\/([^/]+)/.exec(pathname);
  if (projectMatch?.[1] && UUID.test(projectMatch[1])) {
    response.cookies.set(CURRENT_PROJECT_COOKIE, projectMatch[1], {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api/webhook|api/harness|_next/static|_next/image|favicon\\.ico|icon|apple-icon|manifest\\.json).*)",
  ],
};
