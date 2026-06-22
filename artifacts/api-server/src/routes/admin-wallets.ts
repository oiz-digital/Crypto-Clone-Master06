/**
 * Admin: Wallet Management & Fee Management
 * Freeze, credit, debit, lock, fee overrides, VIP tiers.
 */
import { Router, Response } from "express";
import { db } from "@workspace/db";
import {
  walletsTable, ledgerTable, usersTable, auditLogsTable,
  exchangeSettingsTable, userFeeOverridesTable,
} from "@workspace/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { AuthRequest, requireAdmin } from "../middlewares/auth.middleware";
import { settingsCache } from "../lib/settings-cache";

const router = Router();
router.use(requireAdmin as any);

async function logAudit(p: { userId?: string; action: string; entity: string; entityId?: string; before?: object; after?: object; meta?: object; ip?: string }) {
  await db.insert(auditLogsTable).values({
    userId: p.userId, action: p.action, entity: p.entity, entityId: p.entityId as any,
    before: p.before as any, after: p.after as any,
    meta: p.meta ? JSON.stringify(p.meta) : undefined, ipAddress: p.ip, severity: "info",
  }).catch(() => {});
}

// ─── Wallet Listing ───────────────────────────────────────────────────────────

router.get("/", async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
  const offset = (page - 1) * limit;
  const coin = req.query.coin as string;
  const where: any[] = [];
  if (coin) where.push(eq(walletsTable.coin, coin.toUpperCase()));
  const wallets = await db.select({
    wallet: walletsTable, email: usersTable.email,
    name: sql<string>`concat(${usersTable.firstName}, ' ', ${usersTable.lastName})`,
  }).from(walletsTable)
    .leftJoin(usersTable, eq(walletsTable.userId, usersTable.id))
    .where(where.length > 0 ? and(...where) : undefined)
    .orderBy(desc(walletsTable.updatedAt))
    .limit(limit).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(walletsTable).where(where.length > 0 ? and(...where) : undefined);
  res.json({
    data: wallets.map(w => ({
      id: w.wallet.id, userId: w.wallet.userId, email: w.email, name: w.name,
      coin: w.wallet.coin, walletType: w.wallet.walletType,
      available: w.wallet.available, locked: w.wallet.locked, frozen: w.wallet.frozen,
      updatedAt: w.wallet.updatedAt,
    })),
    total: count, page, limit,
  });
});

router.get("/user/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const wallets = await db.select().from(walletsTable).where(eq(walletsTable.userId, req.params.userId));
  res.json(wallets);
});

// ─── Credit Balance ───────────────────────────────────────────────────────────

router.post("/user/:userId/credit", async (req: AuthRequest, res: Response): Promise<void> => {
  const { coin, amount, walletType = "spot", reason } = req.body;
  if (!coin || !amount || parseFloat(amount) <= 0) {
    res.status(400).json({ error: "coin and positive amount required" }); return;
  }
  const coinUpper = (coin as string).toUpperCase();
  const amtNum = parseFloat(amount);

  const [existing] = await db.select().from(walletsTable)
    .where(and(eq(walletsTable.userId, req.params.userId), eq(walletsTable.coin, coinUpper), eq(walletsTable.walletType, walletType as any)))
    .limit(1);

  let wallet: typeof walletsTable.$inferSelect;
  if (existing) {
    const newAvail = (parseFloat(existing.available) + amtNum).toFixed(18);
    const [updated] = await db.update(walletsTable).set({ available: newAvail, updatedAt: new Date() })
      .where(eq(walletsTable.id, existing.id)).returning();
    wallet = updated!;
  } else {
    const [created] = await db.insert(walletsTable).values({
      userId: req.params.userId, coin: coinUpper, walletType: walletType as any,
      available: amtNum.toFixed(18),
    }).returning();
    wallet = created!;
  }

  await db.insert(ledgerTable).values({
    userId: req.params.userId, coin: coinUpper, walletType: walletType as any,
    type: "deposit", amount: amtNum.toFixed(18),
    balanceBefore: existing ? existing.available : "0",
    balanceAfter: wallet.available,
    referenceType: "admin_credit",
  });

  await logAudit({
    userId: req.userId, action: "admin_credit", entity: "wallet", entityId: wallet.id,
    meta: { targetUserId: req.params.userId, coin: coinUpper, amount, reason }, ip: req.ip ?? undefined,
  });
  res.json({ message: "Balance credited", wallet: { coin: coinUpper, available: wallet.available } });
});

// ─── Debit Balance ────────────────────────────────────────────────────────────

router.post("/user/:userId/debit", async (req: AuthRequest, res: Response): Promise<void> => {
  const { coin, amount, walletType = "spot", reason } = req.body;
  if (!coin || !amount || parseFloat(amount) <= 0) {
    res.status(400).json({ error: "coin and positive amount required" }); return;
  }
  const coinUpper = (coin as string).toUpperCase();
  const amtNum = parseFloat(amount);

  const [wallet] = await db.select().from(walletsTable)
    .where(and(eq(walletsTable.userId, req.params.userId), eq(walletsTable.coin, coinUpper), eq(walletsTable.walletType, walletType as any)))
    .limit(1);

  if (!wallet) { res.status(404).json({ error: "Wallet not found" }); return; }
  if (parseFloat(wallet.available) < amtNum) {
    res.status(400).json({ error: "Insufficient balance", available: wallet.available }); return;
  }

  const newAvail = (parseFloat(wallet.available) - amtNum).toFixed(18);
  await db.update(walletsTable).set({ available: newAvail, updatedAt: new Date() }).where(eq(walletsTable.id, wallet.id));

  await db.insert(ledgerTable).values({
    userId: req.params.userId, coin: coinUpper, walletType: walletType as any,
    type: "withdrawal", amount: amtNum.toFixed(18),
    balanceBefore: wallet.available, balanceAfter: newAvail,
    referenceType: "admin_debit",
  });

  await logAudit({
    userId: req.userId, action: "admin_debit", entity: "wallet", entityId: wallet.id,
    meta: { targetUserId: req.params.userId, coin: coinUpper, amount, reason }, ip: req.ip ?? undefined,
  });
  res.json({ message: "Balance debited", wallet: { coin: coinUpper, available: newAvail } });
});

// ─── Freeze / Unfreeze ────────────────────────────────────────────────────────

router.post("/user/:userId/freeze", async (req: AuthRequest, res: Response): Promise<void> => {
  const { coin, amount, walletType = "spot", reason = "Admin freeze" } = req.body;
  if (!coin) { res.status(400).json({ error: "coin required" }); return; }
  const coinUpper = (coin as string).toUpperCase();

  const [wallet] = await db.select().from(walletsTable)
    .where(and(eq(walletsTable.userId, req.params.userId), eq(walletsTable.coin, coinUpper), eq(walletsTable.walletType, walletType as any)))
    .limit(1);

  if (!wallet) { res.status(404).json({ error: "Wallet not found" }); return; }

  const freezeAmt = amount ? Math.min(parseFloat(amount), parseFloat(wallet.available)) : parseFloat(wallet.available);
  const newAvail = (parseFloat(wallet.available) - freezeAmt).toFixed(18);
  const newFrozen = (parseFloat(wallet.frozen ?? "0") + freezeAmt).toFixed(18);

  await db.update(walletsTable).set({ available: newAvail, frozen: newFrozen, updatedAt: new Date() }).where(eq(walletsTable.id, wallet.id));

  await logAudit({
    userId: req.userId, action: "wallet_freeze", entity: "wallet", entityId: wallet.id,
    meta: { targetUserId: req.params.userId, coin: coinUpper, freezeAmt, reason }, ip: req.ip ?? undefined,
  });
  res.json({ message: "Wallet frozen", coin: coinUpper, frozen: newFrozen, available: newAvail });
});

router.post("/user/:userId/unfreeze", async (req: AuthRequest, res: Response): Promise<void> => {
  const { coin, amount, walletType = "spot" } = req.body;
  if (!coin) { res.status(400).json({ error: "coin required" }); return; }
  const coinUpper = (coin as string).toUpperCase();

  const [wallet] = await db.select().from(walletsTable)
    .where(and(eq(walletsTable.userId, req.params.userId), eq(walletsTable.coin, coinUpper), eq(walletsTable.walletType, walletType as any)))
    .limit(1);

  if (!wallet) { res.status(404).json({ error: "Wallet not found" }); return; }

  const unfreezeAmt = amount ? Math.min(parseFloat(amount), parseFloat(wallet.frozen ?? "0")) : parseFloat(wallet.frozen ?? "0");
  const newFrozen = Math.max(0, parseFloat(wallet.frozen ?? "0") - unfreezeAmt).toFixed(18);
  const newAvail = (parseFloat(wallet.available) + unfreezeAmt).toFixed(18);

  await db.update(walletsTable).set({ available: newAvail, frozen: newFrozen, updatedAt: new Date() }).where(eq(walletsTable.id, wallet.id));
  await logAudit({ userId: req.userId, action: "wallet_unfreeze", entity: "wallet", entityId: wallet.id, meta: { targetUserId: req.params.userId, coin: coinUpper, unfreezeAmt }, ip: req.ip ?? undefined });
  res.json({ message: "Wallet unfrozen", coin: coinUpper, frozen: newFrozen, available: newAvail });
});

// ─── Lock / Unlock ────────────────────────────────────────────────────────────

router.post("/user/:userId/lock", async (req: AuthRequest, res: Response): Promise<void> => {
  const { coin, amount, walletType = "spot", reason = "Admin lock" } = req.body;
  if (!coin || !amount) { res.status(400).json({ error: "coin and amount required" }); return; }
  const coinUpper = (coin as string).toUpperCase();
  const lockAmt = parseFloat(amount);

  await db.execute(sql`
    UPDATE wallets SET
      available  = GREATEST(0, available - ${lockAmt.toFixed(18)}::numeric),
      locked     = locked + ${lockAmt.toFixed(18)}::numeric,
      updated_at = NOW()
    WHERE user_id = ${req.params.userId} AND coin = ${coinUpper} AND wallet_type = ${walletType}
      AND available >= ${lockAmt.toFixed(18)}::numeric
  `);

  await logAudit({ userId: req.userId, action: "wallet_lock", entity: "wallet", meta: { targetUserId: req.params.userId, coin: coinUpper, amount, reason }, ip: req.ip ?? undefined });
  res.json({ message: "Balance locked", coin: coinUpper, amount });
});

router.post("/user/:userId/unlock", async (req: AuthRequest, res: Response): Promise<void> => {
  const { coin, amount, walletType = "spot" } = req.body;
  if (!coin || !amount) { res.status(400).json({ error: "coin and amount required" }); return; }
  const coinUpper = (coin as string).toUpperCase();
  const unlockAmt = parseFloat(amount);

  await db.execute(sql`
    UPDATE wallets SET
      locked     = GREATEST(0, locked - ${unlockAmt.toFixed(18)}::numeric),
      available  = available + ${unlockAmt.toFixed(18)}::numeric,
      updated_at = NOW()
    WHERE user_id = ${req.params.userId} AND coin = ${coinUpper} AND wallet_type = ${walletType}
  `);

  await logAudit({ userId: req.userId, action: "wallet_unlock", entity: "wallet", meta: { targetUserId: req.params.userId, coin: coinUpper, amount }, ip: req.ip ?? undefined });
  res.json({ message: "Balance unlocked", coin: coinUpper, amount });
});

// ─── Fee Management ───────────────────────────────────────────────────────────

router.get("/fees/config", async (_req, res: Response): Promise<void> => {
  const cfg = await settingsCache.getFeeConfig();
  res.json(cfg);
});

router.patch("/fees/config", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(exchangeSettingsTable).limit(1);
  if (!existing) { res.status(500).json({ error: "Settings not initialized" }); return; }
  const current = existing.feeConfig as any ?? {};
  const updated = { ...current, ...req.body };
  await db.update(exchangeSettingsTable).set({ feeConfig: updated, updatedAt: new Date() }).where(eq(exchangeSettingsTable.id, existing.id));
  settingsCache.invalidate();
  await logAudit({ userId: req.userId, action: "fee_config_updated", entity: "exchange_settings", before: current, after: updated, ip: req.ip ?? undefined });
  res.json({ message: "Fee config updated", config: updated });
});

router.get("/fees/users/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const [override] = await db.select().from(userFeeOverridesTable).where(eq(userFeeOverridesTable.userId, req.params.userId)).limit(1);
  res.json(override ?? { userId: req.params.userId, feeTier: 0, isVip: false, zeroFeeEnabled: false });
});

router.put("/fees/users/:userId", async (req: AuthRequest, res: Response): Promise<void> => {
  const { makerFee, takerFee, feeTier, referralDiscount, isVip, zeroFeeEnabled, notes } = req.body;
  const values: any = { userId: req.params.userId, updatedAt: new Date() };
  if (makerFee !== undefined) values.makerFee = makerFee;
  if (takerFee !== undefined) values.takerFee = takerFee;
  if (feeTier !== undefined) values.feeTier = feeTier;
  if (referralDiscount !== undefined) values.referralDiscount = referralDiscount;
  if (isVip !== undefined) values.isVip = isVip;
  if (zeroFeeEnabled !== undefined) values.zeroFeeEnabled = zeroFeeEnabled;
  if (notes !== undefined) values.notes = notes;

  const [result] = await db.insert(userFeeOverridesTable).values(values)
    .onConflictDoUpdate({ target: userFeeOverridesTable.userId, set: values })
    .returning();

  await logAudit({ userId: req.userId, action: "user_fee_override_set", entity: "user_fee_override", entityId: req.params.userId, after: result as any, ip: req.ip ?? undefined });
  res.json(result);
});

// ─── Global Deposit / Withdrawal Toggle ──────────────────────────────────────

router.post("/wallet-config", async (req: AuthRequest, res: Response): Promise<void> => {
  const [existing] = await db.select().from(exchangeSettingsTable).limit(1);
  if (!existing) { res.status(500).json({ error: "Settings not initialized" }); return; }
  const current = existing.walletConfig as any ?? {};
  const updated = { ...current, ...req.body };
  await db.update(exchangeSettingsTable).set({ walletConfig: updated, updatedAt: new Date() }).where(eq(exchangeSettingsTable.id, existing.id));
  settingsCache.invalidate();
  await logAudit({ userId: req.userId, action: "wallet_config_updated", entity: "exchange_settings", before: current, after: updated, ip: req.ip ?? undefined });
  res.json({ message: "Wallet config updated", config: updated });
});

export default router;
