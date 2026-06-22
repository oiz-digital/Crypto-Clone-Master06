/**
 * Admin: Market Management
 * Coins, trading pairs, halt/resume, market schedules, engine settings.
 */
import { Router, Response } from "express";
import { db } from "@workspace/db";
import {
  coinsTable, tradingPairsTable, tickersTable, auditLogsTable, exchangeSettingsTable,
} from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { AuthRequest, requireAdmin } from "../middlewares/auth.middleware";
import { marketRegistry } from "../engine/market-registry";
import { orderBookRegistry } from "../engine/order-book";
import { riskEngine } from "../engine/risk-engine";
import { eventBus } from "../engine/event-bus";
import { settingsCache } from "../lib/settings-cache";

const router = Router();
router.use(requireAdmin as any);

async function logAudit(params: {
  userId?: string; action: string; entity: string; entityId?: string;
  before?: object; after?: object; meta?: object; ip?: string;
}) {
  await db.insert(auditLogsTable).values({
    userId: params.userId,
    action: params.action, entity: params.entity,
    entityId: params.entityId as any,
    before: params.before as any, after: params.after as any,
    meta: params.meta ? JSON.stringify(params.meta) : undefined,
    ipAddress: params.ip, severity: "info",
  }).catch(() => {});
}

// ─── Coins ───────────────────────────────────────────────────────────────────

router.get("/coins", async (_req, res: Response): Promise<void> => {
  const coins = await db.select().from(coinsTable).orderBy(coinsTable.symbol);
  res.json(coins);
});

router.post("/coins", async (req: AuthRequest, res: Response): Promise<void> => {
  const { symbol, name, logoUrl, isBase = true, isQuote = false, minWithdrawal = "0.001", withdrawalFee = "0" } = req.body;
  if (!symbol || !name) { res.status(400).json({ error: "symbol and name required" }); return; }
  const [coin] = await db.insert(coinsTable).values({
    symbol: symbol.toUpperCase(), name, logoUrl,
    isBase, isQuote, minWithdrawal, withdrawalFee,
  }).returning();
  await logAudit({ userId: req.userId, action: "coin_created", entity: "coin", entityId: coin!.id, after: coin as any, ip: req.ip ?? undefined });
  res.status(201).json(coin);
});

router.patch("/coins/:coinId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(coinsTable).where(eq(coinsTable.id, req.params.coinId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  const { name, logoUrl, isActive, isBase, isQuote, minWithdrawal, withdrawalFee } = req.body;
  const updates: Record<string, any> = { updatedAt: new Date() };
  if (name !== undefined) updates.name = name;
  if (logoUrl !== undefined) updates.logoUrl = logoUrl;
  if (isActive !== undefined) updates.isActive = isActive;
  if (isBase !== undefined) updates.isBase = isBase;
  if (isQuote !== undefined) updates.isQuote = isQuote;
  if (minWithdrawal !== undefined) updates.minWithdrawal = minWithdrawal;
  if (withdrawalFee !== undefined) updates.withdrawalFee = withdrawalFee;
  const [updated] = await db.update(coinsTable).set(updates).where(eq(coinsTable.id, req.params.coinId)).returning();
  await logAudit({ userId: req.userId, action: "coin_updated", entity: "coin", entityId: req.params.coinId, before: existing as any, after: updated as any, ip: req.ip ?? undefined });
  res.json(updated);
});

router.delete("/coins/:coinId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(coinsTable).where(eq(coinsTable.id, req.params.coinId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  await db.delete(coinsTable).where(eq(coinsTable.id, req.params.coinId));
  await logAudit({ userId: req.userId, action: "coin_deleted", entity: "coin", entityId: req.params.coinId, before: existing as any, ip: req.ip ?? undefined });
  res.json({ message: "Coin deleted" });
});

// ─── Trading Pairs ────────────────────────────────────────────────────────────

router.get("/pairs", async (_req, res: Response): Promise<void> => {
  const pairs = await db.select().from(tradingPairsTable).orderBy(tradingPairsTable.symbol);
  const books = orderBookRegistry.allStats();
  res.json(pairs.map(p => ({
    ...p,
    marketStatus: marketRegistry.get(p.symbol)?.status ?? "unknown",
    isHalted: riskEngine.isHalted(p.symbol),
    openOrders: books[p.symbol]?.openOrders ?? 0,
  })));
});

router.post("/pairs", async (req: AuthRequest, res: Response): Promise<void> => {
  const { baseCoin, quoteCoin, minOrderSize, maxOrderSize, tickSize, stepSize, takerFee, makerFee } = req.body;
  if (!baseCoin || !quoteCoin) { res.status(400).json({ error: "baseCoin and quoteCoin required" }); return; }
  const symbol = `${baseCoin.toUpperCase()}${quoteCoin.toUpperCase()}`;
  const [pair] = await db.insert(tradingPairsTable).values({
    symbol, baseCoin: baseCoin.toUpperCase(), quoteCoin: quoteCoin.toUpperCase(),
    minOrderSize: minOrderSize ?? "0.001", maxOrderSize: maxOrderSize ?? "1000000",
    tickSize: tickSize ?? "0.01", stepSize: stepSize ?? "0.001",
    takerFee: takerFee ?? "0.001", makerFee: makerFee ?? "0.001",
  }).returning();
  await db.insert(tickersTable).values({
    symbol, lastPrice: "0", priceChange: "0", priceChangePercent: "0",
    highPrice: "0", lowPrice: "0", volume: "0", quoteVolume: "0",
    bidPrice: "0", askPrice: "0", openPrice: "0", closePrice: "0",
  }).onConflictDoNothing();
  // Register in engine immediately
  await marketRegistry.load();
  orderBookRegistry.getOrCreate(symbol);
  await logAudit({ userId: req.userId, action: "pair_created", entity: "trading_pair", entityId: pair!.id, after: pair as any, ip: req.ip ?? undefined });
  res.status(201).json(pair);
});

router.patch("/pairs/:pairId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(tradingPairsTable).where(eq(tradingPairsTable.id, req.params.pairId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  const { minOrderSize, maxOrderSize, tickSize, stepSize, takerFee, makerFee, isActive } = req.body;
  const updates: Record<string, any> = { updatedAt: new Date() };
  if (minOrderSize !== undefined) updates.minOrderSize = minOrderSize;
  if (maxOrderSize !== undefined) updates.maxOrderSize = maxOrderSize;
  if (tickSize !== undefined) updates.tickSize = tickSize;
  if (stepSize !== undefined) updates.stepSize = stepSize;
  if (takerFee !== undefined) updates.takerFee = takerFee;
  if (makerFee !== undefined) updates.makerFee = makerFee;
  if (isActive !== undefined) updates.isActive = isActive;
  const [updated] = await db.update(tradingPairsTable).set(updates).where(eq(tradingPairsTable.id, req.params.pairId)).returning();
  await marketRegistry.load(); // reload configs
  await logAudit({ userId: req.userId, action: "pair_updated", entity: "trading_pair", entityId: req.params.pairId, before: existing as any, after: updated as any, ip: req.ip ?? undefined });
  res.json(updated);
});

router.delete("/pairs/:pairId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(tradingPairsTable).where(eq(tradingPairsTable.id, req.params.pairId)).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  await db.delete(tradingPairsTable).where(eq(tradingPairsTable.id, req.params.pairId));
  await marketRegistry.load();
  await logAudit({ userId: req.userId, action: "pair_deleted", entity: "trading_pair", entityId: req.params.pairId, before: existing as any, ip: req.ip ?? undefined });
  res.json({ message: "Pair deleted" });
});

// ─── Market Controls ──────────────────────────────────────────────────────────

router.post("/pairs/:symbol/halt", async (req: AuthRequest, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const { reason = "Admin halt" } = req.body;
  const market = marketRegistry.get(symbol);
  if (!market) { res.status(404).json({ error: `Market ${symbol} not found` }); return; }
  marketRegistry.setStatus(symbol, "halted");
  eventBus.emit("market:halted", { symbol, reason });
  await logAudit({ userId: req.userId, action: "market_halted", entity: "market", meta: { symbol, reason }, ip: req.ip ?? undefined });
  res.json({ symbol, status: "halted", reason });
});

router.post("/pairs/:symbol/resume", async (req: AuthRequest, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  marketRegistry.setStatus(symbol, "trading");
  riskEngine.resumeMarket(symbol);
  eventBus.emit("market:resumed", { symbol });
  await logAudit({ userId: req.userId, action: "market_resumed", entity: "market", meta: { symbol }, ip: req.ip ?? undefined });
  res.json({ symbol, status: "trading" });
});

router.post("/pairs/:symbol/maintenance", async (req: AuthRequest, res: Response): Promise<void> => {
  const symbol = req.params.symbol.toUpperCase();
  const { reason = "Scheduled maintenance" } = req.body;
  marketRegistry.setStatus(symbol, "maintenance");
  eventBus.emit("market:halted", { symbol, reason });
  await logAudit({ userId: req.userId, action: "market_maintenance", entity: "market", meta: { symbol, reason }, ip: req.ip ?? undefined });
  res.json({ symbol, status: "maintenance", reason });
});

// ─── Matching Engine Settings ─────────────────────────────────────────────────

router.get("/engine-config", async (_req, res: Response): Promise<void> => {
  const s = await settingsCache.get();
  res.json(s.matchingConfig);
});

router.patch("/engine-config", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(exchangeSettingsTable).limit(1);
  if (!existing) { res.status(500).json({ error: "Settings not initialized" }); return; }
  const current = existing.matchingConfig as any ?? {};
  const updated = { ...current, ...req.body };
  await db.update(exchangeSettingsTable).set({ matchingConfig: updated, updatedAt: new Date() }).where(eq(exchangeSettingsTable.id, existing.id));
  settingsCache.invalidate();
  await logAudit({ userId: req.userId, action: "engine_config_updated", entity: "exchange_settings", before: current, after: updated, ip: req.ip ?? undefined });
  res.json({ message: "Engine config updated", config: updated });
});

router.post("/engine/reload", async (req: AuthRequest, res: Response): Promise<void> => {
  await marketRegistry.load();
  await logAudit({ userId: req.userId, action: "market_registry_reloaded", entity: "market", ip: req.ip ?? undefined });
  res.json({ message: "Market registry reloaded", markets: marketRegistry.all().length });
});

export default router;
