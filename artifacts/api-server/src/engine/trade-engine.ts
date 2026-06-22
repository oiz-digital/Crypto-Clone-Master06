import { db } from "@workspace/db";
import { ordersTable, tradesTable, walletsTable, ledgerTable, publicTradesTable } from "@workspace/db/schema";
import { tradeExecutionsTable } from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";
import type { BookOrder, TradeResult, MarketConfig } from "./types";
import { tradeSequence } from "./sequence";
import { feeEngine } from "./fee-engine";
import { eventBus } from "./event-bus";
import { logger } from "../lib/logger";
import { randomUUID } from "crypto";

interface ExecuteTradeParams {
  symbol: string;
  makerOrder: BookOrder;
  takerOrder: BookOrder;
  price: string;
  quantity: string;
  market: MarketConfig;
}

class TradeEngine {
  async executeTrade(params: ExecuteTradeParams): Promise<TradeResult> {
    const { symbol, makerOrder, takerOrder, price, quantity, market } = params;
    const priceNum = parseFloat(price);
    const qtyNum = parseFloat(quantity);
    const tradeValue = priceNum * qtyNum;
    const seq = tradeSequence.next();

    const fees = feeEngine.calculateFees(market, tradeValue);
    const executionId = `E${Date.now()}${seq.toString().padStart(6, "0")}`;
    const tradeId = randomUUID();
    const now = new Date();

    // Determine buyer and seller
    const buyerOrder = takerOrder.side === "buy" ? takerOrder : makerOrder;
    const sellerOrder = takerOrder.side === "sell" ? takerOrder : makerOrder;
    const isTakerBuyer = takerOrder.side === "buy";

    const makerFee = isTakerBuyer ? fees.makerFeeAmount : fees.takerFeeAmount;
    const takerFee = isTakerBuyer ? fees.takerFeeAmount : fees.makerFeeAmount;

    // Persist trade + execution + update orders atomically
    await db.transaction(async (tx) => {
      // Insert trade
      await tx.insert(tradesTable).values({
        id: tradeId,
        symbol,
        makerOrderId: makerOrder.id,
        takerOrderId: takerOrder.id,
        makerUserId: makerOrder.userId,
        takerUserId: takerOrder.userId,
        price,
        quantity,
        makerFee,
        takerFee,
        feeCoin: fees.feeCoin,
        takerSide: takerOrder.side,
        executedAt: now,
      });

      // Insert trade execution
      await tx.insert(tradeExecutionsTable).values({
        tradeId,
        symbol,
        executionId,
        tradeSequence: seq,
        makerOrderId: makerOrder.id,
        takerOrderId: takerOrder.id,
        price,
        quantity,
        makerFee,
        takerFee,
        feeCoin: fees.feeCoin,
        tradeStatus: "completed",
        executedAt: now,
      });

      // Insert public trade
      await tx.insert(publicTradesTable).values({
        symbol, price, quantity, side: takerOrder.side, executedAt: now,
      });

      // Update maker order
      const newMakerExecuted = parseFloat(makerOrder.executedQty) + qtyNum;
      const newMakerRemaining = parseFloat(makerOrder.remainingQty) - qtyNum;
      const makerStatus = newMakerRemaining <= 0.000000001 ? "filled" : "partially_filled";
      const prevMakerAvgPrice = parseFloat(makerOrder.avgPrice || "0");
      const prevMakerExecQty = parseFloat(makerOrder.executedQty);
      const newMakerAvgPrice = prevMakerExecQty === 0
        ? priceNum
        : (prevMakerAvgPrice * prevMakerExecQty + priceNum * qtyNum) / newMakerExecuted;
      const prevMakerFee = parseFloat("0");
      const newMakerFee = prevMakerFee + parseFloat(makerFee);

      await tx.update(ordersTable).set({
        executedQty: newMakerExecuted.toFixed(18),
        avgPrice: newMakerAvgPrice.toFixed(18),
        status: makerStatus,
        fee: newMakerFee.toFixed(18),
        feeCoin: fees.feeCoin,
        updatedAt: now,
      }).where(eq(ordersTable.id, makerOrder.id));

      // Update taker order
      const newTakerExecuted = parseFloat(takerOrder.executedQty) + qtyNum;
      const newTakerRemaining = parseFloat(takerOrder.remainingQty) - qtyNum;
      const takerStatus = newTakerRemaining <= 0.000000001 ? "filled" : "partially_filled";
      const prevTakerAvgPrice = parseFloat(takerOrder.avgPrice || "0");
      const prevTakerExecQty = parseFloat(takerOrder.executedQty);
      const newTakerAvgPrice = prevTakerExecQty === 0
        ? priceNum
        : (prevTakerAvgPrice * prevTakerExecQty + priceNum * qtyNum) / newTakerExecuted;
      const newTakerFee = parseFloat(takerFee);

      await tx.update(ordersTable).set({
        executedQty: newTakerExecuted.toFixed(18),
        avgPrice: newTakerAvgPrice.toFixed(18),
        status: takerStatus,
        fee: newTakerFee.toFixed(18),
        feeCoin: fees.feeCoin,
        updatedAt: now,
      }).where(eq(ordersTable.id, takerOrder.id));

      // Update wallets
      await this.updateWallets(tx, {
        buyerUserId: buyerOrder.userId,
        sellerUserId: sellerOrder.userId,
        baseCoin: market.baseCoin,
        quoteCoin: market.quoteCoin,
        price: priceNum,
        qty: qtyNum,
        buyerFee: parseFloat(isTakerBuyer ? takerFee : makerFee),
        sellerFee: parseFloat(isTakerBuyer ? makerFee : takerFee),
        tradeId,
      });
    });

    const result: TradeResult = {
      tradeId,
      executionId,
      symbol,
      makerOrderId: makerOrder.id,
      takerOrderId: takerOrder.id,
      makerUserId: makerOrder.userId,
      takerUserId: takerOrder.userId,
      price,
      quantity,
      makerFee,
      takerFee,
      feeCoin: fees.feeCoin,
      makerSide: makerOrder.side,
      takerSide: takerOrder.side,
      sequenceId: seq,
      executedAt: now,
    };

    // Update in-memory order state
    makerOrder.executedQty = (parseFloat(makerOrder.executedQty) + qtyNum).toFixed(18);
    makerOrder.remainingQty = Math.max(0, parseFloat(makerOrder.remainingQty) - qtyNum).toFixed(18);
    makerOrder.avgPrice = (() => {
      const prev = parseFloat(makerOrder.avgPrice || "0");
      const prevExec = parseFloat(makerOrder.executedQty) - qtyNum;
      return prevExec === 0 ? price : ((prev * prevExec + priceNum * qtyNum) / parseFloat(makerOrder.executedQty)).toFixed(18);
    })();

    takerOrder.executedQty = (parseFloat(takerOrder.executedQty) + qtyNum).toFixed(18);
    takerOrder.remainingQty = Math.max(0, parseFloat(takerOrder.remainingQty) - qtyNum).toFixed(18);

    eventBus.emit("trade:executed", result);
    eventBus.emit("wallet:updated", { userId: buyerOrder.userId, coin: market.baseCoin, available: "0", locked: "0" });
    eventBus.emit("wallet:updated", { userId: sellerOrder.userId, coin: market.quoteCoin, available: "0", locked: "0" });

    return result;
  }

  private async updateWallets(
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    params: {
      buyerUserId: string;
      sellerUserId: string;
      baseCoin: string;
      quoteCoin: string;
      price: number;
      qty: number;
      buyerFee: number;
      sellerFee: number;
      tradeId: string;
    },
  ): Promise<void> {
    const { buyerUserId, sellerUserId, baseCoin, quoteCoin, price, qty, buyerFee, sellerFee, tradeId } = params;
    const quoteValue = price * qty;

    // Buyer: unlock quote, receive base (minus fee)
    await tx.execute(sql`
      UPDATE wallets SET
        locked    = GREATEST(0, locked    - ${quoteValue.toFixed(18)}::numeric),
        available = GREATEST(0, available + ${(qty - buyerFee).toFixed(18)}::numeric),
        updated_at = NOW()
      WHERE user_id = ${buyerUserId} AND coin = ${quoteCoin} AND wallet_type = 'spot'
    `);
    await tx.execute(sql`
      INSERT INTO wallets (id, user_id, coin, wallet_type, available, locked, frozen, created_at, updated_at)
      VALUES (gen_random_uuid(), ${buyerUserId}, ${baseCoin}, 'spot', ${(qty - buyerFee).toFixed(18)}::numeric, '0', '0', NOW(), NOW())
      ON CONFLICT (user_id, coin, wallet_type) DO UPDATE SET
        available  = wallets.available + ${(qty - buyerFee).toFixed(18)}::numeric,
        updated_at = NOW()
    `);

    // Seller: unlock base, receive quote (minus fee)
    await tx.execute(sql`
      UPDATE wallets SET
        locked    = GREATEST(0, locked    - ${qty.toFixed(18)}::numeric),
        available = GREATEST(0, available + ${(quoteValue - sellerFee).toFixed(18)}::numeric),
        updated_at = NOW()
      WHERE user_id = ${sellerUserId} AND coin = ${baseCoin} AND wallet_type = 'spot'
    `);
    await tx.execute(sql`
      INSERT INTO wallets (id, user_id, coin, wallet_type, available, locked, frozen, created_at, updated_at)
      VALUES (gen_random_uuid(), ${sellerUserId}, ${quoteCoin}, 'spot', ${(quoteValue - sellerFee).toFixed(18)}::numeric, '0', '0', NOW(), NOW())
      ON CONFLICT (user_id, coin, wallet_type) DO UPDATE SET
        available  = wallets.available + ${(quoteValue - sellerFee).toFixed(18)}::numeric,
        updated_at = NOW()
    `);

    // Ledger entries
    await tx.insert(ledgerTable).values([
      {
        userId: buyerUserId, coin: baseCoin, walletType: "spot",
        type: "trade", amount: qty.toFixed(18),
        balanceBefore: "0", balanceAfter: qty.toFixed(18),
        referenceId: tradeId, referenceType: "trade",
      },
      {
        userId: sellerUserId, coin: quoteCoin, walletType: "spot",
        type: "trade", amount: quoteValue.toFixed(18),
        balanceBefore: "0", balanceAfter: quoteValue.toFixed(18),
        referenceId: tradeId, referenceType: "trade",
      },
    ]);
  }

  /**
   * Lock the required balance before order enters the book.
   */
  async lockBalance(order: BookOrder, market: MarketConfig): Promise<boolean> {
    const lockCoin = order.side === "buy" ? market.quoteCoin : market.baseCoin;
    let lockAmount: number;

    if (order.side === "buy") {
      if (order.type === "market" || order.type === "stop_market") return true;
      lockAmount = parseFloat(order.quantity) * parseFloat(order.price);
    } else {
      lockAmount = parseFloat(order.quantity);
    }

    if (lockAmount <= 0) return true;

    const result = await db.execute(sql`
      UPDATE wallets SET
        available  = GREATEST(0, available - ${lockAmount.toFixed(18)}::numeric),
        locked     = locked + ${lockAmount.toFixed(18)}::numeric,
        updated_at = NOW()
      WHERE user_id = ${order.userId} AND coin = ${lockCoin} AND wallet_type = 'spot'
        AND available >= ${lockAmount.toFixed(18)}::numeric
    `);

    return (result as any).rowCount > 0;
  }

  /**
   * Release the locked balance when an order is cancelled.
   */
  async releaseBalance(order: BookOrder, market: MarketConfig, qtyToRelease: number): Promise<void> {
    const lockCoin = order.side === "buy" ? market.quoteCoin : market.baseCoin;
    let releaseAmount: number;

    if (order.side === "buy") {
      if (order.type === "market" || order.type === "stop_market") return;
      releaseAmount = qtyToRelease * parseFloat(order.price);
    } else {
      releaseAmount = qtyToRelease;
    }

    if (releaseAmount <= 0) return;

    await db.execute(sql`
      UPDATE wallets SET
        locked     = GREATEST(0, locked - ${releaseAmount.toFixed(18)}::numeric),
        available  = available + ${releaseAmount.toFixed(18)}::numeric,
        updated_at = NOW()
      WHERE user_id = ${order.userId} AND coin = ${lockCoin} AND wallet_type = 'spot'
    `);
  }
}

export const tradeEngine = new TradeEngine();
