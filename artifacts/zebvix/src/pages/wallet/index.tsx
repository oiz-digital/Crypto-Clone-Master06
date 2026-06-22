import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useGetWalletBalances, useListWalletTransactions, useWalletTransfer } from "@workspace/api-client-react";
import { formatPrice, formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { Wallet, ArrowLeftRight, TrendingUp, ArrowDown, ArrowUp } from "lucide-react";

export default function WalletPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("spot");

  const { data: wallet, isLoading: loadingWallet } = useGetWalletBalances();
  const { data: txs, isLoading: loadingTxs } = useListWalletTransactions();
  const transferMutation = useWalletTransfer();

  const [transferOpen, setTransferOpen] = useState(false);
  const [transferCoin, setTransferCoin] = useState("USDT");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferFrom, setTransferFrom] = useState<"spot" | "funding">("spot");

  const totalUsdt = (wallet as any)?.totalUsdtValue ?? 0;
  const spotBalances = (wallet as any)?.spot ?? [];
  const fundingBalances = (wallet as any)?.funding ?? [];
  const transactions = (txs as any)?.data ?? [];

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferAmount || parseFloat(transferAmount) <= 0) return;
    transferMutation.mutate({
      data: { coin: transferCoin, amount: transferAmount, fromType: transferFrom, toType: transferFrom === "spot" ? "funding" : "spot" }
    }, {
      onSuccess: () => {
        toast({ title: "Transfer successful" });
        setTransferOpen(false);
        setTransferAmount("");
        queryClient.invalidateQueries({ queryKey: ["/api/v1/wallet/balances"] });
        queryClient.invalidateQueries({ queryKey: ["/api/v1/wallet/transactions"] });
      },
      onError: (err: any) => toast({ title: "Transfer failed", description: err.message, variant: "destructive" })
    });
  };

  const TableHeader = ({ cols }: { cols: string[] }) => (
    <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
      <tr>
        {cols.map((c, i) => (
          <th key={c} className={`px-5 py-3 font-semibold ${i > 0 ? "text-right" : "text-left"}`}>{c}</th>
        ))}
      </tr>
    </thead>
  );

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-black tracking-tight">Wallet</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage your balances and transfers</p>
          </div>

          {/* Total balance card */}
          <div className="glass-card rounded-xl p-4 flex items-center gap-4 sm:min-w-64">
            <div className="h-10 w-10 rounded-xl bg-primary/15 border border-primary/20 flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Balance</p>
              {loadingWallet
                ? <Skeleton className="h-7 w-32 mt-1" />
                : <p className="text-2xl font-black tracking-tighter font-mono">${formatPrice(totalUsdt)}</p>}
            </div>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: "Spot Assets", value: spotBalances.length, icon: TrendingUp },
            { label: "Funding Assets", value: fundingBalances.length, icon: Wallet },
            { label: "Transactions", value: transactions.length, icon: ArrowLeftRight },
          ].map(({ label, value, icon: Icon }) => (
            <Card key={label} className="glass-card">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">{label}</p>
                  {loadingWallet ? <Skeleton className="h-6 w-8 mt-1" /> : <p className="text-xl font-black">{value}</p>}
                </div>
                <Icon className="h-5 w-5 text-muted-foreground/50" />
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Transfer button */}
        <div>
          <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2 font-bold border-border/50 hover:border-primary/50">
                <ArrowLeftRight className="h-4 w-4" /> Transfer Funds
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="font-black">Transfer Funds</DialogTitle>
                <DialogDescription>Move assets between your Spot and Funding wallets instantly.</DialogDescription>
              </DialogHeader>
              <form onSubmit={handleTransfer} className="space-y-4 pt-2">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">From</Label>
                    <Select value={transferFrom} onValueChange={(v: any) => setTransferFrom(v)}>
                      <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="spot">Spot Wallet</SelectItem>
                        <SelectItem value="funding">Funding Wallet</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">To</Label>
                    <Select disabled value={transferFrom === "spot" ? "funding" : "spot"}>
                      <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="spot">Spot Wallet</SelectItem>
                        <SelectItem value="funding">Funding Wallet</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-medium">Asset</Label>
                  <Select value={transferCoin} onValueChange={setTransferCoin}>
                    <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Array.from(new Set([...spotBalances.map((b: any) => b.coin), ...fundingBalances.map((b: any) => b.coin)])).map(coin => (
                        <SelectItem key={String(coin)} value={String(coin)}>{String(coin)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium">Amount</Label>
                    <span className="text-xs text-muted-foreground font-mono">
                      Avail: {transferFrom === "spot"
                        ? spotBalances.find((b: any) => b.coin === transferCoin)?.available ?? "0"
                        : fundingBalances.find((b: any) => b.coin === transferCoin)?.available ?? "0"}
                    </span>
                  </div>
                  <div className="relative">
                    <Input type="number" step="0.00000001" min="0" value={transferAmount}
                      onChange={e => setTransferAmount(e.target.value)} placeholder="0.00"
                      className="h-10 text-sm pr-16 bg-muted/40 border-border/50 focus:border-primary" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-mono">{transferCoin}</span>
                  </div>
                </div>
                <DialogFooter className="gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setTransferOpen(false)}>Cancel</Button>
                  <Button type="submit" size="sm" disabled={transferMutation.isPending} className="font-bold">
                    {transferMutation.isPending ? "Transferring..." : "Confirm Transfer"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="p-1 h-auto rounded-xl bg-muted/50 border border-border/50 w-fit">
            <TabsTrigger value="spot" className="rounded-lg text-sm font-medium">Spot Wallet</TabsTrigger>
            <TabsTrigger value="funding" className="rounded-lg text-sm font-medium">Funding Wallet</TabsTrigger>
            <TabsTrigger value="transactions" className="rounded-lg text-sm font-medium">History</TabsTrigger>
          </TabsList>

          {["spot", "funding"].map(walletType => (
            <TabsContent key={walletType} value={walletType} className="mt-4">
              <Card className="glass-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <TableHeader cols={["Asset", "Total", "Available", "Locked", "Value (USDT)"]} />
                    <tbody className="divide-y divide-border/50">
                      {loadingWallet ? (
                        Array.from({ length: 5 }).map((_, i) => (
                          <tr key={i}><td colSpan={5} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                        ))
                      ) : (walletType === "spot" ? spotBalances : fundingBalances).length === 0 ? (
                        <tr><td colSpan={5} className="py-12 text-center text-sm text-muted-foreground">No assets found</td></tr>
                      ) : (walletType === "spot" ? spotBalances : fundingBalances).map((b: any) => (
                        <tr key={b.coin} className="hover:bg-muted/20 transition-colors">
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="h-7 w-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                                {b.coin[0]}
                              </div>
                              <span className="font-bold text-sm">{b.coin}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-sm">{b.total}</td>
                          <td className="px-5 py-3 text-right font-mono text-sm font-semibold">{b.available}</td>
                          <td className="px-5 py-3 text-right font-mono text-sm text-muted-foreground">{b.locked}</td>
                          <td className="px-5 py-3 text-right font-mono text-sm font-semibold">${formatPrice(b.usdtValue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>
          ))}

          <TabsContent value="transactions" className="mt-4">
            <Card className="glass-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <TableHeader cols={["Time", "Type", "Asset", "Amount", "Status"]} />
                  <tbody className="divide-y divide-border/50">
                    {loadingTxs ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <tr key={i}><td colSpan={5} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                      ))
                    ) : transactions.length === 0 ? (
                      <tr><td colSpan={5} className="py-12 text-center text-sm text-muted-foreground">No transactions yet</td></tr>
                    ) : transactions.map((tx: any) => {
                      const isPositive = tx.type === "DEPOSIT" || tx.type.includes("IN");
                      return (
                        <tr key={tx.id} className="hover:bg-muted/20 transition-colors">
                          <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(tx.createdAt)}</td>
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-1.5">
                              <div className={`h-5 w-5 rounded-full flex items-center justify-center ${isPositive ? "bg-emerald-500/10" : "bg-red-500/10"}`}>
                                {isPositive ? <ArrowDown className="h-2.5 w-2.5 text-emerald-400" /> : <ArrowUp className="h-2.5 w-2.5 text-red-400" />}
                              </div>
                              <span className="text-xs font-medium">{tx.type}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3 font-bold text-sm">{tx.coin}</td>
                          <td className={`px-5 py-3 text-right font-mono text-sm font-semibold ${isPositive ? "text-emerald-400" : "text-red-400"}`}>
                            {isPositive ? "+" : "-"}{tx.amount}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              tx.status === "COMPLETED" ? "bg-emerald-500/10 text-emerald-400" :
                              tx.status === "FAILED" ? "bg-red-500/10 text-red-400" :
                              "bg-yellow-500/10 text-yellow-500"
                            }`}>{tx.status}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
