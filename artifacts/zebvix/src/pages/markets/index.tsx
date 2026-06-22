import { useState } from "react";
import { UserLayout } from "@/components/layout/UserLayout";
import { useListTickers } from "@workspace/api-client-react";
import { formatPrice, formatChange, formatVolume, getChangeClass } from "@/lib/format";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, TrendingUp, TrendingDown, ArrowUpDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

type SortKey = "symbol" | "lastPrice" | "priceChangePercent" | "highPrice" | "lowPrice" | "volume";
type Tab = "all" | "gainers" | "losers";

export default function MarketsPage() {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "volume", direction: "desc" });

  const { data: tickersResponse, isLoading } = useListTickers({ query: { refetchInterval: 5000 } });

  let tickers = Array.isArray(tickersResponse) ? tickersResponse : [];

  if (search) {
    const s = search.toLowerCase();
    tickers = tickers.filter(t => t.symbol.toLowerCase().includes(s));
  }
  if (tab === "gainers") tickers = tickers.filter(t => parseFloat(t.priceChangePercent ?? "0") > 0);
  if (tab === "losers") tickers = tickers.filter(t => parseFloat(t.priceChangePercent ?? "0") < 0);

  tickers = [...tickers].sort((a: any, b: any) => {
    let valA = a[sortConfig.key];
    let valB = b[sortConfig.key];
    if (typeof valA === "string" && !isNaN(parseFloat(valA))) valA = parseFloat(valA);
    if (typeof valB === "string" && !isNaN(parseFloat(valB))) valB = parseFloat(valB);
    if (valA < valB) return sortConfig.direction === "asc" ? -1 : 1;
    if (valA > valB) return sortConfig.direction === "asc" ? 1 : -1;
    return 0;
  });

  const handleSort = (key: SortKey) => {
    setSortConfig(prev => ({ key, direction: prev.key === key && prev.direction === "desc" ? "asc" : "desc" }));
  };

  const SortIcon = ({ k }: { k: SortKey }) => {
    if (sortConfig.key !== k) return <ArrowUpDown className="h-3 w-3 text-muted-foreground/40 ml-1 inline" />;
    return <span className="ml-1 text-primary text-xs inline">{sortConfig.direction === "asc" ? "↑" : "↓"}</span>;
  };

  const tabs: { key: Tab; label: string; icon?: any }[] = [
    { key: "all", label: "All Markets" },
    { key: "gainers", label: "Gainers", icon: TrendingUp },
    { key: "losers", label: "Losers", icon: TrendingDown },
  ];

  return (
    <UserLayout>
      {/* Header */}
      <div className="border-b border-border/50 bg-card/20">
        <div className="container mx-auto px-4 py-10">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-black tracking-tight">Markets</h1>
            <p className="text-muted-foreground mt-2 text-sm">
              Real-time prices and market data. {isLoading ? "Loading..." : `${tickers.length} pairs available.`}
            </p>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        {/* Filters */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/50 border border-border/50">
            {tabs.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                  tab === key
                    ? "bg-background border border-border/50 text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search symbol..."
              className="pl-9 h-9 bg-muted/40 border-border/50 focus:border-primary transition-colors text-sm"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Table */}
        <div className="glass-card rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/20 text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50">
                <tr>
                  <th className="px-5 py-3.5 font-semibold cursor-pointer select-none hover:text-foreground transition-colors" onClick={() => handleSort("symbol")}>
                    Asset <SortIcon k="symbol" />
                  </th>
                  <th className="px-5 py-3.5 font-semibold cursor-pointer select-none text-right hover:text-foreground transition-colors" onClick={() => handleSort("lastPrice")}>
                    Price <SortIcon k="lastPrice" />
                  </th>
                  <th className="px-5 py-3.5 font-semibold cursor-pointer select-none text-right hover:text-foreground transition-colors" onClick={() => handleSort("priceChangePercent")}>
                    24h Change <SortIcon k="priceChangePercent" />
                  </th>
                  <th className="px-5 py-3.5 font-semibold cursor-pointer select-none text-right hidden md:table-cell hover:text-foreground transition-colors" onClick={() => handleSort("highPrice")}>
                    24h High <SortIcon k="highPrice" />
                  </th>
                  <th className="px-5 py-3.5 font-semibold cursor-pointer select-none text-right hidden md:table-cell hover:text-foreground transition-colors" onClick={() => handleSort("lowPrice")}>
                    24h Low <SortIcon k="lowPrice" />
                  </th>
                  <th className="px-5 py-3.5 font-semibold cursor-pointer select-none text-right hidden lg:table-cell hover:text-foreground transition-colors" onClick={() => handleSort("volume")}>
                    Volume <SortIcon k="volume" />
                  </th>
                  <th className="px-5 py-3.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading
                  ? Array.from({ length: 12 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={7} className="px-5 py-3.5"><Skeleton className="h-7 w-full" /></td>
                    </tr>
                  ))
                  : tickers.length === 0
                    ? (
                      <tr>
                        <td colSpan={7} className="py-16 text-center text-sm text-muted-foreground">
                          No markets found matching your criteria.
                        </td>
                      </tr>
                    )
                    : tickers.map(t => {
                      const change = parseFloat(t.priceChangePercent ?? "0");
                      return (
                        <tr key={t.symbol} className="hover:bg-muted/20 transition-colors group">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="h-8 w-8 rounded-lg bg-muted border border-border/50 flex items-center justify-center text-[11px] font-bold text-foreground shrink-0">
                                {t.symbol.replace("USDT", "").slice(0, 2)}
                              </div>
                              <div>
                                <div className="font-bold text-sm group-hover:text-primary transition-colors">
                                  {t.symbol.replace("USDT", "")}
                                </div>
                                <div className="text-[10px] text-muted-foreground font-mono">USDT</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono font-semibold text-sm">
                            ${formatPrice(t.lastPrice, t.lastPrice < 1 ? 4 : 2)}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold font-mono ${change >= 0 ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
                              {change >= 0 ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
                              {formatChange(t.priceChangePercent)}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right text-xs text-muted-foreground font-mono hidden md:table-cell">
                            ${formatPrice(t.highPrice)}
                          </td>
                          <td className="px-5 py-3.5 text-right text-xs text-muted-foreground font-mono hidden md:table-cell">
                            ${formatPrice(t.lowPrice)}
                          </td>
                          <td className="px-5 py-3.5 text-right text-xs text-muted-foreground font-mono hidden lg:table-cell">
                            {formatVolume(t.volume)}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <Link href={`/trade/${t.symbol}`}>
                              <Button size="sm" variant="secondary"
                                className="h-7 px-3 text-xs font-bold opacity-0 group-hover:opacity-100 transition-all hover:bg-primary hover:text-primary-foreground">
                                Trade
                              </Button>
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        </div>

        {!isLoading && tickers.length > 0 && (
          <p className="text-xs text-muted-foreground text-center mt-4">
            Showing {tickers.length} pair{tickers.length !== 1 ? "s" : ""}
          </p>
        )}
      </div>
    </UserLayout>
  );
}
