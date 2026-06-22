import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useGetReferralInfo } from "@workspace/api-client-react";
import { formatPrice } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Users, Copy, Gift, TrendingUp, Share2, Zap } from "lucide-react";

export default function ReferralPage() {
  const { toast } = useToast();
  const { data: refInfo, isLoading } = useGetReferralInfo();

  const referralLink = typeof window !== "undefined" && refInfo
    ? `${window.location.origin}/auth/register?ref=${refInfo.referralCode}`
    : "";

  const copyToClipboard = (text: string, label = "Copied to clipboard") => {
    navigator.clipboard.writeText(text);
    toast({ title: label });
  };

  const StatCard = ({ icon: Icon, label, value, accent }: { icon: any; label: string; value: React.ReactNode; accent: string }) => (
    <Card className="glass-card">
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${accent}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
        <div className="text-2xl font-black font-mono">{value}</div>
        <div className="text-xs text-muted-foreground mt-1">{label}</div>
      </CardContent>
    </Card>
  );

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <Gift className="h-5 w-5 text-primary" /> Referral Program
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Invite friends and earn up to 40% of their trading fees</p>
          </div>
        </div>

        {/* Hero Banner */}
        <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-6">
          <div className="absolute right-4 top-4 opacity-10">
            <Share2 className="h-24 w-24 text-primary" />
          </div>
          <div className="relative z-10">
            <div className="flex items-center gap-2 mb-2">
              <Zap className="h-5 w-5 text-primary" />
              <span className="text-sm font-bold text-primary uppercase tracking-wider">Limited Time Bonus</span>
            </div>
            <h2 className="text-2xl font-black mb-1">Earn 20% Commission</h2>
            <p className="text-sm text-muted-foreground max-w-md">Every time a friend you referred makes a trade, you earn 20% of their trading fee — automatically credited to your wallet.</p>
          </div>
        </div>

        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            icon={Gift}
            label="Commission Rate"
            value="20%"
            accent="bg-primary/10 text-primary"
          />
          <StatCard
            icon={Users}
            label="Total Referrals"
            value={isLoading ? <Skeleton className="h-8 w-12" /> : (refInfo?.totalReferrals ?? 0)}
            accent="bg-blue-500/10 text-blue-400"
          />
          <StatCard
            icon={TrendingUp}
            label="Total Earnings"
            value={isLoading ? <Skeleton className="h-8 w-24" /> : (
              <span className="text-emerald-400">${formatPrice(refInfo?.totalEarningsUsdt ?? 0)}</span>
            )}
            accent="bg-emerald-500/10 text-emerald-400"
          />
        </div>

        {/* Share section */}
        <Card className="glass-card">
          <CardHeader className="py-4 px-5 border-b border-border/50">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Share2 className="h-4 w-4 text-primary" /> Your Referral Details
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Referral Link</label>
              <div className="flex gap-2">
                <Input readOnly value={isLoading ? "Loading..." : referralLink}
                  className="text-sm bg-muted/40 border-border/50 font-mono h-10" />
                <Button variant="outline" onClick={() => copyToClipboard(referralLink, "Link copied!")}
                  className="shrink-0 gap-2 font-bold h-10" disabled={!referralLink}>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Referral Code</label>
              <div className="flex gap-2 items-center">
                <div className="flex-1 h-10 px-4 rounded-lg border border-border/50 bg-muted/40 flex items-center">
                  <span className="font-mono text-sm font-bold tracking-widest">
                    {isLoading ? <Skeleton className="h-5 w-24" /> : refInfo?.referralCode ?? "—"}
                  </span>
                </div>
                <Button variant="outline" onClick={() => copyToClipboard(refInfo?.referralCode ?? "", "Code copied!")}
                  className="shrink-0 gap-2 font-bold h-10" disabled={isLoading || !refInfo?.referralCode}>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-border/50 bg-muted/20">
              <h4 className="text-xs font-bold mb-2 uppercase tracking-wider text-muted-foreground">How it works</h4>
              <div className="space-y-2">
                {[
                  ["1.", "Share your unique link or code with friends"],
                  ["2.", "They register using your link and start trading"],
                  ["3.", "You earn 20% of every trading fee they pay — forever"],
                ].map(([step, desc]) => (
                  <div key={step} className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="font-bold text-primary">{step}</span>
                    <span>{desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
