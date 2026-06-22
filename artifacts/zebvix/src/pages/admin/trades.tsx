import { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { useAdminListTrades } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, formatDate } from "@/lib/format";
import { Search, ArrowLeftRight } from "lucide-react";

export default function AdminTrades() {
  const [symbol, setSymbol] = useState("");

  const { data: tradesData, isLoading } = useAdminListTrades({ symbol: symbol || undefined, limit: 100 });

  const trades = (tradesData as any)?.data ?? (Array.isArray(tradesData) ? tradesData : []);
  const total = (tradesData as any)?.total ?? trades.length;

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <ArrowLeftRight className="h-5 w-5 text-primary" /> Trades
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">All executed trades on the platform</p>
          </div>
          {total > 0 && (
            <div className="px-2.5 py-1 rounded-full bg-muted border border-border/50 text-xs font-bold text-muted-foreground">
              {total.toLocaleString()} trades
            </div>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Filter by symbol..."
            value={symbol}
            onChange={e => setSymbol(e.target.value)}
            className="pl-9 h-9 text-sm bg-muted/40 border-border/50 focus:border-primary"
          />
        </div>

        <Card className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">Date</th>
                  <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Maker ID</th>
                  <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Taker ID</th>
                  <th className="px-5 py-3 text-left font-semibold">Pair</th>
                  <th className="px-5 py-3 text-left font-semibold">Side</th>
                  <th className="px-5 py-3 text-right font-semibold">Price</th>
                  <th className="px-5 py-3 text-right font-semibold">Amount</th>
                  <th className="px-5 py-3 text-right font-semibold">Total (USDT)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}><td colSpan={8} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                  ))
                ) : trades.length === 0 ? (
                  <tr><td colSpan={8} className="py-12 text-center text-sm text-muted-foreground">No trades found</td></tr>
                ) : trades.map((t: any) => (
                  <tr key={t.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(t.executedAt).split(",")[0]}</td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground hidden sm:table-cell">{t.makerOrderId?.split("-")[0]}…</td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground hidden sm:table-cell">{t.takerOrderId?.split("-")[0]}…</td>
                    <td className="px-5 py-3 font-bold font-mono text-xs">{t.symbol}</td>
                    <td className={`px-5 py-3 font-bold text-xs ${t.side === "BUY" || t.side === "buy" ? "text-emerald-400" : "text-red-400"}`}>
                      {t.side}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs">${formatPrice(t.price)}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs">{t.amount}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold">
                      ${formatPrice(parseFloat(t.price ?? "0") * parseFloat(t.amount ?? "0"))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AdminLayout>
  );
}
