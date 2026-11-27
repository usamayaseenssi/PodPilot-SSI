// Gives every browser an anonymous demo-session id. Escalations, approvals and dismissals are
// stored per session, so one evaluator's clicks never change what another evaluator sees.
import { NextResponse, type NextRequest } from "next/server";

export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  if (!req.cookies.get("pp_sid")) {
    res.cookies.set("pp_sid", crypto.randomUUID(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
