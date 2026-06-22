import { AdminLayout } from "@/components/layout/AdminLayout";
import { useGetAdminAnalytics } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, formatVolume } from "@/lib/format";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, AreaChart, Area } from "recharts";
import { TrendingUp, DollarSign, BarChart3 } from "lucide-react";

const ChartTooltipStyle = {
  backgroundColor: "hsl(var(--card))",
  borderColor: "hsl(var(--border))",
  borderRadius: "8px",
  fontSize: "11px",
};

export default function AdminAnalytics() {
  const { data: analytics, isLoading } = useGetAdminAnalytics();

  const revData = (analytics?.revenueHistory ?? []).map((d: any) => ({
    ...d,
    date: typeof d.date === "string" ? d.date.slice(5) : d.date,
  }));
  const volData = (analytics?.volumeHistory ?? []).map((d: any) => ({
    ...d,
    date: typeof d.date === "string" ? d.date.slice(5) : d.date,
  }));
  const topPairs = analytics?.topPairs ?? [];

  const totalRevenue = revData.reduce((acc: number, d: any) => acc + (parseFloat(d.revenue) || 0), 0);
  const totalVolume = volData.reduce((acc: number, d: any) => acc + (parseFloat(d.volume) || 0), 0);

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-xl font-black tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Platform performance and revenue metrics</p>
        </div>

        {/* Summary cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="glass-card">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">30d Revenue</p>
                <div className="h-8 w-8 rounded-lg bg-primary/15 flex items-center justify-center">
                  <DollarSign className="h-4 w-4 text-primary" />
                </div>
              </div>
              {isLoading ? <Skeleton className="h-8 w-28" /> : (
                <div className="text-2xl font-black tracking-tight text-primary">${formatVolume(totalRevenue)}</div>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">30d Volume</p>
                <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center">
                  <BarChart3 className="h-4 w-4 text-muted-foreground" />
                </div>
              </div>
              {isLoading ? <Skeleton className="h-8 w-28" /> : (
                <div className="text-2xl font-black tracking-tight">${formatVolume(totalVolume)}</div>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Pairs</p>
                <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center">
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </div>
              </div>
              {isLoading ? <Skeleton className="h-8 w-16" /> : (
                <div className="text-2xl font-black tracking-tight">{topPairs.length}</div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Charts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="glass-card">
            <CardHeader className="py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">Revenue — 30 Days</CardTitle>
              <CardDescription className="text-xs">Daily commission revenue in USDT</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-5">
              <div className="h-[260px]">
                {isLoading ? <Skeleton className="h-full w-full" /> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={revData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                      <defs>
                        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.5} vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={v => `$${v}`} width={45} />
                      <Tooltip contentStyle={ChartTooltipStyle} formatter={(v: number) => [`$${formatPrice(v)}`, "Revenue"]} />
                      <Area type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#revGrad)" dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader className="py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">Volume — 30 Days</CardTitle>
              <CardDescription className="text-xs">Daily trading volume in USDT</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-5">
              <div className="h-[260px]">
                {isLoading ? <Skeleton className="h-full w-full" /> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={volData} barCategoryGap="30%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.5} vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={v => formatVolume(v)} width={50} />
                      <Tooltip contentStyle={ChartTooltipStyle} formatter={(v: number) => [`$${formatVolume(v)}`, "Volume"]} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
                      <Bar dataKey="volume" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} opacity={0.85} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Top pairs */}
        <Card className="glass-card">
          <CardHeader className="py-4 px-5 border-b border-border/50">
            <CardTitle className="text-sm font-bold">Top Trading Pairs (24h)</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">#</th>
                  <th className="px-5 py-3 text-left font-semibold">Pair</th>
                  <th className="px-5 py-3 text-right font-semibold">Volume (USDT)</th>
                  <th className="px-5 py-3 text-right font-semibold">Trade Count</th>
                  <th className="px-5 py-3 text-right font-semibold">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}><td colSpan={5} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                  ))
                ) : topPairs.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-sm text-muted-foreground">No data available</td></tr>
                ) : topPairs.map((p: any, index: number) => {
                  const totalVol = topPairs.reduce((acc: number, tp: any) => acc + parseFloat(tp.volume || 0), 0);
                  const share = totalVol > 0 ? (parseFloat(p.volume) / totalVol * 100).toFixed(1) : "0.0";
                  return (
                    <tr key={p.symbol} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3 text-xs text-muted-foreground font-mono">{index + 1}</td>
                      <td className="px-5 py-3 font-bold text-sm">{p.symbol}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">${formatPrice(p.volume)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{(p.tradesCount ?? p.trades_count ?? 0).toLocaleString()}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="h-1.5 w-16 rounded-full bg-muted overflow-hidden">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                          </div>
                          <span className="text-xs font-mono text-muted-foreground w-10 text-right">{share}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AdminLayout>
  );
}
