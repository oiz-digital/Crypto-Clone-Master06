import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useListOpenOrders, useListOrderHistory, useCancelOrder } from "@workspace/api-client-react";
import { formatPrice, formatDate } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, X } from "lucide-react";

export default function OrdersPage() {
  const [activeTab, setActiveTab] = useState("open");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: openOrders, isLoading: loadingOpen } = useListOpenOrders();
  const { data: orderHistory, isLoading: loadingHistory } = useListOrderHistory({ limit: 50 });
  const cancelOrder = useCancelOrder();

  const openList = Array.isArray(openOrders) ? openOrders : [];
  const historyList = (orderHistory as any)?.data ?? [];

  const handleCancel = (id: string) => {
    cancelOrder.mutate({ orderId: id } as any, {
      onSuccess: () => {
        toast({ title: "Order cancelled" });
        queryClient.invalidateQueries({ queryKey: ["/api/v1/order/open"] });
      },
      onError: (err: any) => toast({ title: "Failed to cancel", description: err.message, variant: "destructive" })
    });
  };

  const TableHeader = ({ open }: { open: boolean }) => (
    <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
      <tr>
        <th className="px-5 py-3 text-left font-semibold">Date</th>
        <th className="px-5 py-3 text-left font-semibold">Pair</th>
        <th className="px-5 py-3 text-left font-semibold">Type</th>
        <th className="px-5 py-3 text-left font-semibold">Side</th>
        <th className="px-5 py-3 text-right font-semibold">Price</th>
        <th className="px-5 py-3 text-right font-semibold">Amount</th>
        <th className="px-5 py-3 text-right font-semibold">Filled</th>
        <th className="px-5 py-3 text-center font-semibold">{open ? "Action" : "Status"}</th>
      </tr>
    </thead>
  );

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-primary" /> Orders
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage open orders and view history</p>
          </div>
          {openList.length > 0 && (
            <div className="px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-xs font-bold text-primary">
              {openList.length} open
            </div>
          )}
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="p-1 h-auto rounded-xl bg-muted/50 border border-border/50 w-fit">
            <TabsTrigger value="open" className="rounded-lg text-sm font-medium gap-2">
              Open Orders
              {openList.length > 0 && (
                <span className="h-5 min-w-5 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                  {openList.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="history" className="rounded-lg text-sm font-medium">Order History</TabsTrigger>
          </TabsList>

          <TabsContent value="open" className="mt-4">
            <Card className="glass-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <TableHeader open={true} />
                  <tbody className="divide-y divide-border/50">
                    {loadingOpen ? (
                      Array.from({ length: 4 }).map((_, i) => (
                        <tr key={i}><td colSpan={8} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                      ))
                    ) : openList.length === 0 ? (
                      <tr><td colSpan={8} className="py-14 text-center text-sm text-muted-foreground">No open orders — all quiet on the market</td></tr>
                    ) : openList.map((order: any) => (
                      <tr key={order.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(order.createdAt)}</td>
                        <td className="px-5 py-3 font-bold font-mono text-xs">{order.symbol}</td>
                        <td className="px-5 py-3 text-xs text-muted-foreground uppercase">{order.type}</td>
                        <td className={`px-5 py-3 font-bold text-xs ${order.side === "BUY" || order.side === "buy" ? "text-emerald-400" : "text-red-400"}`}>
                          {order.side}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs">${formatPrice(order.price)}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs">{order.amount ?? order.quantity}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs">
                          {order.filledAmount && order.amount
                            ? `${(parseFloat(order.filledAmount) / parseFloat(order.amount) * 100).toFixed(1)}%`
                            : "0%"}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-400 hover:bg-red-500/10 hover:text-red-400"
                            onClick={() => handleCancel(order.id)} disabled={cancelOrder.isPending}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <Card className="glass-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <TableHeader open={false} />
                  <tbody className="divide-y divide-border/50">
                    {loadingHistory ? (
                      Array.from({ length: 6 }).map((_, i) => (
                        <tr key={i}><td colSpan={8} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                      ))
                    ) : historyList.length === 0 ? (
                      <tr><td colSpan={8} className="py-14 text-center text-sm text-muted-foreground">No order history yet</td></tr>
                    ) : historyList.map((order: any) => (
                      <tr key={order.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3 text-xs text-muted-foreground">{formatDate(order.createdAt)}</td>
                        <td className="px-5 py-3 font-bold font-mono text-xs">{order.symbol}</td>
                        <td className="px-5 py-3 text-xs text-muted-foreground uppercase">{order.type}</td>
                        <td className={`px-5 py-3 font-bold text-xs ${order.side === "BUY" || order.side === "buy" ? "text-emerald-400" : "text-red-400"}`}>
                          {order.side}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs">${formatPrice(order.price)}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs">{order.amount ?? order.quantity}</td>
                        <td className="px-5 py-3 text-right font-mono text-xs">{order.filledAmount ?? "-"}</td>
                        <td className="px-5 py-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            order.status === "FILLED" || order.status === "filled" ? "bg-emerald-500/10 text-emerald-400" :
                            order.status === "CANCELED" || order.status === "cancelled" ? "bg-red-500/10 text-red-400/70" :
                            "bg-yellow-500/10 text-yellow-500"
                          }`}>
                            {order.status}
                          </span>
                        </td>
                      </tr>
                    ))}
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
