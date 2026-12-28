import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Dev: always use 127.0.0.1 so Ken auth (localStorage) matches `npm run dev`.
 * localhost:3000 and 127.0.0.1:3000 are separate origins — switching looks like logout.
 */
export function middleware(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.next();
  }

  const host = request.headers.get("host") ?? "";
  if (!host.startsWith("localhost")) {
    return NextResponse.next();
  }

  // A tunnel (VS Code dev tunnels) sends Host: localhost and keeps the public host here.
  // Redirecting those requests would loop forever.
  const forwardedHost = request.headers.get("x-forwarded-host") ?? "";
  if (forwardedHost && !forwardedHost.startsWith("localhost")) {
    return NextResponse.next();
  }

  const target = new URL(request.url);
  target.hostname = "127.0.0.1";
  return NextResponse.redirect(target, 307);
}

export const config = {
  matcher: [
    // Skip all API routes: on Netlify this middleware runs as an edge function that must read the
    // request body, and large POSTs (chess game-puzzles/extract, watch-drive upload) fail there
    // ("error reading a body from connection" / edge timeout → plain 500). The redirect is only for pages.
    // Only for localhost, so it never runs on the deployed site (one step less for every page there).
    {
      source: "/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
      has: [{ type: "host", value: "localhost" }],
    },
  ],
};
