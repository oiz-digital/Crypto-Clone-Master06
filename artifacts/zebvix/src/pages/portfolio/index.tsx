import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useGetPortfolio } from "@workspace/api-client-react";
import { formatPrice, formatChange, getChangeClass } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { TrendingUp, TrendingDown, ArrowRight, CandlestickChart } from "lucide-react";

const CHART_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#f43f5e", "#84cc16"];

const CustomPieTooltip = ({ active, payload }: any) => {
  if (active && payload?.[0]) {
    return (
      <div className="bg-card border border-border/50 rounded-lg px-3 py-2 text-xs shadow-lg">
        <p className="font-bold">{payload[0].name}</p>
        <p className="font-mono text-muted-foreground">${formatPrice(payload[0].value)}</p>
      </div>
    );
  }
  return null;
};

export default function PortfolioPage() {
  const { data: portfolio, isLoading } = useGetPortfolio();

  const assets = portfolio?.assets || [];
  const totalValue = parseFloat(portfolio?.totalValue ?? "0");
  const totalPnl = parseFloat(portfolio?.totalPnl ?? "0");
  const isPositive = totalPnl >= 0;
  const chartData = assets.filter(a => parseFloat(a.valueUsdt) > 0).map(a => ({
    name: a.coin,
    value: parseFloat(a.valueUsdt),
  }));

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight">Portfolio</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Track your investment performance</p>
          </div>
          <Link href="/trade/BTCUSDT">
            <Button size="sm" className="font-bold gap-2 shadow-lg shadow-primary/20">
              <CandlestickChart className="h-4 w-4" /> Trade
            </Button>
          </Link>
        </div>

        {/* Summary cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="glass-card overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent pointer-events-none" />
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Value</p>
              {isLoading
                ? <Skeleton className="h-10 w-36 mt-2" />
                : <div className="text-3xl font-black tracking-tighter mt-1">${formatPrice(totalValue)}</div>}
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total PnL</p>
              {isLoading ? <Skeleton className="h-10 w-28 mt-2" /> : (
                <div className={`text-3xl font-black tracking-tighter mt-1 ${isPositive ? "text-emerald-400" : "text-red-400"}`}>
                  {isPositive ? "+" : ""}{formatPrice(totalPnl)}
                </div>
              )}
              {!isLoading && (
                <div className={`flex items-center gap-1.5 mt-1 text-xs font-semibold ${isPositive ? "text-emerald-400" : "text-red-400"}`}>
                  {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {formatChange(portfolio?.totalPnlPercent)}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="p-5">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Positions</p>
              {isLoading
                ? <Skeleton className="h-10 w-16 mt-2" />
                : <div className="text-3xl font-black tracking-tighter mt-1">{assets.length}</div>}
              <p className="text-xs text-muted-foreground mt-1">open positions</p>
            </CardContent>
          </Card>
        </div>

        {/* Chart + Allocation */}
        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="glass-card lg:col-span-2">
            <CardHeader className="py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">Asset Allocation</CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              {isLoading ? (
                <div className="flex justify-center"><Skeleton className="h-48 w-48 rounded-full" /></div>
              ) : chartData.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No assets yet</div>
              ) : (
                <>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={chartData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={3} dataKey="value">
                          {chartData.map((_, index) => (
                            <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} strokeWidth={0} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomPieTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-3 space-y-2">
                    {chartData.map((entry, index) => (
                      <div key={entry.name} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <div className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />
                          <span className="font-bold">{entry.name}</span>
                        </div>
                        <span className="font-mono text-muted-foreground">
                          {totalValue > 0 ? ((entry.value / totalValue) * 100).toFixed(1) : 0}%
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card lg:col-span-3">
            <CardHeader className="flex flex-row items-center justify-between py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">Positions</CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                  <tr>
                    <th className="px-5 py-3 text-left font-semibold">Asset</th>
                    <th className="px-5 py-3 text-right font-semibold hidden sm:table-cell">Avg Buy</th>
                    <th className="px-5 py-3 text-right font-semibold">Current</th>
                    <th className="px-5 py-3 text-right font-semibold">Value</th>
                    <th className="px-5 py-3 text-right font-semibold">PnL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}><td colSpan={5} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                    ))
                  ) : assets.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center">
                        <p className="text-sm text-muted-foreground">No positions yet.</p>
                        <Link href="/trade/BTCUSDT">
                          <Button variant="outline" size="sm" className="mt-3 gap-1 text-xs">Start trading <ArrowRight className="h-3 w-3" /></Button>
                        </Link>
                      </td>
                    </tr>
                  ) : assets.map(a => {
                    const pnl = parseFloat(a.pnl ?? "0");
                    const pnlPct = parseFloat(a.pnlPercent ?? "0");
                    return (
                      <tr key={a.coin} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-7 w-7 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center text-[10px] font-bold text-primary">
                              {a.coin[0]}
                            </div>
                            <div>
                              <div className="text-xs font-bold">{a.coin}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">{a.amount}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-muted-foreground hidden sm:table-cell">${formatPrice(a.avgBuyPrice)}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs">${formatPrice(a.currentPrice)}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs font-semibold">${formatPrice(a.valueUsdt)}</td>
                        <td className="px-5 py-3 text-right">
                          <div className={`text-xs font-bold font-mono ${pnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {pnl >= 0 ? "+" : ""}{formatPrice(pnl)}
                          </div>
                          <div className={`text-[10px] font-mono ${pnl >= 0 ? "text-emerald-400/70" : "text-red-400/70"}`}>
                            {formatChange(pnlPct.toString())}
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
      </div>
    </DashboardLayout>
  );
}
