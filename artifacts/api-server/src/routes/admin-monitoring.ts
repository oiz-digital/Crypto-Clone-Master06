/**
 * Admin: Real-time Monitoring
 * Online users, orders/sec, trades/sec, WS connections, CPU, RAM, DB health, exchange health.
 */
import { Router, Response } from "express";
import { db } from "@workspace/db";
import { sessionsTable, usersTable } from "@workspace/db/schema";
import { eq, sql, gte } from "drizzle-orm";
import { AuthRequest, requireAdmin } from "../middlewares/auth.middleware";
import { matchingEngine } from "../engine/matching-engine";
import { orderBookRegistry } from "../engine/order-book";
import { marketRegistry } from "../engine/market-registry";
import { marketEngine } from "../engine/market-engine";
import { wsGateway } from "../ws/ws-gateway";
import { settingsCache } from "../lib/settings-cache";

const router = Router();
router.use(requireAdmin as any);

// ─── In-process request counter (incremented in app.ts) ──────────────────────
let _reqCount = 0;
let _reqWindow: number[] = []; // timestamps of last requests
export function trackRequest(): void {
  const now = Date.now();
  _reqWindow.push(now);
  _reqCount++;
}
function reqPerSecond(): number {
  const cutoff = Date.now() - 60_000;
  _reqWindow = _reqWindow.filter(t => t > cutoff);
  return Math.round(_reqWindow.length / 60);
}

// ─── CPU usage (node built-in) ────────────────────────────────────────────────
let _prevCpuUsage = process.cpuUsage();
let _prevCpuTime = Date.now();
function getCpuPercent(): number {
  const now = Date.now();
  const usage = process.cpuUsage(_prevCpuUsage);
  const elapsed = (now - _prevCpuTime) * 1000; // µs
  const userPercent = (usage.user / elapsed) * 100;
  _prevCpuUsage = process.cpuUsage();
  _prevCpuTime = now;
  return Math.min(100, Math.round(userPercent * 10) / 10);
}

// ─── DB health ping ───────────────────────────────────────────────────────────
async function dbPing(): Promise<{ healthy: boolean; latencyMs: number }> {
  const t0 = Date.now();
  try {
    await db.execute(sql`SELECT 1`);
    return { healthy: true, latencyMs: Date.now() - t0 };
  } catch {
    return { healthy: false, latencyMs: -1 };
  }
}

// GET /api/v1/admin/monitoring — full snapshot
router.get("/", async (_req: AuthRequest, res: Response): Promise<void> => {
  const [dbStatus, settings] = await Promise.all([dbPing(), settingsCache.get()]);
  const mem = process.memoryUsage();
  const engineStats = matchingEngine.getStats();
  const wsStats = wsGateway.getStats();
  const books = orderBookRegistry.allStats();
  const markets = marketRegistry.all();
  const tickers = marketEngine.getAllTickers();

  // Online users: sessions active in last 5 minutes
  const fiveMinAgo = new Date(Date.now() - 5 * 60_000);
  const [{ onlineUsers }] = await db.select({ onlineUsers: sql<number>`count(distinct user_id)::int` })
    .from(sessionsTable).where(gte(sessionsTable.lastActivityAt, fiveMinAgo));

  // Total active sessions
  const [{ activeSessions }] = await db.select({ activeSessions: sql<number>`count(*)::int` })
    .from(sessionsTable).where(eq(sessionsTable.isActive, true));

  const [{ totalUsers }] = await db.select({ totalUsers: sql<number>`count(*)::int` }).from(usersTable);

  const openOrdersTotal = Object.values(books).reduce((s, b) => s + (b as any).openOrders, 0);

  // Compute exchange health score (0-100)
  let health = 100;
  if (!dbStatus.healthy) health -= 40;
  if (!settings.tradingEnabled) health -= 20;
  if (settings.maintenanceMode) health -= 20;
  if (engineStats.ordersPerSecond === 0 && markets.length > 0) health -= 5;

  const healthStatus = health >= 80 ? "healthy" : health >= 50 ? "degraded" : "critical";

  res.json({
    timestamp: Date.now(),
    exchange: {
      health,
      status: healthStatus,
      maintenanceMode: settings.maintenanceMode,
      tradingEnabled: settings.tradingEnabled,
      depositEnabled: settings.depositEnabled,
      withdrawalEnabled: settings.withdrawalEnabled,
    },
    users: {
      onlineUsers,
      activeSessions,
      totalUsers,
    },
    engine: {
      ordersPerSecond: engineStats.ordersPerSecond,
      tradesPerSecond: engineStats.tradesPerSecond,
      avgMatchingLatencyUs: engineStats.avgMatchingLatencyUs,
      totalOrdersProcessed: engineStats.totalOrdersProcessed,
      totalTradesExecuted: engineStats.totalTradesExecuted,
      openOrdersInBook: openOrdersTotal,
      activeMarkets: markets.filter(m => m.isActive).length,
      totalMarkets: markets.length,
    },
    websocket: {
      connections: wsStats.wsConnections,
      sessions: wsStats.sessions,
      status: "operational",
    },
    api: {
      requestsPerSecond: reqPerSecond(),
      totalRequests: _reqCount,
    },
    system: {
      cpu: getCpuPercent(),
      memoryUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      memoryTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      rssMemoryMb: Math.round(mem.rss / 1024 / 1024),
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
    },
    database: {
      healthy: dbStatus.healthy,
      latencyMs: dbStatus.latencyMs,
      provider: "postgresql",
    },
    markets: tickers.slice(0, 10).map((t: any) => ({
      symbol: t.symbol,
      price: t.lastPrice,
      change24h: t.priceChangePercent,
      volume24h: t.quoteVolume,
      bids: books[t.symbol]?.bids ?? 0,
      asks: books[t.symbol]?.asks ?? 0,
    })),
  });
});

// GET /api/v1/admin/monitoring/engine — engine-only stats (lightweight for polling)
router.get("/engine", async (_req: AuthRequest, res: Response): Promise<void> => {
  const stats = matchingEngine.getStats();
  const books = orderBookRegistry.allStats();
  res.json({
    ...stats,
    books,
    markets: marketRegistry.all().map(m => ({
      symbol: m.symbol, status: m.status, isActive: m.isActive,
      openOrders: (books[m.symbol] as any)?.openOrders ?? 0,
    })),
  });
});

// GET /api/v1/admin/monitoring/health — quick health check
router.get("/health", async (_req: AuthRequest, res: Response): Promise<void> => {
  const [dbStatus, settings] = await Promise.all([dbPing(), settingsCache.get()]);
  res.json({
    db: dbStatus,
    trading: settings.tradingEnabled,
    maintenance: settings.maintenanceMode,
    wsConnections: wsGateway.getStats().wsConnections,
    uptime: Math.round(process.uptime()),
  });
});

// GET /api/v1/admin/monitoring/users — live user counts
router.get("/users", async (_req: AuthRequest, res: Response): Promise<void> => {
  const fiveMinAgo = new Date(Date.now() - 5 * 60_000);
  const [{ online }] = await db.select({ online: sql<number>`count(distinct user_id)::int` })
    .from(sessionsTable).where(gte(sessionsTable.lastActivityAt, fiveMinAgo));
  const [{ active }] = await db.select({ active: sql<number>`count(*)::int` })
    .from(sessionsTable).where(eq(sessionsTable.isActive, true));
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(usersTable);
  res.json({ online, activeSessions: active, totalUsers: total });
});

export default router;
