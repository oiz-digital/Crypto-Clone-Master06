import { useState } from "react";
import { useParams, Link } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { Navbar } from "@/components/layout/Navbar";
import {
  useGetTicker, useGetOrderBook, useGetRecentTrades, useListPairs,
  useListOpenOrders, useListOrderHistory, usePlaceOrder, useCancelOrder,
  getListOpenOrdersQueryKey, getGetWalletBalancesQueryKey,
  useGetWalletBalances,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { formatPrice, formatChange, getChangeClass, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Label } from "@/components/ui/label";
import { X, TrendingUp, TrendingDown } from "lucide-react";

function OrderBook({ symbol }: { symbol: string }) {
  const { data: book, isLoading } = useGetOrderBook(symbol, undefined, { query: { enabled: !!symbol, refetchInterval: 3000 } });
  const { data: ticker } = useGetTicker(symbol, { query: { enabled: !!symbol } });

  if (isLoading) return (
    <div className="p-3 space-y-0.5">
      {Array.from({ length: 20 }).map((_, i) => <Skeleton key={i} className="h-3.5 w-full opacity-50" />)}
    </div>
  );

  const bids: [string, string][] = (book as any)?.bids ?? [];
  const asks: [string, string][] = (book as any)?.asks ?? [];
  const maxBid = Math.max(...bids.map(([, qty]) => parseFloat(qty ?? "0")), 0.001);
  const maxAsk = Math.max(...asks.map(([, qty]) => parseFloat(qty ?? "0")), 0.001);
  const spread = asks[0] && bids[0]
    ? (parseFloat(asks[0][0]) - parseFloat(bids[0][0])).toFixed(2)
    : "—";

  return (
    <div className="flex flex-col h-full text-[11px] font-mono">
      <div className="grid grid-cols-3 text-muted-foreground px-3 py-1.5 border-b border-border/50 text-[10px] font-medium">
        <span>Price</span><span className="text-center">Qty</span><span className="text-right">Total</span>
      </div>
      {/* Asks (reversed so highest ask at top) */}
      <div className="flex-1 overflow-hidden">
        {[...asks].reverse().slice(0, 10).map(([price, qty], i) => {
          const total = parseFloat(price ?? "0") * parseFloat(qty ?? "0");
          const pct = (parseFloat(qty ?? "0") / maxAsk) * 100;
          return (
            <div key={i} className="relative grid grid-cols-3 px-3 py-[2px] hover:bg-red-500/5 cursor-pointer">
              <div className="absolute inset-y-0 right-0 bg-red-500/8" style={{ width: `${pct}%` }} />
              <span className="text-red-400 relative z-10">{formatPrice(price)}</span>
              <span className="text-center text-muted-foreground relative z-10">{parseFloat(qty ?? "0").toFixed(4)}</span>
              <span className="text-right text-muted-foreground/70 relative z-10">{formatPrice(total)}</span>
            </div>
          );
        })}
      </div>
      {/* Spread */}
      <div className="px-3 py-1.5 border-y border-border/50 bg-muted/10 flex items-center justify-between">
        <span className={`text-sm font-bold ${getChangeClass(ticker?.priceChangePercent)}`}>
          {formatPrice(ticker?.lastPrice)}
        </span>
        <span className="text-[10px] text-muted-foreground">Spread: {spread}</span>
      </div>
      {/* Bids */}
      <div className="flex-1 overflow-hidden">
        {bids.slice(0, 10).map(([price, qty], i) => {
          const total = parseFloat(price ?? "0") * parseFloat(qty ?? "0");
          const pct = (parseFloat(qty ?? "0") / maxBid) * 100;
          return (
            <div key={i} className="relative grid grid-cols-3 px-3 py-[2px] hover:bg-emerald-500/5 cursor-pointer">
              <div className="absolute inset-y-0 right-0 bg-emerald-500/8" style={{ width: `${pct}%` }} />
              <span className="text-emerald-400 relative z-10">{formatPrice(price)}</span>
              <span className="text-center text-muted-foreground relative z-10">{parseFloat(qty ?? "0").toFixed(4)}</span>
              <span className="text-right text-muted-foreground/70 relative z-10">{formatPrice(total)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RecentTrades({ symbol }: { symbol: string }) {
  const { data: trades, isLoading } = useGetRecentTrades(symbol, undefined, { query: { enabled: !!symbol, refetchInterval: 3000 } });
  return (
    <div className="h-full flex flex-col text-[11px] font-mono">
      <div className="grid grid-cols-3 text-muted-foreground px-3 py-1.5 border-b border-border/50 text-[10px] font-medium">
        <span>Price</span><span className="text-center">Amount</span><span className="text-right">Time</span>
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading
          ? Array.from({ length: 15 }).map((_, i) => <Skeleton key={i} className="h-3.5 w-full m-1 opacity-50" />)
          : (Array.isArray(trades) ? trades : []).map((t: any) => (
            <div key={t.id} className="grid grid-cols-3 px-3 py-[2px] hover:bg-muted/10">
              <span className={t.side === "buy" ? "text-emerald-400" : "text-red-400"}>{formatPrice(t.price)}</span>
              <span className="text-center text-muted-foreground">{parseFloat(t.quantity ?? "0").toFixed(4)}</span>
              <span className="text-right text-muted-foreground/70">
                {t.executedAt ? new Date(t.executedAt).toLocaleTimeString("en-US", { hour12: false }) : "—"}
              </span>
            </div>
          ))
        }
      </div>
    </div>
  );
}

function OrderForm({ symbol }: { symbol: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [orderType, setOrderType] = useState<"limit" | "market" | "stop_limit">("limit");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [tif, setTif] = useState("GTC");

  const { data: ticker } = useGetTicker(symbol, { query: { enabled: !!symbol, refetchInterval: 3000 } });
  const { data: wallet } = useGetWalletBalances({ query: { enabled: !!user } });

  const placeOrder = usePlaceOrder({
    mutation: {
      onSuccess: () => {
        toast({ title: "Order placed", description: `${side.toUpperCase()} ${quantity} ${symbol.replace("USDT", "")} submitted` });
        setQuantity(""); setPrice("");
        qc.invalidateQueries({ queryKey: getListOpenOrdersQueryKey() });
        qc.invalidateQueries({ queryKey: getGetWalletBalancesQueryKey() });
      },
      onError: (err: any) => {
        toast({ variant: "destructive", title: "Order failed", description: err?.data?.message ?? "Failed to place order" });
      },
    },
  });

  const baseCoin = symbol.replace("USDT", "");
  const spotBalance = (wallet as any)?.spot ?? [];
  const quoteBalance = parseFloat(spotBalance.find((b: any) => b.coin === "USDT")?.available ?? "0");
  const baseBalance = parseFloat(spotBalance.find((b: any) => b.coin === baseCoin)?.available ?? "0");
  const effectivePrice = parseFloat(price || ticker?.lastPrice || "0");
  const total = effectivePrice * parseFloat(quantity || "0");

  const setQtyPercent = (pct: number) => {
    if (side === "buy") {
      const maxQty = quoteBalance / effectivePrice;
      setQuantity((maxQty * pct).toFixed(6));
    } else {
      setQuantity((baseBalance * pct).toFixed(6));
    }
  };

  function handleSubmit() {
    if (!user) { toast({ variant: "destructive", title: "Please login to trade" }); return; }
    if (!quantity || parseFloat(quantity) <= 0) { toast({ variant: "destructive", title: "Enter a valid quantity" }); return; }
    if (orderType !== "market" && (!price || parseFloat(price) <= 0)) { toast({ variant: "destructive", title: "Enter a valid price" }); return; }
    placeOrder.mutate({
      data: {
        symbol,
        side,
        type: orderType,
        quantity: parseFloat(quantity),
        price: orderType === "market" ? undefined : parseFloat(price),
        timeInForce: tif,
      },
    });
  }

  const isBuy = side === "buy";

  return (
    <div className="p-4 flex flex-col gap-3 h-full overflow-y-auto">
      {/* Buy / Sell Toggle */}
      <div className="flex rounded-lg overflow-hidden border border-border/50">
        <button onClick={() => setSide("buy")}
          className={`flex-1 py-2.5 text-sm font-bold transition-all flex items-center justify-center gap-1.5 ${
            isBuy ? "bg-emerald-500 text-white shadow-inner" : "text-muted-foreground hover:bg-muted/30"
          }`}>
          <TrendingUp className="h-3.5 w-3.5" /> Buy {baseCoin}
        </button>
        <button onClick={() => setSide("sell")}
          className={`flex-1 py-2.5 text-sm font-bold transition-all flex items-center justify-center gap-1.5 ${
            !isBuy ? "bg-red-500 text-white shadow-inner" : "text-muted-foreground hover:bg-muted/30"
          }`}>
          <TrendingDown className="h-3.5 w-3.5" /> Sell {baseCoin}
        </button>
      </div>

      {/* Order Type */}
      <div className="flex gap-1 p-1 rounded-lg bg-muted/40 border border-border/50">
        {(["limit", "market", "stop_limit"] as const).map((t) => (
          <button key={t} onClick={() => setOrderType(t)}
            className={`flex-1 py-1.5 text-[11px] rounded-md font-bold capitalize transition-all ${
              orderType === t ? "bg-background border border-border/50 shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}>
            {t.replace("_", " ")}
          </button>
        ))}
      </div>

      {/* Balance */}
      <div className="flex justify-between text-xs text-muted-foreground border border-border/50 rounded-lg px-3 py-2 bg-muted/20">
        <span className="font-medium">Available</span>
        <span className="font-mono font-bold text-foreground">
          {isBuy ? `${quoteBalance.toLocaleString("en", { maximumFractionDigits: 2 })} USDT` : `${baseBalance.toFixed(4)} ${baseCoin}`}
        </span>
      </div>

      {/* Price Field */}
      {orderType !== "market" && (
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Price (USDT)</Label>
          <div className="relative">
            <Input value={price} onChange={(e) => setPrice(e.target.value)}
              placeholder={ticker?.lastPrice ?? "0.00"}
              className="h-10 pr-14 font-mono text-sm bg-muted/40 border-border/50 focus:border-primary" />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-medium">USDT</span>
          </div>
        </div>
      )}

      {/* Amount Field */}
      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">Amount ({baseCoin})</Label>
        <div className="relative">
          <Input value={quantity} onChange={(e) => setQuantity(e.target.value)}
            placeholder="0.00"
            className="h-10 pr-14 font-mono text-sm bg-muted/40 border-border/50 focus:border-primary" />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-medium">{baseCoin}</span>
        </div>
        {/* Quick percentages */}
        <div className="grid grid-cols-4 gap-1">
          {[0.25, 0.5, 0.75, 1].map(p => (
            <button key={p} type="button" onClick={() => setQtyPercent(p)}
              className="py-1 text-[10px] font-bold rounded border border-border/50 bg-muted/30 hover:bg-muted/60 hover:border-primary/40 text-muted-foreground hover:text-foreground transition-all">
              {p * 100}%
            </button>
          ))}
        </div>
      </div>

      {/* TIF for limit */}
      {orderType === "limit" && (
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Time in Force</Label>
          <Select value={tif} onValueChange={setTif}>
            <SelectTrigger className="h-10 text-xs bg-muted/40 border-border/50">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="GTC">GTC — Good Till Cancel</SelectItem>
              <SelectItem value="IOC">IOC — Immediate or Cancel</SelectItem>
              <SelectItem value="FOK">FOK — Fill or Kill</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Total row */}
      {(quantity || price) && (
        <div className="flex justify-between text-xs border-t border-border/50 pt-2">
          <span className="text-muted-foreground font-medium">Est. Total</span>
          <span className="font-mono font-bold">{total.toFixed(2)} USDT</span>
        </div>
      )}

      {/* Submit */}
      {user ? (
        <Button
          className={`w-full font-bold shadow-lg mt-auto ${
            isBuy ? "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/20 text-white" : "bg-red-500 hover:bg-red-600 shadow-red-500/20 text-white"
          }`}
          onClick={handleSubmit}
          disabled={placeOrder.isPending}>
          {placeOrder.isPending ? (
            <span className="flex items-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
              Placing...
            </span>
          ) : `${isBuy ? "Buy" : "Sell"} ${baseCoin}`}
        </Button>
      ) : (
        <div className="mt-auto text-center space-y-2">
          <Link href="/auth/login"><Button className="w-full font-bold">Login to Trade</Button></Link>
          <p className="text-xs text-muted-foreground">
            No account? <Link href="/auth/register" className="text-primary hover:underline font-semibold">Register free</Link>
          </p>
        </div>
      )}
    </div>
  );
}

function OpenOrdersTable({ symbol }: { symbol: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: orders, isLoading } = useListOpenOrders({ symbol }, { query: { enabled: !!user } });
  const cancel = useCancelOrder({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListOpenOrdersQueryKey() }) },
  });

  if (!user) return <div className="text-center text-muted-foreground py-6 text-xs">Login to view your open orders</div>;
  if (isLoading) return <div className="p-3 space-y-1">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}</div>;

  const list = Array.isArray(orders) ? orders : [];
  if (!list.length) return <div className="text-center text-muted-foreground py-6 text-xs">No open orders for {symbol}</div>;

  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-muted-foreground border-b border-border/50 text-[10px]">
          <th className="text-left px-4 py-2 font-semibold uppercase">Type</th>
          <th className="text-left px-4 py-2 font-semibold uppercase">Side</th>
          <th className="text-right px-4 py-2 font-semibold uppercase">Price</th>
          <th className="text-right px-4 py-2 font-semibold uppercase">Qty</th>
          <th className="text-right px-4 py-2 font-semibold uppercase">Filled</th>
          <th className="text-right px-4 py-2 font-semibold uppercase">Time</th>
          <th className="px-4 py-2"></th>
        </tr>
      </thead>
      <tbody>
        {list.map((o: any) => (
          <tr key={o.id} className="border-b border-border/50 hover:bg-muted/10 transition-colors">
            <td className="px-4 py-2 capitalize text-muted-foreground">{o.type}</td>
            <td className={`px-4 py-2 capitalize font-bold ${o.side === "buy" ? "text-emerald-400" : "text-red-400"}`}>{o.side}</td>
            <td className="px-4 py-2 text-right font-mono">{formatPrice(o.price)}</td>
            <td className="px-4 py-2 text-right font-mono">{parseFloat(o.quantity ?? "0").toFixed(4)}</td>
            <td className="px-4 py-2 text-right font-mono text-muted-foreground">{parseFloat(o.executedQty ?? "0").toFixed(4)}</td>
            <td className="px-4 py-2 text-right text-muted-foreground">
              {o.createdAt ? new Date(o.createdAt).toLocaleTimeString() : "—"}
            </td>
            <td className="px-4 py-2">
              <button onClick={() => cancel.mutate({ orderId: o.id } as any)}
                className="text-red-400 hover:text-red-300 hover:bg-red-400/10 p-0.5 rounded transition-colors">
                <X className="h-3.5 w-3.5" />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function OrderHistoryTable() {
  const { user } = useAuth();
  const { data, isLoading } = useListOrderHistory(undefined, { query: { enabled: !!user } });

  if (!user) return <div className="text-center text-muted-foreground py-6 text-xs">Login to view order history</div>;
  if (isLoading) return <div className="p-3 space-y-1">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}</div>;

  const list = (data as any)?.data ?? [];
  if (!list.length) return <div className="text-center text-muted-foreground py-6 text-xs">No order history</div>;

  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-muted-foreground border-b border-border/50 text-[10px]">
          <th className="text-left px-4 py-2 font-semibold uppercase">Pair</th>
          <th className="text-left px-4 py-2 font-semibold uppercase">Side</th>
          <th className="text-left px-4 py-2 font-semibold uppercase">Type</th>
          <th className="text-right px-4 py-2 font-semibold uppercase">Price</th>
          <th className="text-right px-4 py-2 font-semibold uppercase">Qty</th>
          <th className="text-left px-4 py-2 font-semibold uppercase">Status</th>
          <th className="text-right px-4 py-2 font-semibold uppercase">Date</th>
        </tr>
      </thead>
      <tbody>
        {list.slice(0, 20).map((o: any) => (
          <tr key={o.id} className="border-b border-border/50 hover:bg-muted/10 transition-colors">
            <td className="px-4 py-2 font-bold font-mono">{o.symbol}</td>
            <td className={`px-4 py-2 capitalize font-bold ${o.side === "buy" ? "text-emerald-400" : "text-red-400"}`}>{o.side}</td>
            <td className="px-4 py-2 capitalize text-muted-foreground">{o.type}</td>
            <td className="px-4 py-2 text-right font-mono">{formatPrice(o.price ?? o.avgPrice)}</td>
            <td className="px-4 py-2 text-right font-mono">{parseFloat(o.quantity ?? "0").toFixed(4)}</td>
            <td className="px-4 py-2">
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                o.status === "filled" ? "bg-emerald-500/10 text-emerald-400" :
                o.status === "cancelled" ? "bg-muted text-muted-foreground" :
                "bg-primary/10 text-primary"
              }`}>{o.status}</span>
            </td>
            <td className="px-4 py-2 text-right text-muted-foreground">{formatDate(o.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function TradePage() {
  const { symbol = "BTCUSDT" } = useParams();
  const sym = symbol.toUpperCase();
  const { data: ticker } = useGetTicker(sym, { query: { refetchInterval: 3000 } });
  const { data: pairs } = useListPairs();
  const [bottomTab, setBottomTab] = useState<"open" | "history">("open");

  const isPositive = parseFloat(ticker?.priceChangePercent ?? "0") >= 0;

  return (
    <div className="flex flex-col h-screen bg-background overflow-hidden">
      <Navbar />

      {/* Ticker bar */}
      <div className="flex items-center gap-5 px-4 py-2 border-b border-border/50 bg-card/30 backdrop-blur-sm overflow-x-auto shrink-0">
        {/* Pair selector */}
        <Select value={sym} onValueChange={(v) => (window.location.href = `/trade/${v}`)}>
          <SelectTrigger className="w-36 font-black text-sm border-0 bg-transparent p-0 h-auto focus:ring-0 shrink-0">
            <SelectValue>{sym}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(Array.isArray(pairs) ? pairs : []).map((p: any) => (
              <SelectItem key={p.symbol} value={p.symbol ?? ""}>{p.symbol}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-baseline gap-1.5 shrink-0">
          <span className={`text-lg font-black font-mono tabular-nums ${isPositive ? "text-emerald-400" : "text-red-400"}`}>
            {formatPrice(ticker?.lastPrice)}
          </span>
          <span className="text-xs text-muted-foreground">USDT</span>
        </div>

        <div className={`text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${isPositive ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
          {formatChange(ticker?.priceChangePercent)}
        </div>

        {[
          { label: "24h High", value: formatPrice(ticker?.highPrice), cls: "text-emerald-400" },
          { label: "24h Low", value: formatPrice(ticker?.lowPrice), cls: "text-red-400" },
          { label: "24h Vol", value: parseFloat(ticker?.volume ?? "0").toLocaleString() },
        ].map(({ label, value, cls }) => (
          <div key={label} className="hidden md:flex flex-col text-xs shrink-0">
            <span className="text-muted-foreground">{label}</span>
            <span className={`font-mono font-bold ${cls ?? ""}`}>{value}</span>
          </div>
        ))}
      </div>

      {/* Main trading grid */}
      <div className="flex flex-1 min-h-0">
        {/* Chart + bottom panel */}
        <div className="flex-1 border-r border-border/50 flex flex-col min-h-0">
          {/* Chart placeholder */}
          <div className="flex-1 relative bg-card/10 m-3 rounded-xl border border-border/50 overflow-hidden min-h-0">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-transparent pointer-events-none" />
            <svg className="absolute inset-0 w-full h-full opacity-[0.07]" preserveAspectRatio="none" viewBox="0 0 1000 300">
              <polyline points="0,240 80,210 160,225 240,180 320,195 400,150 480,165 560,120 640,135 720,90 800,105 880,60 960,75 1000,45"
                stroke="currentColor" strokeWidth="3" fill="none" className="text-primary" />
              <polyline points="0,240 80,210 160,225 240,180 320,195 400,150 480,165 560,120 640,135 720,90 800,105 880,60 960,75 1000,45 1000,300 0,300"
                fill="currentColor" className="text-primary opacity-20" />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                <div className={`text-5xl font-black font-mono tabular-nums mb-1 ${isPositive ? "text-emerald-400" : "text-red-400"}`}>
                  ${formatPrice(ticker?.lastPrice)}
                </div>
                <div className="text-sm text-muted-foreground font-medium">{sym} · Live Price</div>
                <div className="text-xs text-muted-foreground/50 mt-1">Advanced chart integration available</div>
              </div>
            </div>
          </div>

          {/* Bottom panel — open orders / history */}
          <div className="border-t border-border/50 h-48 flex-shrink-0 flex flex-col min-h-0">
            <div className="flex items-center gap-4 px-4 border-b border-border/50 bg-muted/10 shrink-0">
              {(["open", "history"] as const).map(tab => (
                <button key={tab} onClick={() => setBottomTab(tab)}
                  className={`py-2.5 text-xs font-bold border-b-2 transition-all capitalize ${
                    bottomTab === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}>
                  {tab === "open" ? "Open Orders" : "Order History"}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto">
              {bottomTab === "open" ? <OpenOrdersTable symbol={sym} /> : <OrderHistoryTable />}
            </div>
          </div>
        </div>

        {/* Order book */}
        <div className="hidden lg:flex w-56 border-r border-border/50 flex-col min-h-0">
          <div className="px-3 py-2 border-b border-border/50 bg-muted/10 shrink-0">
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Order Book</span>
          </div>
          <div className="flex-1 overflow-hidden">
            <OrderBook symbol={sym} />
          </div>
        </div>

        {/* Recent trades */}
        <div className="hidden xl:flex w-44 border-r border-border/50 flex-col min-h-0">
          <div className="px-3 py-2 border-b border-border/50 bg-muted/10 shrink-0">
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Recent Trades</span>
          </div>
          <div className="flex-1 overflow-hidden">
            <RecentTrades symbol={sym} />
          </div>
        </div>

        {/* Order form */}
        <div className="w-72 shrink-0 overflow-hidden border-l border-border/50 flex flex-col">
          <div className="px-4 py-2 border-b border-border/50 bg-muted/10 shrink-0">
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Place Order</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            <OrderForm symbol={sym} />
          </div>
        </div>
      </div>
    </div>
  );
}
