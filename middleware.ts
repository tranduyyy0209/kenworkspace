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

  const target = new URL(request.url);
  target.hostname = "127.0.0.1";
  return NextResponse.redirect(target, 307);
}

export const config = {
  matcher: [
    // Skip watch-drive upload: middleware clones the body (10MB default); large videos must stream through.
    "/((?!_next/static|_next/image|favicon.ico|api/watch-drive/upload|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
