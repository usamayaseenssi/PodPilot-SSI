// Gives every browser an anonymous demo-session id. Escalations, approvals and dismissals are
// stored per session, so one evaluator's clicks never change what another evaluator sees.
import { NextResponse, type NextRequest } from "next/server";

export function middleware(req: NextRequest) {
  if (req.cookies.get("pp_sid")) return NextResponse.next();
  // First visit: forward the new id on this request too, so the first page render and the first API
  // call already use the visitor's own session instead of a shared "anonymous" one.
  const sid = crypto.randomUUID();
  const headers = new Headers(req.headers);
  const cookie = req.headers.get("cookie");
  headers.set("cookie", cookie ? `${cookie}; pp_sid=${sid}` : `pp_sid=${sid}`);
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set("pp_sid", sid, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
