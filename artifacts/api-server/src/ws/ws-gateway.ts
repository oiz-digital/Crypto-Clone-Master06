import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage, Server } from "http";
import { randomUUID } from "crypto";
import { verifyWsToken } from "./ws-auth";
import { WsClientSession, parseChannel } from "./ws-session";
import type { WsInbound } from "./ws-types";
import { eventBus } from "../engine/event-bus";
import { orderBookRegistry } from "../engine/order-book";
import { marketEngine } from "../engine/market-engine";
import { logger } from "../lib/logger";

class WsGateway {
  private wss: WebSocketServer | null = null;
  private sessions: Map<string, WsClientSession> = new Map();
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private connectionCount = 0;

  attach(server: Server): void {
    this.wss = new WebSocketServer({ server, path: "/ws" });

    this.wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws, req);
    });

    this.wss.on("error", (err) => {
      logger.error({ err }, "WebSocket server error");
    });

    this.startHeartbeat();
    this.wireEventBus();

    logger.info("WebSocket gateway attached at /ws");
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const sessionId = randomUUID();
    const session = new WsClientSession(ws, sessionId);

    // Try authenticating via query param token
    const url = new URL(req.url ?? "/", "http://localhost");
    const token = url.searchParams.get("token");
    if (token) {
      const claims = verifyWsToken(token);
      if (claims) session.auth(claims);
    }

    this.sessions.set(sessionId, session);
    this.connectionCount++;

    logger.info(
      { sessionId, userId: session.userId, ip: req.socket.remoteAddress },
      "WebSocket connected",
    );

    // Send welcome
    session.send({
      type: "heartbeat",
      data: { message: "Connected to Zebvix Exchange WebSocket", sessionId, authenticated: session.isAuthenticated },
    });

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as WsInbound;
        this.handleMessage(session, msg);
      } catch {
        session.sendError("PARSE_ERROR", "Invalid JSON message");
      }
    });

    ws.on("pong", () => {
      session.lastPongAt = Date.now();
    });

    ws.on("close", () => {
      this.sessions.delete(sessionId);
      this.connectionCount--;
      logger.info({ sessionId, userId: session.userId }, "WebSocket disconnected");
    });

    ws.on("error", (err) => {
      logger.error({ err, sessionId }, "WebSocket client error");
      this.sessions.delete(sessionId);
      this.connectionCount--;
    });
  }

  private handleMessage(session: WsClientSession, msg: WsInbound): void {
    switch (msg.type) {
      case "ping":
        session.lastPongAt = Date.now();
        session.send({ type: "pong", id: msg.id });
        break;

      case "auth": {
        if (!msg.token) { session.sendError("INVALID_TOKEN", "token required", msg.id); return; }
        const claims = verifyWsToken(msg.token);
        if (!claims) { session.sendError("INVALID_TOKEN", "Invalid or expired token", msg.id); return; }
        session.auth(claims);
        session.send({ type: "auth_ok", id: msg.id, data: { userId: claims.userId } });
        break;
      }

      case "subscribe": {
        if (!msg.channels?.length) { session.sendError("INVALID_PARAMS", "channels required", msg.id); return; }
        const added = session.subscribe(msg.channels);
        session.send({ type: "subscribed", id: msg.id, channels: added });
        // Send snapshots for newly subscribed channels
        for (const ch of added) {
          this.sendSnapshot(session, ch);
        }
        break;
      }

      case "unsubscribe": {
        if (!msg.channels?.length) { session.sendError("INVALID_PARAMS", "channels required", msg.id); return; }
        const removed = session.unsubscribe(msg.channels);
        session.send({ type: "unsubscribed", id: msg.id, channels: removed });
        break;
      }

      case "request_snapshot": {
        if (!msg.symbol) { session.sendError("INVALID_PARAMS", "symbol required", msg.id); return; }
        const book = orderBookRegistry.get(msg.symbol);
        if (!book) { session.sendError("NOT_FOUND", `No order book for ${msg.symbol}`, msg.id); return; }
        const snapshot = book.getSnapshot(100, 100);
        session.send({ type: "snapshot", id: msg.id, data: snapshot });
        break;
      }

      default:
        session.sendError("UNKNOWN_TYPE", `Unknown message type: ${(msg as any).type}`, msg.id);
    }
  }

  private sendSnapshot(session: WsClientSession, channel: string): void {
    const parsed = parseChannel(channel);
    if (!parsed) return;

    switch (parsed.type) {
      case "ticker": {
        if (!parsed.symbol) return;
        const ticker = marketEngine.getTicker(parsed.symbol);
        if (ticker) session.send({ type: "ticker", data: ticker });
        break;
      }
      case "depth": {
        if (!parsed.symbol) return;
        const book = orderBookRegistry.get(parsed.symbol);
        if (!book) return;
        const snapshot = book.getSnapshot(parsed.levels ?? 20, parsed.levels ?? 20);
        session.send({ type: "snapshot", data: snapshot });
        break;
      }
      case "market": {
        const tickers = marketEngine.getAllTickers();
        session.send({ type: "snapshot", data: { tickers } });
        break;
      }
    }
  }

  private wireEventBus(): void {
    // Trade executed → broadcast trade + ticker + depth delta
    eventBus.on("trade:executed", (trade) => {
      const tradeMsg = {
        id: trade.tradeId,
        symbol: trade.symbol,
        price: trade.price,
        quantity: trade.quantity,
        takerSide: trade.takerSide,
        makerSide: trade.makerSide,
        executionId: trade.executionId,
        executedAt: trade.executedAt,
        seq: trade.sequenceId,
      };

      for (const session of this.sessions.values()) {
        if (session.isSubscribedTo("trade", trade.symbol)) {
          session.send({ type: "trade", data: tradeMsg });
        }
        // Private order updates for maker and taker
        if (session.isAuthenticated && session.subscriptions.has("orders")) {
          if (session.userId === trade.makerUserId || session.userId === trade.takerUserId) {
            session.send({ type: "order", data: tradeMsg });
          }
        }
      }
    });

    // Ticker updated → broadcast
    eventBus.on("ticker:updated", (ticker) => {
      for (const session of this.sessions.values()) {
        if (session.isSubscribedTo("ticker", ticker.symbol)) {
          session.send({ type: "ticker", data: ticker });
        }
        if (session.isSubscribedTo("market")) {
          session.send({ type: "ticker", data: ticker });
        }
      }
    });

    // Order book delta → broadcast depth updates
    eventBus.on("orderbook:delta", (delta) => {
      for (const session of this.sessions.values()) {
        if (session.isSubscribedTo("depth", delta.symbol)) {
          const levels = session.getDepthLevels(delta.symbol);
          const book = orderBookRegistry.get(delta.symbol);
          if (book) {
            session.send({
              type: "delta",
              data: { ...delta, ...book.getDepth(levels) },
            });
          }
        }
      }
    });

    // Order cancelled/updated → notify owner
    eventBus.on("order:cancelled", (evt) => {
      for (const session of this.sessions.values()) {
        if (session.isAuthenticated && session.userId === evt.userId && session.subscriptions.has("orders")) {
          session.send({ type: "order", data: { ...evt, status: "cancelled" } });
        }
      }
    });

    // Wallet updated → notify owner
    eventBus.on("wallet:updated", (evt) => {
      for (const session of this.sessions.values()) {
        if (session.isAuthenticated && session.userId === evt.userId) {
          if (session.subscriptions.has("portfolio") || session.isSubscribedTo("wallet", evt.coin)) {
            session.send({ type: "wallet", data: evt });
          }
        }
      }
    });

    // Market halted
    eventBus.on("market:halted", (evt) => {
      this.broadcast({ type: "error", error: `Market ${evt.symbol} halted: ${evt.reason}`, code: "MARKET_HALTED" });
    });

    eventBus.on("market:resumed", (evt) => {
      this.broadcast({ type: "error", error: `Market ${evt.symbol} resumed`, code: "MARKET_RESUMED" });
    });
  }

  private startHeartbeat(intervalMs = 30_000): void {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      for (const [id, session] of this.sessions) {
        if (!session.isAlive()) {
          session.ws.terminate();
          this.sessions.delete(id);
          this.connectionCount--;
          continue;
        }
        if (session.ws.readyState === WebSocket.OPEN) {
          session.ws.ping();
          session.lastPingAt = now;
          session.send({ type: "heartbeat", data: { ts: now } });
        }
      }
    }, intervalMs);
  }

  broadcast(msg: Omit<import("./ws-types").WsOutbound, "seq" | "ts">): void {
    for (const session of this.sessions.values()) {
      session.send(msg);
    }
  }

  broadcastToUser(userId: string, msg: Omit<import("./ws-types").WsOutbound, "seq" | "ts">): void {
    for (const session of this.sessions.values()) {
      if (session.userId === userId) session.send(msg);
    }
  }

  getStats() {
    return {
      wsConnections: this.connectionCount,
      sessions: this.sessions.size,
    };
  }

  stop(): void {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.wss?.close();
  }
}

export const wsGateway = new WsGateway();
