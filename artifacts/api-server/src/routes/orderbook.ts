import { Router, Request, Response } from "express";
import { orderBookRegistry } from "../engine/order-book";
import { marketEngine } from "../engine/market-engine";
import { marketRegistry } from "../engine/market-registry";
import { riskEngine } from "../engine/risk-engine";
import { matchingEngine } from "../engine/matching-engine";
import { db } from "@workspace/db";
import { publicTradesTable, tradesTable } from "@workspace/db/schema";
import { eq, desc, and, gte, or, SQL } from "drizzle-orm";
import { AuthRequest, requireAuth } from "../middlewares/auth.middleware";

const router = Router();

// ─── Static routes FIRST (must come before /:symbol patterns) ───────────────

// GET /api/v1/orderbook/all/stats — engine + all books overview
router.get("/all/stats", async (_req: Request, res: Response): Promise<void> => {
  const books = orderBookRegistry.allStats();
  res.json({
    books,
    engine: matchingEngine.getStats(),
    markets: marketRegistry.all().map(m => ({ symbol: m.symbol, status: m.status, isActive: m.isActive })),
  });
});

// GET /api/v1/orderbook/tickers/all — all market tickers
router.get("/tickers/all", async (_req: Request, res: Response): Promise<void> => {
  res.json(marketEngine.getAllTickers());
});

// GET /api/v1/orderbook/my/trades — private trade history (auth required)
router.get("/my/trades", requireAuth as any, async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
  const offset = (page - 1) * limit;
  const { symbol, startTime } = req.query;

  const userFilter = or(
    eq(tradesTable.makerUserId, req.userId!),
    eq(tradesTable.takerUserId, req.userId!),
  )!;

  const filters: SQL[] = [userFilter];
  if (symbol) filters.push(eq(tradesTable.symbol, (symbol as string).toUpperCase()));
  if (startTime) filters.push(gte(tradesTable.executedAt, new Date(startTime as string)));

  const allTrades = await db.select().from(tradesTable)
    .where(and(...filters))
    .orderBy(desc(tradesTable.executedAt))
    .limit(limit).offset(offset);

  res.json({ data: allTrades, page, limit });
});

// ─── Symbol-scoped routes ────────────────────────────────────────────────────

// GET /api/v1/orderbook/:symbol — depth snapshot
router.get("/:symbol", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const levels = Math.min(parseInt(req.query.levels as string) || 20, 100);
  const book = orderBookRegistry.get(symbol);
  if (!book) {
    res.status(404).json({ error: "Not found", message: `No order book for ${symbol}` });
    return;
  }
  const depth = book.getDepth(levels);
  const ticker = marketEngine.getTicker(symbol);
  res.json({
    symbol,
    sequenceId: book.getCurrentSequence(),
    timestamp: Date.now(),
    bids: depth.bids,
    asks: depth.asks,
    lastPrice: ticker?.lastPrice ?? "0",
    bidPrice: ticker?.bidPrice ?? "0",
    askPrice: ticker?.askPrice ?? "0",
    spread: ticker?.spread ?? "0",
  });
});

// GET /api/v1/orderbook/:symbol/snapshot — full snapshot for WS recovery
router.get("/:symbol/snapshot", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const levels = Math.min(parseInt(req.query.levels as string) || 50, 100);
  const book = orderBookRegistry.get(symbol);
  if (!book) { res.status(404).json({ error: "Not found" }); return; }
  res.json(book.getSnapshot(levels, levels));
});

// GET /api/v1/orderbook/:symbol/depth — N-level depth
router.get("/:symbol/depth", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const levels = Math.min(parseInt(req.query.levels as string) || 20, 100);
  const book = orderBookRegistry.get(symbol);
  if (!book) { res.status(404).json({ error: "Not found" }); return; }
  const depth = book.getDepth(levels);
  res.json({ symbol, levels, ...depth, sequenceId: book.getCurrentSequence(), timestamp: Date.now() });
});

// GET /api/v1/orderbook/:symbol/stats — book + risk stats
router.get("/:symbol/stats", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const book = orderBookRegistry.get(symbol);
  if (!book) { res.status(404).json({ error: "Not found" }); return; }
  res.json({
    symbol,
    ...book.getStats(),
    isHalted: riskEngine.isHalted(symbol),
    ...matchingEngine.getStats(),
  });
});

// GET /api/v1/orderbook/:symbol/ticker — symbol ticker
router.get("/:symbol/ticker", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const ticker = marketEngine.getTicker(symbol);
  if (!ticker) { res.status(404).json({ error: "Not found", message: `No ticker for ${symbol}` }); return; }
  res.json(ticker);
});

// GET /api/v1/orderbook/:symbol/trades — public trade stream
router.get("/:symbol/trades", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const limit = Math.min(parseInt(req.query.limit as string) || 50, 500);
  const trades = await db.select().from(publicTradesTable)
    .where(eq(publicTradesTable.symbol, symbol))
    .orderBy(desc(publicTradesTable.executedAt))
    .limit(limit);
  res.json(trades.map(t => ({
    id: t.id, symbol: t.symbol, price: t.price,
    quantity: t.quantity, side: t.side, executedAt: t.executedAt,
  })));
});

export default router;
