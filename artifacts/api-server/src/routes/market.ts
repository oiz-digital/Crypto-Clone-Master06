import { Router, Request, Response } from "express";
import { db } from "@workspace/db";
import { coinsTable, tradingPairsTable, tickersTable, publicTradesTable, candlesTable } from "@workspace/db/schema";
import { eq, desc, asc, sql } from "drizzle-orm";

const router = Router();

// GET /api/v1/market/coins
router.get("/coins", async (_req: Request, res: Response): Promise<void> => {
  const coins = await db.select().from(coinsTable).where(eq(coinsTable.isActive, true)).orderBy(asc(coinsTable.symbol));
  res.json(coins);
});

// GET /api/v1/market/pairs
router.get("/pairs", async (_req: Request, res: Response): Promise<void> => {
  const pairs = await db.select().from(tradingPairsTable).where(eq(tradingPairsTable.isActive, true)).orderBy(asc(tradingPairsTable.symbol));
  res.json(pairs);
});

// GET /api/v1/market/tickers
router.get("/tickers", async (_req: Request, res: Response): Promise<void> => {
  const tickers = await db.select().from(tickersTable).orderBy(desc(tickersTable.updatedAt));
  res.json(tickers.map(t => ({
    symbol: t.symbol, lastPrice: t.lastPrice, priceChange: t.priceChange,
    priceChangePercent: t.priceChangePercent, highPrice: t.highPrice, lowPrice: t.lowPrice,
    volume: t.volume, quoteVolume: t.quoteVolume, bidPrice: t.bidPrice, askPrice: t.askPrice,
    openPrice: t.openPrice, closePrice: t.closePrice, updatedAt: t.updatedAt,
  })));
});

// GET /api/v1/market/ticker/:symbol
router.get("/ticker/:symbol", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const [ticker] = await db.select().from(tickersTable).where(eq(tickersTable.symbol, req.params.symbol.toUpperCase())).limit(1);
  if (!ticker) { res.status(404).json({ error: "Not found" }); return; }
  res.json({
    symbol: ticker.symbol, lastPrice: ticker.lastPrice, priceChange: ticker.priceChange,
    priceChangePercent: ticker.priceChangePercent, highPrice: ticker.highPrice, lowPrice: ticker.lowPrice,
    volume: ticker.volume, quoteVolume: ticker.quoteVolume, bidPrice: ticker.bidPrice,
    askPrice: ticker.askPrice, openPrice: ticker.openPrice, closePrice: ticker.closePrice,
    updatedAt: ticker.updatedAt,
  });
});

// GET /api/v1/market/orderbook/:symbol
router.get("/orderbook/:symbol", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const limit = parseInt(req.query.limit as string) || 20;
  const [ticker] = await db.select().from(tickersTable).where(eq(tickersTable.symbol, symbol)).limit(1);
  if (!ticker) { res.status(404).json({ error: "Not found" }); return; }

  const midPrice = parseFloat(ticker.lastPrice ?? "0");
  const bids: [string, string][] = [];
  const asks: [string, string][] = [];
  for (let i = 0; i < Math.min(limit, 20); i++) {
    const spread = midPrice * 0.0001 * (i + 1);
    bids.push([(midPrice - spread).toFixed(2), (Math.random() * 5 + 0.1).toFixed(4)]);
    asks.push([(midPrice + spread).toFixed(2), (Math.random() * 5 + 0.1).toFixed(4)]);
  }

  res.json({ symbol, bids, asks, lastUpdateId: ticker.lastUpdateId });
});

// GET /api/v1/market/trades/:symbol
router.get("/trades/:symbol", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const limit = parseInt(req.query.limit as string) || 50;
  const trades = await db.select().from(publicTradesTable)
    .where(eq(publicTradesTable.symbol, symbol))
    .orderBy(desc(publicTradesTable.executedAt)).limit(limit);
  res.json(trades.map(t => ({
    id: t.id, price: t.price, quantity: t.quantity, side: t.side, executedAt: t.executedAt,
  })));
});

// GET /api/v1/market/candles/:symbol
router.get("/candles/:symbol", async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const interval = (req.query.interval as string) || "1h";
  const limit = parseInt(req.query.limit as string) || 100;
  const candles = await db.select().from(candlesTable)
    .where(eq(candlesTable.symbol, symbol))
    .orderBy(desc(candlesTable.openTime)).limit(limit);
  res.json(candles.map(c => ({
    openTime: c.openTime.getTime(),
    open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
    closeTime: c.closeTime.getTime(),
  })));
});

// GET /api/v1/market/overview
router.get("/overview", async (_req: Request, res: Response): Promise<void> => {
  const [{ totalPairs }] = await db.select({ totalPairs: sql<number>`count(*)::int` }).from(tradingPairsTable).where(eq(tradingPairsTable.isActive, true));
  const [{ totalCoins }] = await db.select({ totalCoins: sql<number>`count(*)::int` }).from(coinsTable).where(eq(coinsTable.isActive, true));
  const tickers = await db.select().from(tickersTable);
  const totalVolume = tickers.reduce((s, t) => s + parseFloat(t.quoteVolume ?? "0"), 0);
  res.json({
    totalMarketCap: "2480000000000",
    totalVolume24h: totalVolume.toFixed(2),
    totalPairs,
    totalCoins,
    btcDominance: "52.4",
  });
});

// GET /api/v1/market/trending
router.get("/trending", async (_req: Request, res: Response): Promise<void> => {
  const tickers = await db.select().from(tickersTable);
  const formatTicker = (t: typeof tickers[0]) => ({
    symbol: t.symbol, lastPrice: t.lastPrice, priceChange: t.priceChange,
    priceChangePercent: t.priceChangePercent, highPrice: t.highPrice, lowPrice: t.lowPrice,
    volume: t.volume, quoteVolume: t.quoteVolume, bidPrice: t.bidPrice, askPrice: t.askPrice,
    openPrice: t.openPrice, closePrice: t.closePrice, updatedAt: t.updatedAt,
  });
  const sorted = [...tickers].sort((a, b) => parseFloat(b.priceChangePercent ?? "0") - parseFloat(a.priceChangePercent ?? "0"));
  res.json({
    trending: tickers.slice(0, 5).map(formatTicker),
    topGainers: sorted.slice(0, 5).map(formatTicker),
    topLosers: sorted.slice(-5).reverse().map(formatTicker),
  });
});

export default router;
