import { createHmac, timingSafeEqual } from "crypto";
import type { WsAuthToken } from "./ws-types";

const WS_TOKEN_TTL_MS = 60_000; // 60 seconds

function getSecret(): string {
  const s = process.env["SESSION_SECRET"];
  if (!s) throw new Error("SESSION_SECRET not set");
  return s;
}

function b64url(data: string): string {
  return Buffer.from(data).toString("base64url");
}

export function issueWsToken(userId: string, role: string, sessionId?: string): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "WS" }));
  const payload = b64url(JSON.stringify({
    userId, role, sessionId,
    iat: Date.now(),
    exp: Date.now() + WS_TOKEN_TTL_MS,
  }));
  const sig = createHmac("sha256", getSecret())
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

export function verifyWsToken(token: string): WsAuthToken | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts as [string, string, string];
    const expected = createHmac("sha256", getSecret())
      .update(`${header}.${payload}`)
      .digest("base64url");
    const a = Buffer.from(sig, "base64url");
    const b = Buffer.from(expected, "base64url");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as WsAuthToken;
    if (claims.exp < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}
