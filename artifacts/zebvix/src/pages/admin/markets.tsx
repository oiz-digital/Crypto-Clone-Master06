import { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { useAdminListCoins, useAdminListPairs, useAdminCreateCoin, useAdminCreatePair } from "@workspace/api-client-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Plus, Coins, ArrowLeftRight, BarChart2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

export default function AdminMarkets() {
  const [activeTab, setActiveTab] = useState<"coins" | "pairs">("coins");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: coinsData, isLoading: loadingCoins } = useAdminListCoins();
  const { data: pairsData, isLoading: loadingPairs } = useAdminListPairs();
  const createCoin = useAdminCreateCoin();
  const createPair = useAdminCreatePair();

  const coins = Array.isArray(coinsData) ? coinsData : [];
  const pairs = Array.isArray(pairsData) ? pairsData : [];

  const [coinModal, setCoinModal] = useState(false);
  const [coinSymbol, setCoinSymbol] = useState("");
  const [coinName, setCoinName] = useState("");
  const [coinDecimals, setCoinDecimals] = useState("8");

  const [pairModal, setPairModal] = useState(false);
  const [baseCoin, setBaseCoin] = useState("");
  const [quoteCoin, setQuoteCoin] = useState("USDT");

  const handleCreateCoin = (e: React.FormEvent) => {
    e.preventDefault();
    createCoin.mutate({ data: { symbol: coinSymbol, name: coinName, decimals: parseInt(coinDecimals) || 8 } }, {
      onSuccess: () => {
        toast({ title: "Coin added successfully" });
        setCoinModal(false);
        setCoinSymbol(""); setCoinName(""); setCoinDecimals("8");
        queryClient.invalidateQueries({ queryKey: ["/api/v1/admin/coins"] });
      },
      onError: (err: any) => toast({ title: "Failed to add coin", description: err.message, variant: "destructive" })
    });
  };

  const handleCreatePair = (e: React.FormEvent) => {
    e.preventDefault();
    createPair.mutate({ data: { baseCoin, quoteCoin } }, {
      onSuccess: () => {
        toast({ title: "Trading pair created" });
        setPairModal(false);
        setBaseCoin("");
        queryClient.invalidateQueries({ queryKey: ["/api/v1/admin/pairs"] });
      },
      onError: (err: any) => toast({ title: "Failed to create pair", description: err.message, variant: "destructive" })
    });
  };

  const tabs: { id: "coins" | "pairs"; label: string; count: number; icon: any }[] = [
    { id: "coins", label: "Coins", count: coins.length, icon: Coins },
    { id: "pairs", label: "Pairs", count: pairs.length, icon: ArrowLeftRight },
  ];

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
            <BarChart2 className="h-5 w-5 text-primary" /> Markets Management
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage coins and trading pairs on the platform</p>
        </div>

        {/* Custom Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/40 border border-border/50 w-fit">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                activeTab === t.id ? "bg-background border border-border/50 shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}>
              <t.icon className="h-4 w-4" />
              {t.label}
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                activeTab === t.id ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
              }`}>{t.count}</span>
            </button>
          ))}
        </div>

        {/* Coins Tab */}
        {activeTab === "coins" && (
          <>
            <div className="flex justify-end">
              <Dialog open={coinModal} onOpenChange={setCoinModal}>
                <DialogTrigger asChild>
                  <Button size="sm" className="font-bold gap-2 shadow-lg shadow-primary/20">
                    <Plus className="h-4 w-4" /> Add Coin
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-sm">
                  <DialogHeader>
                    <DialogTitle className="font-black">Add New Coin</DialogTitle>
                    <DialogDescription>Add a new asset to the platform.</DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleCreateCoin} className="space-y-4 py-2">
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">Symbol (e.g. BTC)</Label>
                      <Input value={coinSymbol} onChange={e => setCoinSymbol(e.target.value.toUpperCase())}
                        placeholder="BTC" className="h-10 bg-muted/40 border-border/50 font-mono font-bold" required />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">Name</Label>
                      <Input value={coinName} onChange={e => setCoinName(e.target.value)}
                        placeholder="Bitcoin" className="h-10 bg-muted/40 border-border/50" required />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">Decimal Places</Label>
                      <Input type="number" min="0" max="18" value={coinDecimals} onChange={e => setCoinDecimals(e.target.value)}
                        className="h-10 bg-muted/40 border-border/50" required />
                    </div>
                    <DialogFooter className="gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setCoinModal(false)}>Cancel</Button>
                      <Button type="submit" size="sm" disabled={createCoin.isPending} className="font-bold">
                        {createCoin.isPending ? "Adding..." : "Add Coin"}
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            <Card className="glass-card overflow-hidden">
              <CardHeader className="py-3 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Coins className="h-4 w-4 text-primary" /> Listed Coins
                </CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                    <tr>
                      <th className="px-5 py-3 text-left font-semibold">Asset</th>
                      <th className="px-5 py-3 text-left font-semibold">Full Name</th>
                      <th className="px-5 py-3 text-right font-semibold">Decimals</th>
                      <th className="px-5 py-3 text-right font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {loadingCoins ? (
                      Array.from({ length: 6 }).map((_, i) => (
                        <tr key={i}><td colSpan={4} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                      ))
                    ) : coins.length === 0 ? (
                      <tr><td colSpan={4} className="py-12 text-center text-sm text-muted-foreground">No coins found</td></tr>
                    ) : coins.map((c: any) => (
                      <tr key={c.symbol} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="h-7 w-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-[10px] font-bold text-primary">
                              {c.symbol?.charAt(0)}
                            </div>
                            <span className="font-bold font-mono text-sm">{c.symbol}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-sm text-muted-foreground">{c.name}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs">{c.decimals}</td>
                        <td className="px-5 py-3 text-right">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.isActive ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
                            {c.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}

        {/* Pairs Tab */}
        {activeTab === "pairs" && (
          <>
            <div className="flex justify-end">
              <Dialog open={pairModal} onOpenChange={setPairModal}>
                <DialogTrigger asChild>
                  <Button size="sm" className="font-bold gap-2 shadow-lg shadow-primary/20">
                    <Plus className="h-4 w-4" /> Add Pair
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-sm">
                  <DialogHeader>
                    <DialogTitle className="font-black">Add Trading Pair</DialogTitle>
                    <DialogDescription>Create a new market for trading.</DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleCreatePair} className="space-y-4 py-2">
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">Base Asset (e.g. BTC)</Label>
                      <Input value={baseCoin} onChange={e => setBaseCoin(e.target.value.toUpperCase())}
                        placeholder="BTC" className="h-10 bg-muted/40 border-border/50 font-mono font-bold" required />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">Quote Asset</Label>
                      <Input value={quoteCoin} onChange={e => setQuoteCoin(e.target.value.toUpperCase())}
                        placeholder="USDT" className="h-10 bg-muted/40 border-border/50 font-mono font-bold" required />
                    </div>
                    {baseCoin && (
                      <div className="flex items-center justify-center p-4 rounded-xl bg-muted/40 border border-border/50">
                        <span className="font-mono text-xl font-black tracking-wider">
                          {baseCoin || "BASE"}<span className="text-muted-foreground">/</span>{quoteCoin || "QUOTE"}
                        </span>
                      </div>
                    )}
                    <DialogFooter className="gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setPairModal(false)}>Cancel</Button>
                      <Button type="submit" size="sm" disabled={createPair.isPending} className="font-bold">
                        {createPair.isPending ? "Creating..." : "Create Pair"}
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            <Card className="glass-card overflow-hidden">
              <CardHeader className="py-3 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4 text-primary" /> Trading Pairs
                </CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                    <tr>
                      <th className="px-5 py-3 text-left font-semibold">Symbol</th>
                      <th className="px-5 py-3 text-left font-semibold">Base</th>
                      <th className="px-5 py-3 text-left font-semibold">Quote</th>
                      <th className="px-5 py-3 text-right font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {loadingPairs ? (
                      Array.from({ length: 6 }).map((_, i) => (
                        <tr key={i}><td colSpan={4} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                      ))
                    ) : pairs.length === 0 ? (
                      <tr><td colSpan={4} className="py-12 text-center text-sm text-muted-foreground">No pairs found</td></tr>
                    ) : pairs.map((p: any) => (
                      <tr key={p.symbol} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3 font-bold font-mono text-sm">{p.symbol}</td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-bold text-xs">{p.baseCoin}</span>
                        </td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground font-bold text-xs">{p.quoteCoin}</span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${p.isActive ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
                            {p.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
