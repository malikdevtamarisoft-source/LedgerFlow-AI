import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  if (!request.cookies.has("ledgerflow_session"))
    return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/overview",
    "/customers/:path*",
    "/invoices/:path*",
    "/payments/:path*",
    "/assistant",
    "/audit",
    "/settings",
  ],
};
