export type WsChannel =
  | `ticker@${string}`
  | `depth@${string}@${number}`
  | `trade@${string}`
  | "orders"
  | "portfolio"
  | `wallet@${string}`
  | "notification"
  | "market";

export type WsInboundType = "subscribe" | "unsubscribe" | "auth" | "ping" | "request_snapshot";
export type WsOutboundType =
  | "subscribed" | "unsubscribed" | "snapshot" | "delta"
  | "ticker" | "trade" | "order" | "wallet" | "portfolio"
  | "notification" | "heartbeat" | "pong" | "error" | "auth_ok" | "recovery";

export interface WsInbound {
  type: WsInboundType;
  id?: string;
  channels?: string[];
  token?: string;
  symbol?: string;
  depth?: number;
  lastSeq?: number;
}

export interface WsOutbound {
  type: WsOutboundType;
  id?: string;
  seq?: number;
  ts: number;
  data?: unknown;
  error?: string;
  code?: string;
  channels?: string[];
}

export interface WsAuthToken {
  userId: string;
  role: string;
  sessionId?: string;
  iat: number;
  exp: number;
}
