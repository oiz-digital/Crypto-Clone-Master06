import { db } from "@workspace/db";
import {
  coinsTable, tradingPairsTable, tickersTable, usersTable,
  walletsTable, exchangeSettingsTable, publicTradesTable,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import crypto from "crypto";

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function generateReferralCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

const COINS = [
  { symbol: "BTC", name: "Bitcoin", isBase: true, isQuote: false },
  { symbol: "ETH", name: "Ethereum", isBase: true, isQuote: false },
  { symbol: "BNB", name: "BNB", isBase: true, isQuote: false },
  { symbol: "SOL", name: "Solana", isBase: true, isQuote: false },
  { symbol: "ADA", name: "Cardano", isBase: true, isQuote: false },
  { symbol: "XRP", name: "XRP", isBase: true, isQuote: false },
  { symbol: "DOGE", name: "Dogecoin", isBase: true, isQuote: false },
  { symbol: "AVAX", name: "Avalanche", isBase: true, isQuote: false },
  { symbol: "MATIC", name: "Polygon", isBase: true, isQuote: false },
  { symbol: "DOT", name: "Polkadot", isBase: true, isQuote: false },
  { symbol: "LTC", name: "Litecoin", isBase: true, isQuote: false },
  { symbol: "LINK", name: "Chainlink", isBase: true, isQuote: false },
  { symbol: "UNI", name: "Uniswap", isBase: true, isQuote: false },
  { symbol: "ATOM", name: "Cosmos", isBase: true, isQuote: false },
  { symbol: "TRX", name: "TRON", isBase: true, isQuote: false },
  { symbol: "USDT", name: "Tether", isBase: false, isQuote: true },
  { symbol: "USDC", name: "USD Coin", isBase: false, isQuote: true },
];

const TICKER_SEEDS: Record<string, { price: number; change: number; volume: number }> = {
  BTCUSDT: { price: 67842.50, change: 2.14, volume: 48523.12 },
  ETHUSDT: { price: 3521.80, change: 3.82, volume: 182341.55 },
  BNBUSDT: { price: 612.45, change: -0.87, volume: 312054.10 },
  SOLUSDT: { price: 178.32, change: 5.21, volume: 1245320.80 },
  ADAUSDT: { price: 0.4821, change: 1.45, volume: 4521830.20 },
  XRPUSDT: { price: 0.6234, change: -1.23, volume: 8234521.40 },
  DOGEUSDT: { price: 0.1623, change: 4.56, volume: 18234521.30 },
  AVAXUSDT: { price: 39.82, change: 2.98, volume: 823451.20 },
  MATICUSDT: { price: 0.7821, change: -0.54, volume: 3823451.10 },
  DOTUSDT: { price: 7.821, change: 1.89, volume: 912345.60 },
  LTCUSDT: { price: 89.42, change: 0.72, volume: 234512.30 },
  LINKUSDT: { price: 18.94, change: 3.21, volume: 512341.20 },
  UNIUSDT: { price: 11.23, change: -1.87, volume: 342512.10 },
  ATOMUSDT: { price: 9.821, change: 2.34, volume: 234512.80 },
  TRXUSDT: { price: 0.1312, change: -0.89, volume: 12345210.50 },
};

async function main() {
  console.log("Starting seed...");

  // Upsert coins
  for (const coin of COINS) {
    await db.insert(coinsTable).values({
      symbol: coin.symbol,
      name: coin.name,
      isBase: coin.isBase,
      isQuote: coin.isQuote,
    }).onConflictDoNothing();
  }
  console.log(`Seeded ${COINS.length} coins`);

  // Create trading pairs and tickers
  const basePairs = COINS.filter(c => c.isBase);
  for (const base of basePairs) {
    const symbol = `${base.symbol}USDT`;
    await db.insert(tradingPairsTable).values({
      symbol,
      baseCoin: base.symbol,
      quoteCoin: "USDT",
      minOrderSize: "0.001",
      maxOrderSize: "1000000",
      tickSize: base.symbol === "BTC" ? "0.01" : "0.0001",
      stepSize: "0.001",
      takerFee: "0.001",
      makerFee: "0.001",
    }).onConflictDoNothing();

    const seed = TICKER_SEEDS[symbol];
    if (seed) {
      const priceChange = seed.price * (seed.change / 100);
      const openPrice = seed.price - priceChange;
      await db.insert(tickersTable).values({
        symbol,
        lastPrice: seed.price.toString(),
        priceChange: priceChange.toFixed(2),
        priceChangePercent: seed.change.toFixed(2),
        highPrice: (seed.price * 1.05).toFixed(2),
        lowPrice: (seed.price * 0.95).toFixed(2),
        volume: seed.volume.toFixed(2),
        quoteVolume: (seed.volume * seed.price).toFixed(2),
        bidPrice: (seed.price - seed.price * 0.0001).toFixed(2),
        askPrice: (seed.price + seed.price * 0.0001).toFixed(2),
        openPrice: openPrice.toFixed(2),
        closePrice: seed.price.toString(),
      }).onConflictDoNothing();

      // Add some public trades
      for (let i = 0; i < 20; i++) {
        const tradePrice = seed.price * (1 + (Math.random() - 0.5) * 0.002);
        const qty = Math.random() * 2;
        await db.insert(publicTradesTable).values({
          symbol,
          price: tradePrice.toFixed(2),
          quantity: qty.toFixed(4),
          side: Math.random() > 0.5 ? "buy" : "sell",
          executedAt: new Date(Date.now() - Math.random() * 3600000),
        });
      }
    }
  }
  console.log("Seeded trading pairs and tickers");

  // Seed exchange settings
  await db.insert(exchangeSettingsTable).values({
    exchangeName: "Zebvix Exchange",
    maintenanceMode: false,
    registrationEnabled: true,
    tradingEnabled: true,
    defaultMakerFee: "0.001",
    defaultTakerFee: "0.001",
    supportEmail: "support@zebvix.com",
    referralEnabled: true,
    referralRewardPercent: "10",
  }).onConflictDoNothing();
  console.log("Seeded exchange settings");

  // Seed admin user
  const adminEmail = "admin@zebvix.com";
  const [existingAdmin] = await db.select().from(usersTable).where(eq(usersTable.email, adminEmail)).limit(1);
  if (!existingAdmin) {
    const passwordHash = await hashPassword("Admin@123456");
    const [adminUser] = await db.insert(usersTable).values({
      email: adminEmail,
      passwordHash,
      firstName: "Admin",
      lastName: "Zebvix",
      role: "admin",
      status: "active",
      kycStatus: "approved",
      referralCode: generateReferralCode(),
    }).returning();

    await db.insert(walletsTable).values([
      { userId: adminUser.id, coin: "USDT", walletType: "spot", available: "100000" },
      { userId: adminUser.id, coin: "BTC", walletType: "spot", available: "10" },
      { userId: adminUser.id, coin: "ETH", walletType: "spot", available: "100" },
    ]);
    console.log("Seeded admin user: admin@zebvix.com / Admin@123456");
  } else {
    console.log("Admin user already exists");
  }

  // Seed test user
  const testEmail = "demo@zebvix.com";
  const [existingTest] = await db.select().from(usersTable).where(eq(usersTable.email, testEmail)).limit(1);
  if (!existingTest) {
    const passwordHash = await hashPassword("Demo@123456");
    const [testUser] = await db.insert(usersTable).values({
      email: testEmail,
      passwordHash,
      firstName: "Demo",
      lastName: "Trader",
      role: "user",
      status: "active",
      kycStatus: "approved",
      referralCode: generateReferralCode(),
    }).returning();

    await db.insert(walletsTable).values([
      { userId: testUser.id, coin: "USDT", walletType: "spot", available: "5000" },
      { userId: testUser.id, coin: "BTC", walletType: "spot", available: "0.15" },
      { userId: testUser.id, coin: "ETH", walletType: "spot", available: "2.5" },
      { userId: testUser.id, coin: "SOL", walletType: "spot", available: "50" },
    ]);
    console.log("Seeded demo user: demo@zebvix.com / Demo@123456");
  } else {
    console.log("Demo user already exists");
  }

  console.log("Seed complete!");
  process.exit(0);
}

main().catch(err => {
  console.error("Seed failed:", err);
  process.exit(1);
});
