import { useState, useEffect } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { useGetExchangeSettings, useUpdateExchangeSettings } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Settings, Globe, Percent, Sliders, Gift, AlertTriangle } from "lucide-react";

export default function AdminSettings() {
  const { toast } = useToast();
  const { data: settings, isLoading } = useGetExchangeSettings();
  const updateSettings = useUpdateExchangeSettings();

  const [formData, setFormData] = useState({
    exchangeName: "",
    supportEmail: "",
    makerFeePercent: "0",
    takerFeePercent: "0",
    maintenanceMode: false,
    registrationEnabled: true,
    tradingEnabled: true,
    referralEnabled: true,
    referralRewardPercent: "0",
  });

  useEffect(() => {
    if (settings) {
      setFormData({
        exchangeName: settings.exchangeName,
        supportEmail: settings.supportEmail,
        makerFeePercent: settings.makerFeePercent.toString(),
        takerFeePercent: settings.takerFeePercent.toString(),
        maintenanceMode: settings.maintenanceMode,
        registrationEnabled: settings.registrationEnabled,
        tradingEnabled: settings.tradingEnabled,
        referralEnabled: settings.referralEnabled,
        referralRewardPercent: settings.referralRewardPercent.toString(),
      });
    }
  }, [settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings.mutate({
      data: {
        ...formData,
        makerFeePercent: parseFloat(formData.makerFeePercent),
        takerFeePercent: parseFloat(formData.takerFeePercent),
        referralRewardPercent: parseFloat(formData.referralRewardPercent),
      }
    }, {
      onSuccess: () => toast({ title: "Settings saved successfully" }),
      onError: (err: any) => toast({ title: "Failed to save settings", description: err.message, variant: "destructive" })
    });
  };

  if (isLoading) {
    return (
      <AdminLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-[500px] w-full rounded-xl" />
        </div>
      </AdminLayout>
    );
  }

  const ToggleRow = ({ label, description, checked, onChange, danger }: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void; danger?: boolean }) => (
    <div className={`flex items-center justify-between p-4 rounded-lg border transition-colors ${danger && checked ? "border-red-500/30 bg-red-500/5" : "border-border/50 bg-muted/20"}`}>
      <div>
        <div className={`text-sm font-semibold ${danger ? "text-red-400" : ""}`}>{label}</div>
        <div className="text-xs text-muted-foreground mt-0.5">{description}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );

  return (
    <AdminLayout>
      <form onSubmit={handleSubmit}>
        <div className="flex flex-col gap-6">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
                <Settings className="h-5 w-5 text-primary" /> Exchange Settings
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">Global platform configuration</p>
            </div>
            <Button type="submit" disabled={updateSettings.isPending} className="font-bold shadow-lg shadow-primary/20">
              {updateSettings.isPending ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  Saving...
                </span>
              ) : "Save Settings"}
            </Button>
          </div>

          {formData.maintenanceMode && (
            <div className="flex items-center gap-3 p-4 rounded-xl border border-red-500/20 bg-red-500/5">
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0" />
              <div>
                <div className="text-sm font-bold text-red-400">Maintenance Mode Active</div>
                <div className="text-xs text-muted-foreground">The exchange frontend is currently disabled for all users.</div>
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* General */}
            <Card className="glass-card">
              <CardHeader className="py-4 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Globe className="h-4 w-4 text-primary" /> General
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-medium">Exchange Name</Label>
                  <Input value={formData.exchangeName}
                    onChange={e => setFormData({ ...formData, exchangeName: e.target.value })}
                    className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary" required />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-medium">Support Email</Label>
                  <Input type="email" value={formData.supportEmail}
                    onChange={e => setFormData({ ...formData, supportEmail: e.target.value })}
                    className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary" required />
                </div>
              </CardContent>
            </Card>

            {/* Fees */}
            <Card className="glass-card">
              <CardHeader className="py-4 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Percent className="h-4 w-4 text-primary" /> Fee Structure
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-medium">Maker Fee (%)</Label>
                  <div className="relative">
                    <Input type="number" step="0.01" min="0" max="100"
                      value={formData.makerFeePercent}
                      onChange={e => setFormData({ ...formData, makerFeePercent: e.target.value })}
                      className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary pr-8" required />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-medium">Taker Fee (%)</Label>
                  <div className="relative">
                    <Input type="number" step="0.01" min="0" max="100"
                      value={formData.takerFeePercent}
                      onChange={e => setFormData({ ...formData, takerFeePercent: e.target.value })}
                      className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary pr-8" required />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                  <p className="text-[10px] text-muted-foreground">Fees are applied as a percentage of each trade's notional value. Maker fee applies to limit orders, taker fee to market orders.</p>
                </div>
              </CardContent>
            </Card>

            {/* Platform Controls */}
            <Card className="glass-card">
              <CardHeader className="py-4 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-primary" /> Platform Controls
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-3">
                <ToggleRow
                  label="Trading Enabled"
                  description="Allow users to place buy and sell orders"
                  checked={formData.tradingEnabled}
                  onChange={c => setFormData({ ...formData, tradingEnabled: c })}
                />
                <ToggleRow
                  label="Registration Enabled"
                  description="Allow new accounts to be created"
                  checked={formData.registrationEnabled}
                  onChange={c => setFormData({ ...formData, registrationEnabled: c })}
                />
                <ToggleRow
                  label="Maintenance Mode"
                  description="Take the exchange offline for all users"
                  checked={formData.maintenanceMode}
                  onChange={c => setFormData({ ...formData, maintenanceMode: c })}
                  danger
                />
              </CardContent>
            </Card>

            {/* Referral */}
            <Card className="glass-card">
              <CardHeader className="py-4 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Gift className="h-4 w-4 text-primary" /> Referral Program
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <ToggleRow
                  label="Referrals Enabled"
                  description="Allow users to earn commissions by inviting friends"
                  checked={formData.referralEnabled}
                  onChange={c => setFormData({ ...formData, referralEnabled: c })}
                />
                <div className="space-y-2">
                  <Label className="text-xs font-medium">Reward Rate (% of trading fees)</Label>
                  <div className="relative">
                    <Input type="number" step="1" min="0" max="100"
                      value={formData.referralRewardPercent}
                      onChange={e => setFormData({ ...formData, referralRewardPercent: e.target.value })}
                      className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary pr-8"
                      disabled={!formData.referralEnabled} />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </AdminLayout>
  );
}
