import type { FeeResult, MarketConfig } from "./types";

interface UserFeeContext {
  makerFeeOverride?: number;
  takerFeeOverride?: number;
  referralDiscount?: number;
  isVip?: boolean;
}

export class FeeEngine {
  /**
   * Calculate fees for a trade.
   * Taker is the aggressor (incoming order). Maker is the resting order.
   */
  calculateFees(
    market: MarketConfig,
    tradeValue: number,
    makerCtx: UserFeeContext = {},
    takerCtx: UserFeeContext = {},
  ): { makerFeeAmount: string; takerFeeAmount: string; feeCoin: string } {
    const makerRate = this.resolveRate(market.makerFee, makerCtx, "maker");
    const takerRate = this.resolveRate(market.takerFee, takerCtx, "taker");

    const makerFee = tradeValue * makerRate;
    const takerFee = tradeValue * takerRate;

    return {
      makerFeeAmount: makerFee.toFixed(18),
      takerFeeAmount: takerFee.toFixed(18),
      feeCoin: market.quoteCoin,
    };
  }

  /**
   * Returns the effective fee rate after applying overrides and discounts.
   */
  private resolveRate(
    baseRate: number,
    ctx: UserFeeContext,
    role: "maker" | "taker",
  ): number {
    let rate = role === "maker"
      ? (ctx.makerFeeOverride ?? baseRate)
      : (ctx.takerFeeOverride ?? baseRate);

    if (ctx.referralDiscount && ctx.referralDiscount > 0) {
      rate = rate * (1 - ctx.referralDiscount);
    }

    return Math.max(0, rate);
  }

  /**
   * For buy orders: fee is charged in quote coin from the received amount.
   * For sell orders: fee is charged in quote coin from proceeds.
   */
  getFeeCoin(market: MarketConfig): string {
    return market.quoteCoin;
  }
}

export const feeEngine = new FeeEngine();
