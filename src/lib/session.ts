// Demo-session id (set by src/middleware.ts). Server components read it from cookies(); API
// routes read it from the request.
import { cookies } from "next/headers";

const SAFE = /^[a-f0-9-]{8,64}$/i;

export async function sessionId(): Promise<string> {
  const v = (await cookies()).get("pp_sid")?.value ?? "";
  return SAFE.test(v) ? v : "anonymous";
}

export function sessionIdFrom(req: Request): string {
  const m = /(?:^|;\s*)pp_sid=([^;]+)/.exec(req.headers.get("cookie") ?? "");
  let v = "";
  try {
    v = m ? decodeURIComponent(m[1]) : "";
  } catch {
    // malformed escape in the cookie: treat as no session rather than failing the request
  }
  return SAFE.test(v) ? v : "anonymous";
}
