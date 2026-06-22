import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useLoginUser } from "@workspace/api-client-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { CandlestickChart, Eye, EyeOff, ArrowRight, Shield, Zap, TrendingUp } from "lucide-react";

export default function LoginPage() {
  const [, setLocation] = useLocation();
  const { login } = useAuth();
  const { toast } = useToast();
  const loginMutation = useLoginUser();

  const [email, setEmail] = useState("demo@zebvix.com");
  const [password, setPassword] = useState("Demo@123456");
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loginMutation.mutate({ data: { email, password } }, {
      onSuccess: (data) => {
        login({ accessToken: data.accessToken, refreshToken: data.refreshToken }, data.user);
        setLocation("/dashboard");
      },
      onError: (err: any) => {
        toast({ title: "Login failed", description: err?.message || "Invalid credentials", variant: "destructive" });
      }
    });
  };

  return (
    <div className="min-h-screen flex">
      {/* Left — Brand panel */}
      <div className="hidden lg:flex lg:w-1/2 xl:w-[55%] flex-col justify-between p-12 bg-gradient-to-br from-[hsl(224,71%,3%)] via-[hsl(220,60%,6%)] to-[hsl(221,70%,4%)] relative overflow-hidden border-r border-border/50">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-primary/8 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-[300px] h-[300px] bg-blue-800/8 rounded-full blur-[80px] pointer-events-none" />

        <Link href="/" className="relative flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
            <CandlestickChart className="h-5 w-5 text-primary" />
          </div>
          <span className="font-black text-2xl tracking-tighter text-white">ZEB<span className="text-primary">VIX</span></span>
        </Link>

        <div className="relative space-y-10">
          <div>
            <h1 className="text-4xl xl:text-5xl font-black tracking-tighter text-white leading-tight">
              The Professional<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-primary">Trading Terminal</span>
            </h1>
            <p className="mt-4 text-gray-400 text-base leading-relaxed max-w-md">
              Institutional-grade execution. Microsecond latency. Built for traders who demand more.
            </p>
          </div>

          <div className="space-y-3">
            {[
              { icon: Zap, label: "Sub-2ms Order Execution", desc: "Matching engine built for speed" },
              { icon: Shield, label: "Cold Storage Security", desc: "100% assets in air-gapped vaults" },
              { icon: TrendingUp, label: "Deep Liquidity Pools", desc: "Minimal slippage on large orders" },
            ].map(({ icon: Icon, label, desc }) => (
              <div key={label} className="flex items-center gap-4 p-4 rounded-xl bg-white/4 border border-white/6 hover:border-primary/20 transition-colors">
                <div className="h-10 w-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <Icon className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white/90">{label}</div>
                  <div className="text-xs text-gray-500">{desc}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {[
              { symbol: "BTC", price: "67,842", change: "+2.34" },
              { symbol: "ETH", price: "3,521", change: "+1.87" },
              { symbol: "SOL", price: "178.32", change: "+5.21" },
            ].map(t => (
              <div key={t.symbol} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/4 border border-white/6 text-xs font-mono">
                <span className="font-bold text-white/80">{t.symbol}</span>
                <span className="text-white/50">${t.price}</span>
                <span className="text-emerald-400 font-semibold">{t.change}%</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-gray-600">© 2026 Zebvix Exchange. All rights reserved.</p>
      </div>

      {/* Right — Form */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 sm:px-12 py-12 bg-background">
        <div className="lg:hidden mb-8">
          <Link href="/" className="flex items-center gap-2">
            <CandlestickChart className="h-6 w-6 text-primary" />
            <span className="font-black text-xl tracking-tighter">ZEB<span className="text-primary">VIX</span></span>
          </Link>
        </div>

        <div className="w-full max-w-sm space-y-8">
          <div>
            <h2 className="text-2xl font-black tracking-tight">Welcome back</h2>
            <p className="mt-1 text-sm text-muted-foreground">Sign in to your trading account</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium">Email address</Label>
              <Input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@example.com"
                className="h-11 bg-muted/40 border-border/50 focus:border-primary transition-colors" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-sm font-medium">Password</Label>
                <Link href="/auth/forgot-password" className="text-xs font-medium text-primary hover:text-primary/80 transition-colors">Forgot password?</Link>
              </div>
              <div className="relative">
                <Input id="password" type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required
                  className="h-11 bg-muted/40 border-border/50 focus:border-primary transition-colors pr-10" />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" className="w-full h-11 font-bold text-sm shadow-lg shadow-primary/20 hover:shadow-primary/30 transition-all" disabled={loginMutation.isPending}>
              {loginMutation.isPending
                ? <span className="flex items-center gap-2"><span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />Signing in...</span>
                : <span className="flex items-center gap-2">Sign In <ArrowRight className="h-4 w-4" /></span>}
            </Button>
          </form>

          <p className="text-sm text-center text-muted-foreground">
            No account?{" "}
            <Link href="/auth/register" className="font-semibold text-primary hover:text-primary/80 transition-colors">Create one free</Link>
          </p>

          <div className="p-3 rounded-xl bg-muted/30 border border-border/40 text-xs text-muted-foreground text-center">
            Demo credentials pre-filled — just click Sign In
          </div>
        </div>
      </div>
    </div>
  );
}
