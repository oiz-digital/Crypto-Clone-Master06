/**
 * In-memory settings cache with 5-second TTL.
 * All parts of the app read settings through this cache.
 * Admin PATCHes call invalidate() so next access reloads from DB.
 */
import { db } from "@workspace/db";
import { exchangeSettingsTable } from "@workspace/db/schema";
import type { ExchangeSettings } from "@workspace/db/schema";
import { logger } from "./logger";

const TTL_MS = 5_000;

class SettingsCache {
  private data: ExchangeSettings | null = null;
  private loadedAt = 0;
  private loading: Promise<ExchangeSettings> | null = null;

  async get(): Promise<ExchangeSettings> {
    if (this.data && Date.now() - this.loadedAt < TTL_MS) return this.data;
    if (this.loading) return this.loading;
    this.loading = this.reload();
    try {
      this.data = await this.loading;
      this.loadedAt = Date.now();
      return this.data;
    } finally {
      this.loading = null;
    }
  }

  private async reload(): Promise<ExchangeSettings> {
    const rows = await db.select().from(exchangeSettingsTable).limit(1);
    if (rows[0]) return rows[0];
    const [inserted] = await db.insert(exchangeSettingsTable).values({}).returning();
    if (!inserted) throw new Error("Failed to initialize exchange settings");
    logger.info("Exchange settings row created with defaults");
    return inserted;
  }

  /** Force immediate reload on next access */
  invalidate(): void {
    this.loadedAt = 0;
  }

  /** Convenience helpers */
  async isEnabled(flag: keyof Pick<ExchangeSettings,
    | "maintenanceMode" | "registrationEnabled" | "loginEnabled" | "tradingEnabled"
    | "depositEnabled" | "withdrawalEnabled" | "kycEnabled" | "referralEnabled"
    | "earnEnabled" | "aiTradingEnabled" | "futuresEnabled" | "marginEnabled" | "copyTradingEnabled"
  >): Promise<boolean> {
    const s = await this.get();
    return s[flag] as boolean;
  }

  async getMatchingConfig() {
    const s = await this.get();
    return s.matchingConfig as NonNullable<typeof s.matchingConfig>;
  }

  async getFeeConfig() {
    const s = await this.get();
    return s.feeConfig as NonNullable<typeof s.feeConfig>;
  }

  async getRiskConfig() {
    const s = await this.get();
    return s.riskConfig as NonNullable<typeof s.riskConfig>;
  }

  async getWalletConfig() {
    const s = await this.get();
    return s.walletConfig as NonNullable<typeof s.walletConfig>;
  }

  async getWsConfig() {
    const s = await this.get();
    return s.wsConfig as NonNullable<typeof s.wsConfig>;
  }

  async getSmtpConfig() {
    const s = await this.get();
    return s.smtpConfig;
  }
}

export const settingsCache = new SettingsCache();
