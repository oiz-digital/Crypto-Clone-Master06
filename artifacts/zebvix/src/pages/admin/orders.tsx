import { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { useAdminListOrders } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, formatDate } from "@/lib/format";
import { Search, ClipboardList } from "lucide-react";

export default function AdminOrders() {
  const [symbol, setSymbol] = useState("");
  const [status, setStatus] = useState("all");

  const { data: ordersData, isLoading } = useAdminListOrders({
    symbol: symbol || undefined,
    status: status !== "all" ? status as any : undefined,
    limit: 100,
  });

  const orders = (ordersData as any)?.data ?? (Array.isArray(ordersData) ? ordersData : []);
  const total = (ordersData as any)?.total ?? orders.length;

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-primary" /> Orders
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">View all orders across the platform</p>
          </div>
          {total > 0 && (
            <div className="px-2.5 py-1 rounded-full bg-muted border border-border/50 text-xs font-bold text-muted-foreground">
              {total.toLocaleString()} orders
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-center">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Filter by symbol..."
              value={symbol}
              onChange={e => setSymbol(e.target.value)}
              className="pl-9 h-9 text-sm bg-muted/40 border-border/50 focus:border-primary"
            />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-sm bg-muted/40 border-border/50">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="OPEN">Open</SelectItem>
              <SelectItem value="FILLED">Filled</SelectItem>
              <SelectItem value="CANCELED">Canceled</SelectItem>
              <SelectItem value="REJECTED">Rejected</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Card className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">Date</th>
                  <th className="px-5 py-3 text-left font-semibold">User</th>
                  <th className="px-5 py-3 text-left font-semibold">Pair</th>
                  <th className="px-5 py-3 text-left font-semibold">Side/Type</th>
                  <th className="px-5 py-3 text-right font-semibold">Price</th>
                  <th className="px-5 py-3 text-right font-semibold hidden sm:table-cell">Amount</th>
                  <th className="px-5 py-3 text-right font-semibold hidden md:table-cell">Filled</th>
                  <th className="px-5 py-3 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}><td colSpan={8} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                  ))
                ) : orders.length === 0 ? (
                  <tr><td colSpan={8} className="py-12 text-center text-sm text-muted-foreground">No orders found</td></tr>
                ) : orders.map((o: any) => (
                  <tr key={o.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(o.createdAt).split(",")[0]}</td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{o.userId?.split("-")[0]}…</td>
                    <td className="px-5 py-3 font-bold font-mono text-xs">{o.symbol}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-xs font-bold ${o.side === "BUY" || o.side === "buy" ? "text-emerald-400" : "text-red-400"}`}>
                          {o.side}
                        </span>
                        <span className="text-[10px] text-muted-foreground uppercase">{o.type}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs">${formatPrice(o.price)}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs hidden sm:table-cell">{o.amount}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs hidden md:table-cell">{o.filledAmount ?? "-"}</td>
                    <td className="px-5 py-3 text-right">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        o.status === "FILLED" || o.status === "filled" ? "bg-emerald-500/10 text-emerald-400" :
                        o.status === "OPEN" || o.status === "open" ? "bg-primary/10 text-primary" :
                        o.status === "CANCELED" || o.status === "cancelled" ? "bg-red-500/10 text-red-400/70" :
                        "bg-muted text-muted-foreground"
                      }`}>
                        {o.status}
                      </span>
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
