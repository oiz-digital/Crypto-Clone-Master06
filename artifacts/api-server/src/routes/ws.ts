import { Router, Response } from "express";
import { requireAuth, AuthRequest } from "../middlewares/auth.middleware";
import { issueWsToken } from "../ws/ws-auth";
import { wsGateway } from "../ws/ws-gateway";
import { matchingEngine } from "../engine/matching-engine";
import { orderBookRegistry } from "../engine/order-book";
import { marketEngine } from "../engine/market-engine";

const router = Router();

// POST /api/v1/ws/token — issue a short-lived WS auth token (60s TTL)
router.post("/token", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const token = issueWsToken(req.userId!, req.userRole ?? "user", req.sessionId);
  res.json({
    token,
    ttl: 60,
    wsUrl: "/ws",
    message: "Connect to /ws?token=TOKEN or send {type:'auth',token:TOKEN} after connecting",
  });
});

// GET /api/v1/ws/status — gateway stats (public)
router.get("/status", (_req, res: Response): void => {
  const wsStats = wsGateway.getStats();
  const engineStats = matchingEngine.getStats();
  const books = orderBookRegistry.allStats();
  const totalOpenOrders = Object.values(books).reduce((s, b) => s + b.openOrders, 0);

  res.json({
    status: "operational",
    wsConnections: wsStats.wsConnections,
    sessions: wsStats.sessions,
    activeMarkets: Object.keys(books).length,
    openOrdersInBook: totalOpenOrders,
    engine: engineStats,
    tickers: marketEngine.getAllTickers().map(t => ({
      symbol: t.symbol,
      lastPrice: t.lastPrice,
      priceChangePercent: t.priceChangePercent,
      volume: t.volume,
    })),
    timestamp: Date.now(),
  });
});

export default router;
