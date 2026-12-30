import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "endocrino_session";

const PUBLIC_EXACT_PATHS = new Set([
  "/login",
  "/api/auth/login",
  "/api/health",
  "/manifest.webmanifest",
  "/favicon.ico",
]);

function isProtectedPagePath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/clinicas" ||
    pathname.startsWith("/clinicas/") ||
    pathname === "/pacientes" ||
    pathname.startsWith("/pacientes/") ||
    pathname === "/agenda" ||
    pathname.startsWith("/agenda/") ||
    pathname === "/financeiro" ||
    pathname.startsWith("/financeiro/") ||
    pathname === "/modelos" ||
    pathname.startsWith("/modelos/") ||
    pathname === "/config" ||
    pathname.startsWith("/config/")
  );
}

export function middleware(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/_next/") || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value?.trim();
  const hasSessionCookie = Boolean(sessionToken);

  if (pathname === "/login") {
    if (hasSessionCookie) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      homeUrl.search = "";
      return NextResponse.redirect(homeUrl);
    }
    return NextResponse.next();
  }

  if (PUBLIC_EXACT_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  if (isProtectedPagePath(pathname) && !hasSessionCookie) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
