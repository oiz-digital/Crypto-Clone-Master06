import { UserLayout } from "@/components/layout/UserLayout";
import { useGetMarketOverview, useGetTrendingCoins, useListTickers } from "@workspace/api-client-react";
import { formatPrice, formatChange, formatVolume, getChangeClass } from "@/lib/format";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Shield, Zap, LineChart as ChartIcon, Clock, Coins, CheckCircle2, TrendingUp, TrendingDown, Activity, ActivitySquare } from "lucide-react";

export default function LandingPage() {
  const { data: overview, isLoading: loadingOverview } = useGetMarketOverview();
  const { data: trending, isLoading: loadingTrending } = useGetTrendingCoins();
  const { data: tickers, isLoading: loadingTickers } = useListTickers({ query: { refetchInterval: 5000 } });

  const topTickers = (tickers ?? []).slice(0, 12);
  const heroTickers = (tickers ?? []).slice(0, 15);

  const gainers = (trending as any)?.topGainers ?? [];
  const losers = (trending as any)?.topLosers ?? [];
  const trendingList = (trending as any)?.trending ?? [];

  return (
    <UserLayout>
      {/* Ticker Tape */}
      {heroTickers.length > 0 && (
        <div className="w-full border-b border-border/50 bg-background/50 backdrop-blur-md overflow-hidden whitespace-nowrap py-2 flex sticky top-16 z-40">
          <div className="flex gap-8 px-4 animate-marquee hover:[animation-play-state:paused]">
            {heroTickers.concat(heroTickers).map((t, i) => (
              <div key={`${t.symbol}-${i}`} className="flex items-center gap-2 font-mono text-sm cursor-pointer group">
                <span className="font-semibold text-muted-foreground group-hover:text-foreground transition-colors">{(t.symbol ?? "").replace("USDT", "")}</span>
                <span className="text-foreground">${formatPrice(t.lastPrice)}</span>
                <span className={getChangeClass(t.priceChangePercent)}>{formatChange(t.priceChangePercent)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-28 pb-32 lg:pt-40 lg:pb-40">
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="h-[50rem] w-[50rem] rounded-full bg-primary/10 blur-[100px] opacity-60 mix-blend-screen" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[30rem] w-[30rem] rounded-full bg-blue-600/10 blur-[80px] opacity-40 mix-blend-screen" />
        </div>
        
        <div className="container relative mx-auto px-4">
          <div className="max-w-4xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-4 py-1.5 text-xs font-mono text-primary mb-8 shadow-[0_0_15px_rgba(59,130,246,0.15)]">
              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
              Institutional Grade Execution
            </div>
            <h1 className="text-5xl md:text-7xl lg:text-8xl font-black tracking-tighter text-foreground leading-[1.1]">
              The Edge You Need <br/>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-primary to-blue-600">
                To Dominate Markets
              </span>
            </h1>
            <p className="mx-auto mt-8 max-w-2xl text-lg md:text-xl text-muted-foreground font-medium">
              A dense, clinical, and unapologetically fast trading terminal built for professionals. Microsecond latency, deep liquidity, zero fluff.
            </p>
            <div className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link href="/auth/register">
                <Button size="lg" className="h-14 px-8 text-lg w-full sm:w-auto font-bold bg-primary hover:bg-primary/90 shadow-[0_0_30px_rgba(59,130,246,0.3)]">
                  Open Terminal
                </Button>
              </Link>
              <Link href="/markets">
                <Button size="lg" variant="outline" className="h-14 px-8 text-lg w-full sm:w-auto font-bold border-border/50 bg-background/50 backdrop-blur hover:bg-muted/50">
                  Explore Markets
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Bar */}
      <section className="border-y border-border/50 bg-card/30 backdrop-blur-sm py-12 relative z-10">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4 divide-x divide-border/50">
            {[
              { label: "24H Volume", value: loadingOverview ? null : `$${formatVolume((overview as any)?.totalVolume24h)}` },
              { label: "Global Market Cap", value: loadingOverview ? null : `$${formatVolume((overview as any)?.totalMarketCap)}` },
              { label: "Active Pairs", value: loadingOverview ? null : String((overview as any)?.totalPairs ?? 0) },
              { label: "Latency", value: "< 2ms" },
            ].map(({ label, value }, i) => (
              <div key={label} className={`text-center ${i % 2 === 0 ? 'border-none md:border-solid' : 'border-none md:border-solid'}`}>
                <div className="text-xs font-mono font-medium text-muted-foreground uppercase tracking-wider">{label}</div>
                <div className="mt-2 text-3xl font-black tracking-tight font-mono text-foreground drop-shadow-sm">
                  {value == null ? <Skeleton className="h-8 w-24 mx-auto" /> : value}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Markets Preview Dense Table */}
      <section className="py-24 relative">
        <div className="container mx-auto px-4">
          <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Market Overview</h2>
              <p className="mt-2 text-muted-foreground text-sm">Real-time data across all spot pairs.</p>
            </div>
            <Link href="/markets">
              <Button variant="ghost" className="text-primary hover:text-primary/80 hover:bg-primary/10">View All Markets <ArrowRight className="ml-2 h-4 w-4" /></Button>
            </Link>
          </div>
          
          <div className="glass-card rounded-xl overflow-hidden shadow-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/20 text-muted-foreground text-xs uppercase font-semibold border-b border-border/50 font-mono tracking-wider">
                  <tr>
                    <th className="px-6 py-4 whitespace-nowrap">Asset</th>
                    <th className="px-6 py-4 whitespace-nowrap text-right">Last Price</th>
                    <th className="px-6 py-4 whitespace-nowrap text-right">24h Change</th>
                    <th className="px-6 py-4 whitespace-nowrap text-right hidden md:table-cell">24h High</th>
                    <th className="px-6 py-4 whitespace-nowrap text-right hidden md:table-cell">24h Low</th>
                    <th className="px-6 py-4 whitespace-nowrap text-right hidden lg:table-cell">Volume</th>
                    <th className="px-6 py-4 whitespace-nowrap text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {loadingTickers
                    ? Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i}><td colSpan={7} className="px-6 py-4"><Skeleton className="h-8 w-full" /></td></tr>
                    ))
                    : topTickers.map((t) => (
                      <tr key={t.symbol} className="hover:bg-muted/30 transition-colors group">
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-md bg-muted flex items-center justify-center text-xs font-bold text-foreground border border-border/50 shadow-inner">
                              {(t.symbol ?? "").replace("USDT", "").slice(0, 2)}
                            </div>
                            <div>
                              <div className="font-bold text-foreground group-hover:text-primary transition-colors">{(t.symbol ?? "").replace("USDT", "")}</div>
                              <div className="text-xs text-muted-foreground font-mono">USDT</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-3 text-right font-mono font-semibold">${formatPrice(t.lastPrice)}</td>
                        <td className={`px-6 py-3 text-right font-mono font-bold ${getChangeClass(t.priceChangePercent)}`}>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs ${parseFloat(t.priceChangePercent) >= 0 ? 'bg-emerald-500/10' : 'bg-red-500/10'}`}>
                            {formatChange(t.priceChangePercent)}
                          </span>
                        </td>
                        <td className="px-6 py-3 text-right text-muted-foreground font-mono hidden md:table-cell">${formatPrice(t.highPrice)}</td>
                        <td className="px-6 py-3 text-right text-muted-foreground font-mono hidden md:table-cell">${formatPrice(t.lowPrice)}</td>
                        <td className="px-6 py-3 text-right text-foreground font-mono hidden lg:table-cell">{formatVolume(t.volume)}</td>
                        <td className="px-6 py-3 text-right">
                          <Link href={`/trade/${t.symbol}`}>
                            <Button size="sm" variant="secondary" className="font-bold h-8 text-xs bg-muted hover:bg-primary hover:text-primary-foreground transition-all">
                              Trade
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    ))
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Dense Information Grids (Trending/Gainers/Losers) */}
      <section className="py-12 border-t border-border/50 bg-muted/5 relative">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            <div className="glass-card rounded-xl p-0 overflow-hidden flex flex-col h-full">
              <div className="p-4 border-b border-border/50 bg-muted/20 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
                <h3 className="font-bold text-sm tracking-wide uppercase">Top Gainers</h3>
              </div>
              <div className="p-2 flex-1">
                {loadingTrending
                  ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full mb-2" />)
                  : gainers.slice(0, 5).map((coin: any) => (
                    <Link key={coin.symbol} href={`/trade/${coin.symbol}`} className="flex justify-between items-center hover:bg-muted/40 p-3 rounded-lg transition-colors group">
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground font-mono w-4">{1}</span>
                        <div>
                          <div className="font-bold text-sm group-hover:text-primary transition-colors">{(coin.symbol ?? "").replace("USDT", "")}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-mono font-semibold">${formatPrice(coin.lastPrice)}</div>
                        <div className="text-emerald-400 text-xs font-mono font-bold">+{formatChange(coin.priceChangePercent)}</div>
                      </div>
                    </Link>
                  ))
                }
              </div>
            </div>

            <div className="glass-card rounded-xl p-0 overflow-hidden flex flex-col h-full">
              <div className="p-4 border-b border-border/50 bg-muted/20 flex items-center gap-2">
                <ActivitySquare className="h-4 w-4 text-primary" />
                <h3 className="font-bold text-sm tracking-wide uppercase">Volume Leaders</h3>
              </div>
              <div className="p-2 flex-1">
                {loadingTrending
                  ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full mb-2" />)
                  : trendingList.slice(0, 5).map((coin: any, index: number) => (
                    <Link key={coin.symbol} href={`/trade/${coin.symbol}`} className="flex justify-between items-center hover:bg-muted/40 p-3 rounded-lg transition-colors group">
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground font-mono w-4">{index + 1}</span>
                        <div>
                          <div className="font-bold text-sm group-hover:text-primary transition-colors">{(coin.symbol ?? "").replace("USDT", "")}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-mono font-semibold">${formatPrice(coin.lastPrice)}</div>
                        <div className="text-xs text-muted-foreground font-mono">{formatVolume(coin.volume)}</div>
                      </div>
                    </Link>
                  ))
                }
              </div>
            </div>

            <div className="glass-card rounded-xl p-0 overflow-hidden flex flex-col h-full">
              <div className="p-4 border-b border-border/50 bg-muted/20 flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-red-400" />
                <h3 className="font-bold text-sm tracking-wide uppercase">Top Losers</h3>
              </div>
              <div className="p-2 flex-1">
                {loadingTrending
                  ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full mb-2" />)
                  : losers.slice(0, 5).map((coin: any) => (
                    <Link key={coin.symbol} href={`/trade/${coin.symbol}`} className="flex justify-between items-center hover:bg-muted/40 p-3 rounded-lg transition-colors group">
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground font-mono w-4">{1}</span>
                        <div>
                          <div className="font-bold text-sm group-hover:text-primary transition-colors">{(coin.symbol ?? "").replace("USDT", "")}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-mono font-semibold">${formatPrice(coin.lastPrice)}</div>
                        <div className="text-red-400 text-xs font-mono font-bold">{formatChange(coin.priceChangePercent)}</div>
                      </div>
                    </Link>
                  ))
                }
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* Terminal Features */}
      <section className="py-32">
        <div className="container mx-auto px-4">
          <div className="mb-16 text-center max-w-3xl mx-auto">
            <h2 className="text-4xl font-black tracking-tight mb-4">Built for the demanding.</h2>
            <p className="text-lg text-muted-foreground">
              We stripped away the noise to give you a clinical, uncompromising trading environment.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <FeatureCard icon={Activity} title="Microsecond Matching" desc="C++ core engine delivering 2.5M orders/sec with deterministic sub-2ms latency." />
            <FeatureCard icon={Shield} title="Cold Storage Mastery" desc="100% of user assets held in air-gapped cold storage. HSM-backed withdrawal flows." />
            <FeatureCard icon={ChartIcon} title="Advanced Order Types" desc="TWAP, VWAP, Iceberg, Post-only, and complex algorithmic execution strategies." />
            <FeatureCard icon={Zap} title="Direct Market Access" desc="Colocated API access for high-frequency trading firms. FIX & WebSocket feeds." />
            <FeatureCard icon={Coins} title="Deep Liquidity" desc="Aggregated order books ensuring minimal slippage even on multi-million dollar block trades." />
            <FeatureCard icon={CheckCircle2} title="Pro Analytics" desc="Built-in portfolio tracking, PnL analysis, and tax export capabilities." />
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-32 border-t border-border/50 relative overflow-hidden">
        <div className="absolute inset-0 bg-primary/5" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[40rem] w-[40rem] rounded-full bg-primary/10 blur-[100px] pointer-events-none" />
        
        <div className="container relative mx-auto px-4 text-center max-w-3xl">
          <h2 className="text-5xl font-black tracking-tight mb-6">Stop playing around. <br/> Start trading.</h2>
          <p className="text-xl mb-10 text-muted-foreground">
            Join the professionals who demand more from their exchange.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link href="/auth/register">
              <Button size="lg" className="h-14 px-10 text-lg font-bold w-full sm:w-auto shadow-lg shadow-primary/25 hover:shadow-primary/40 transition-all">
                Create Account
              </Button>
            </Link>
            <Link href="/auth/login">
              <Button size="lg" variant="outline" className="h-14 px-10 text-lg font-bold w-full sm:w-auto bg-background/50 backdrop-blur">
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </UserLayout>
  );
}

function FeatureCard({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="glass-card p-8 rounded-2xl flex flex-col items-start hover:bg-muted/20 transition-colors group">
      <div className="h-12 w-12 rounded-xl bg-muted flex items-center justify-center text-primary mb-6 border border-border/50 group-hover:scale-110 transition-transform shadow-inner">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-xl font-bold mb-3 tracking-tight">{title}</h3>
      <p className="text-muted-foreground leading-relaxed text-sm">{desc}</p>
    </div>
  );
}
