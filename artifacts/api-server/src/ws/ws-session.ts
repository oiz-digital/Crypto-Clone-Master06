import { WebSocket } from "ws";
import type { WsAuthToken, WsOutbound } from "./ws-types";

export interface ParsedChannel {
  type: "ticker" | "depth" | "trade" | "orders" | "portfolio" | "wallet" | "notification" | "market";
  symbol?: string;
  levels?: number;
  coin?: string;
  raw: string;
}

export function parseChannel(ch: string): ParsedChannel | null {
  if (ch === "orders") return { type: "orders", raw: ch };
  if (ch === "portfolio") return { type: "portfolio", raw: ch };
  if (ch === "notification") return { type: "notification", raw: ch };
  if (ch === "market") return { type: "market", raw: ch };

  const parts = ch.split("@");
  if (parts.length < 2) return null;

  const [channelType, symbol, extra] = parts as [string, string, string | undefined];

  if (channelType === "ticker") return { type: "ticker", symbol: symbol.toUpperCase(), raw: ch };
  if (channelType === "trade") return { type: "trade", symbol: symbol.toUpperCase(), raw: ch };
  if (channelType === "depth") {
    const levels = extra ? parseInt(extra) || 20 : 20;
    return { type: "depth", symbol: symbol.toUpperCase(), levels, raw: ch };
  }
  if (channelType === "wallet") return { type: "wallet", coin: symbol.toUpperCase(), raw: ch };

  return null;
}

export class WsClientSession {
  readonly id: string;
  readonly ws: WebSocket;
  userId?: string;
  userRole?: string;
  sessionId?: string;
  isAuthenticated = false;
  subscriptions: Set<string> = new Set();
  lastSeq: number;
  lastPingAt: number = Date.now();
  lastPongAt: number = Date.now();
  connectedAt: Date = new Date();
  private seqCounter = 0;

  constructor(ws: WebSocket, id: string) {
    this.ws = ws;
    this.id = id;
    this.lastSeq = 0;
  }

  auth(token: WsAuthToken): void {
    this.userId = token.userId;
    this.userRole = token.role;
    this.sessionId = token.sessionId;
    this.isAuthenticated = true;
  }

  send(msg: Omit<WsOutbound, "seq" | "ts">): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const out: WsOutbound = { ...msg, seq: ++this.seqCounter, ts: Date.now() };
    try {
      this.ws.send(JSON.stringify(out));
    } catch {
      // Client disconnected
    }
  }

  sendError(code: string, message: string, id?: string): void {
    this.send({ type: "error", code, error: message, id });
  }

  subscribe(channels: string[]): string[] {
    const added: string[] = [];
    for (const ch of channels) {
      const parsed = parseChannel(ch);
      if (!parsed) continue;
      // Private channels require auth
      if (["orders", "portfolio", "wallet", "notification"].includes(parsed.type) && !this.isAuthenticated) {
        this.sendError("AUTH_REQUIRED", `Channel ${ch} requires authentication`);
        continue;
      }
      if (!this.subscriptions.has(ch)) {
        this.subscriptions.add(ch);
        added.push(ch);
      }
    }
    return added;
  }

  unsubscribe(channels: string[]): string[] {
    const removed: string[] = [];
    for (const ch of channels) {
      if (this.subscriptions.delete(ch)) removed.push(ch);
    }
    return removed;
  }

  isSubscribedTo(type: string, symbol?: string): boolean {
    for (const ch of this.subscriptions) {
      const parsed = parseChannel(ch);
      if (!parsed) continue;
      if (parsed.type === type && (!symbol || parsed.symbol === symbol)) return true;
    }
    return false;
  }

  getDepthLevels(symbol: string): number {
    for (const ch of this.subscriptions) {
      const parsed = parseChannel(ch);
      if (parsed?.type === "depth" && parsed.symbol === symbol) return parsed.levels ?? 20;
    }
    return 20;
  }

  isAlive(): boolean {
    return Date.now() - this.lastPongAt < 60_000;
  }
}
