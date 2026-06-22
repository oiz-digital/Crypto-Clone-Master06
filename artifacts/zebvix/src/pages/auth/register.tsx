import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useRegisterUser } from "@workspace/api-client-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { CandlestickChart, Eye, EyeOff, ArrowRight, CheckCircle2 } from "lucide-react";

export default function RegisterPage() {
  const [, setLocation] = useLocation();
  const { login } = useAuth();
  const { toast } = useToast();
  const registerMutation = useRegisterUser();

  const [form, setForm] = useState({ email: "", password: "", confirmPassword: "", firstName: "", lastName: "", referralCode: "" });
  const [showPassword, setShowPassword] = useState(false);

  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [field]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirmPassword) {
      toast({ title: "Passwords don't match", variant: "destructive" });
      return;
    }
    registerMutation.mutate({
      data: { email: form.email, password: form.password, firstName: form.firstName, lastName: form.lastName }
    }, {
      onSuccess: () => {
        toast({ title: "Account created! Please sign in." });
        setLocation("/auth/login");
      },
      onError: (err: any) => {
        toast({ title: "Registration failed", description: err?.message || "Please try again", variant: "destructive" });
      }
    });
  };

  const perks = [
    "Zero-fee deposits — ever",
    "Cold storage security from day one",
    "API access for algorithmic trading",
    "Sub-2ms institutional execution",
  ];

  return (
    <div className="min-h-screen flex">
      {/* Left — Brand */}
      <div className="hidden lg:flex lg:w-2/5 flex-col justify-between p-12 bg-gradient-to-br from-[hsl(224,71%,3%)] via-[hsl(220,60%,6%)] to-[hsl(221,70%,4%)] relative overflow-hidden border-r border-border/50">
        <div className="absolute top-0 left-0 w-full h-full bg-primary/4 pointer-events-none" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-primary/6 rounded-full blur-[100px] pointer-events-none" />

        <Link href="/" className="relative flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
            <CandlestickChart className="h-5 w-5 text-primary" />
          </div>
          <span className="font-black text-2xl tracking-tighter text-white">ZEB<span className="text-primary">VIX</span></span>
        </Link>

        <div className="relative space-y-8">
          <div>
            <h1 className="text-3xl xl:text-4xl font-black tracking-tighter text-white leading-tight">
              Trade like an institution.<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-primary">Starting now.</span>
            </h1>
            <p className="mt-4 text-gray-400 text-sm leading-relaxed">
              Free to open. No credit card. Start trading in under 2 minutes.
            </p>
          </div>

          <div className="space-y-3">
            {perks.map(p => (
              <div key={p} className="flex items-center gap-3">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="text-sm text-gray-300">{p}</span>
              </div>
            ))}
          </div>

          <div className="p-5 rounded-2xl bg-white/4 border border-white/6">
            <div className="text-xs text-gray-500 uppercase tracking-widest font-semibold mb-3">Platform Stats</div>
            <div className="grid grid-cols-2 gap-4">
              {[
                { label: "Traders", value: "1.2M+" },
                { label: "Daily Volume", value: "$4.8B" },
                { label: "Countries", value: "180+" },
                { label: "Uptime", value: "99.99%" },
              ].map(s => (
                <div key={s.label}>
                  <div className="text-xl font-black font-mono text-white">{s.value}</div>
                  <div className="text-xs text-gray-500">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <p className="relative text-xs text-gray-600">© 2026 Zebvix Exchange. All rights reserved.</p>
      </div>

      {/* Right — Form */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 sm:px-10 py-10 bg-background overflow-y-auto">
        <div className="lg:hidden mb-6">
          <Link href="/" className="flex items-center gap-2">
            <CandlestickChart className="h-6 w-6 text-primary" />
            <span className="font-black text-xl tracking-tighter">ZEB<span className="text-primary">VIX</span></span>
          </Link>
        </div>

        <div className="w-full max-w-sm space-y-7">
          <div>
            <h2 className="text-2xl font-black tracking-tight">Create your account</h2>
            <p className="mt-1 text-sm text-muted-foreground">Join over 1.2 million professional traders</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">First name</Label>
                <Input value={form.firstName} onChange={set("firstName")} placeholder="John" required
                  className="h-10 bg-muted/40 border-border/50 focus:border-primary transition-colors text-sm" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Last name</Label>
                <Input value={form.lastName} onChange={set("lastName")} placeholder="Doe" required
                  className="h-10 bg-muted/40 border-border/50 focus:border-primary transition-colors text-sm" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Email address</Label>
              <Input type="email" value={form.email} onChange={set("email")} placeholder="you@example.com" required
                className="h-10 bg-muted/40 border-border/50 focus:border-primary transition-colors text-sm" />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Password</Label>
              <div className="relative">
                <Input type={showPassword ? "text" : "password"} value={form.password} onChange={set("password")} placeholder="Min 8 characters" required
                  className="h-10 bg-muted/40 border-border/50 focus:border-primary transition-colors text-sm pr-10" />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Confirm password</Label>
              <Input type="password" value={form.confirmPassword} onChange={set("confirmPassword")} placeholder="Repeat password" required
                className="h-10 bg-muted/40 border-border/50 focus:border-primary transition-colors text-sm" />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Referral code <span className="text-muted-foreground/50">(optional)</span></Label>
              <Input value={form.referralCode} onChange={set("referralCode")} placeholder="Enter code"
                className="h-10 bg-muted/40 border-border/50 focus:border-primary transition-colors text-sm" />
            </div>

            <Button type="submit" className="w-full h-11 font-bold text-sm shadow-lg shadow-primary/20 hover:shadow-primary/30 transition-all mt-2" disabled={registerMutation.isPending}>
              {registerMutation.isPending
                ? <span className="flex items-center gap-2"><span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />Creating account...</span>
                : <span className="flex items-center gap-2">Create Account <ArrowRight className="h-4 w-4" /></span>}
            </Button>
          </form>

          <p className="text-sm text-center text-muted-foreground">
            Already have an account?{" "}
            <Link href="/auth/login" className="font-semibold text-primary hover:text-primary/80 transition-colors">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
