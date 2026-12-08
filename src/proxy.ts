import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/env";

const PUBLIC_PATHS = ["/login", "/cadastro", "/recuperar-senha", "/auth/"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const OBRA_ATUAL_COOKIE = "obra_atual";

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => (path.endsWith("/") ? pathname.startsWith(path) : pathname === path));
}

/**
 * Renova a sessão do Supabase Auth a cada requisição, exige login fora das rotas
 * públicas e lembra a última obra aberta (cookie `obra_atual`) para redirecionar `/`.
 * Webhook, harness e assets ficam fora do matcher.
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

  // getClaims valida o JWT (e renova a sessão quando expirada).
  const { data } = await supabase.auth.getClaims();
  const authenticated = typeof data?.claims.sub === "string";
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  if (!authenticated && !isPublic(pathname)) {
    const next = encodeURIComponent(`${pathname}${search}`);
    return redirectTo(pathname === "/" ? "/login" : `/login?next=${next}`);
  }

  if (authenticated && (pathname === "/login" || pathname === "/cadastro")) {
    return redirectTo("/");
  }

  if (pathname === "/") {
    const ultimaObra = request.cookies.get(OBRA_ATUAL_COOKIE)?.value;
    return redirectTo(ultimaObra && UUID.test(ultimaObra) ? `/obras/${ultimaObra}` : "/obras");
  }

  const obraMatch = /^\/obras\/([^/]+)/.exec(pathname);
  if (obraMatch?.[1] && UUID.test(obraMatch[1])) {
    response.cookies.set(OBRA_ATUAL_COOKIE, obraMatch[1], {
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
