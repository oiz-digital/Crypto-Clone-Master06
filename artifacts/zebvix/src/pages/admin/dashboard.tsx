import { AdminLayout } from "@/components/layout/AdminLayout";
import { useGetAdminDashboard } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, formatVolume, formatDate } from "@/lib/format";
import { Users, Activity, ShoppingCart, DollarSign, Database, TrendingUp, ArrowRight } from "lucide-react";
import { Link } from "wouter";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from "recharts";

function generateVolumeData() {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return days.map(day => ({
    day,
    volume: Math.floor(Math.random() * 8000000 + 2000000),
    trades: Math.floor(Math.random() * 5000 + 1000),
  }));
}

const volumeData = generateVolumeData();

const ChartTooltip = ({ active, payload, label }: any) => {
  if (active && payload?.[0]) {
    return (
      <div className="bg-card border border-border/50 rounded-lg px-3 py-2 text-xs shadow-lg">
        <p className="text-muted-foreground mb-1">{label}</p>
        <p className="font-mono font-semibold">${formatVolume(payload[0].value)}</p>
      </div>
    );
  }
  return null;
};

function StatCard({ title, value, icon: Icon, loading, trend, accent = false }: any) {
  return (
    <Card className={`glass-card overflow-hidden ${accent ? "border-primary/30" : ""}`}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</p>
          <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${accent ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
            <Icon className="h-4 w-4" />
          </div>
        </div>
        {loading
          ? <Skeleton className="h-8 w-24" />
          : <div className={`text-2xl font-black tracking-tight ${accent ? "text-primary" : ""}`}>{value ?? 0}</div>}
        {trend && <p className="text-xs text-emerald-400 mt-1">{trend}</p>}
      </CardContent>
    </Card>
  );
}

export default function AdminDashboard() {
  const { data: dashboard, isLoading } = useGetAdminDashboard();

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight">Admin Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Platform health at a glance</p>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard title="Total Users" value={dashboard?.totalUsers?.toLocaleString()} icon={Users} loading={isLoading} />
          <StatCard title="Active (24h)" value={dashboard?.activeUsers24h?.toLocaleString()} icon={Activity} loading={isLoading} trend="+12% vs yesterday" />
          <StatCard title="New Today" value={dashboard?.newUsersToday?.toLocaleString()} icon={Users} loading={isLoading} />
          <StatCard title="Open Orders" value={dashboard?.openOrders?.toLocaleString()} icon={ShoppingCart} loading={isLoading} />
          <StatCard title="Total Trades" value={dashboard?.totalTrades?.toLocaleString()} icon={Database} loading={isLoading} />
          <StatCard title="24h Volume" value={`$${formatVolume(dashboard?.volume24hUsdt)}`} icon={TrendingUp} loading={isLoading} accent />
          <StatCard title="24h Revenue" value={`$${formatPrice(dashboard?.revenue24hUsdt)}`} icon={DollarSign} loading={isLoading} accent />
          <StatCard title="Total Revenue" value={`$${formatVolume(dashboard?.totalRevenueUsdt)}`} icon={DollarSign} loading={isLoading} accent />
        </div>

        {/* Charts Row */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="glass-card">
            <CardHeader className="py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">7-Day Volume (USDT)</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-5">
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={volumeData} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.5} vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={v => `$${formatVolume(v)}`} width={55} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.3 }} />
                    <Bar dataKey="volume" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} opacity={0.9} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader className="py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">7-Day Trade Count</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-5">
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={volumeData}>
                    <defs>
                      <linearGradient id="tradesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.5} vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={40} />
                    <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "8px", fontSize: 12 }} />
                    <Area type="monotone" dataKey="trades" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#tradesGrad)" dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tables */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="glass-card">
            <CardHeader className="flex flex-row items-center justify-between py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">Recent Users</CardTitle>
              <Link href="/admin/users" className="text-xs text-primary hover:text-primary/80 flex items-center gap-1 transition-colors">
                All users <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                  <tr>
                    <th className="px-5 py-3 text-left font-semibold">Email</th>
                    <th className="px-5 py-3 text-left font-semibold">Joined</th>
                    <th className="px-5 py-3 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}><td colSpan={3} className="px-5 py-3"><Skeleton className="h-5 w-full" /></td></tr>
                    ))
                  ) : (dashboard?.recentUsers || []).slice(0, 6).map((u: any) => (
                    <tr key={u.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-6 w-6 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                            {(u.email?.[0] ?? "U").toUpperCase()}
                          </div>
                          <span className="font-medium text-xs truncate max-w-[140px]">{u.email}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(u.createdAt)}</td>
                      <td className="px-5 py-3 text-right">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.status === "active" ? "bg-emerald-500/10 text-emerald-400" : "bg-muted text-muted-foreground"}`}>
                          {u.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="glass-card">
            <CardHeader className="flex flex-row items-center justify-between py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold">Recent Trades</CardTitle>
              <Link href="/admin/trades" className="text-xs text-primary hover:text-primary/80 flex items-center gap-1 transition-colors">
                All trades <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                  <tr>
                    <th className="px-5 py-3 text-left font-semibold">Pair</th>
                    <th className="px-5 py-3 text-right font-semibold">Price</th>
                    <th className="px-5 py-3 text-right font-semibold">Amount</th>
                    <th className="px-5 py-3 text-right font-semibold">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}><td colSpan={4} className="px-5 py-3"><Skeleton className="h-5 w-full" /></td></tr>
                    ))
                  ) : (dashboard?.recentTrades || []).slice(0, 6).map((t: any) => (
                    <tr key={t.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3">
                        <span className={`text-xs font-bold mr-1.5 ${t.side === "BUY" ? "text-emerald-400" : "text-red-400"}`}>{t.side}</span>
                        <span className="text-xs font-mono">{t.symbol}</span>
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs">${formatPrice(t.price)}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs">{t.amount}</td>
                      <td className="px-5 py-3 text-right text-xs text-muted-foreground">{formatDate(t.executedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}
