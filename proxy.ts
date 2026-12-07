import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";
import { isFullySignedIn } from "@/lib/session";

/**
 * Refreshes the Supabase session cookie on every request and keeps anyone
 * without a fully verified session (password + TOTP, or a passkey) out of the app.
 * This is the optimistic check; pages, actions and RLS verify again.
 */
export async function proxy(request: NextRequest) {
  // Passkeys only work on the address they were created on, so send every other
  // *.vercel.app address of the production app to the main one.
  const canonical = process.env.CANONICAL_HOST;
  const host = request.headers.get("host") ?? "";
  if (canonical && process.env.VERCEL_ENV === "production" && host !== canonical && host.endsWith(".vercel.app")) {
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${canonical}`);
    return NextResponse.redirect(url, 308);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // Don't put code between client creation and getClaims(): it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const signedIn = isFullySignedIn(claims);

  const { pathname, search, searchParams } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");

  const redirectTo = (target: string, next?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = target;
    url.search = "";
    if (next && next !== "/") url.searchParams.set("next", next);
    const redirect = NextResponse.redirect(url);
    // Keep any refreshed auth cookies on the redirect.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  };

  if (pathname === "/login") {
    return signedIn ? redirectTo(safeNext(searchParams.get("next"))) : response;
  }
  if (pathname === "/mfa") {
    if (!claims) return redirectTo("/login", searchParams.get("next") ?? undefined);
    return signedIn ? redirectTo(safeNext(searchParams.get("next"))) : response;
  }

  if (!claims || !signedIn) {
    if (isApi) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    return redirectTo(claims ? "/mfa" : "/login", pathname + search);
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and endpoints that authenticate themselves
    // (ingest/health: shared secret; mcp + OAuth discovery: OAuth bearer tokens).
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$|api/ingest|api/health|api/mcp|\\.well-known).*)",
  ],
};
