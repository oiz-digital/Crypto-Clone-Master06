import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useResetPassword } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { CandlestickChart, ArrowLeft, KeyRound, Eye, EyeOff, CheckCircle2, XCircle, Loader2 } from "lucide-react";

export default function ResetPasswordPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const resetMutation = useResetPassword();

  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [success, setSuccess] = useState(false);
  const [tokenStatus, setTokenStatus] = useState<"checking" | "valid" | "invalid">("checking");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("token");
    if (!t) { setTokenStatus("invalid"); return; }
    setToken(t);
    fetch(`/api/v1/auth/verify-reset-token?token=${encodeURIComponent(t)}`)
      .then(r => r.json())
      .then(d => setTokenStatus(d.valid ? "valid" : "invalid"))
      .catch(() => setTokenStatus("invalid"));
  }, []);

  const strength = (() => {
    if (!password) return { label: "", color: "", width: "0%" };
    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    if (score <= 1) return { label: "Weak", color: "bg-red-500", width: "20%" };
    if (score <= 2) return { label: "Fair", color: "bg-yellow-500", width: "40%" };
    if (score <= 3) return { label: "Good", color: "bg-blue-500", width: "65%" };
    if (score <= 4) return { label: "Strong", color: "bg-emerald-500", width: "85%" };
    return { label: "Excellent", color: "bg-emerald-400", width: "100%" };
  })();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      toast({ title: "Passwords don't match", variant: "destructive" });
      return;
    }
    if (password.length < 8) {
      toast({ title: "Password too short", description: "Must be at least 8 characters", variant: "destructive" });
      return;
    }
    resetMutation.mutate({ data: { token, password } }, {
      onSuccess: () => {
        setSuccess(true);
        setTimeout(() => setLocation("/auth/login"), 3000);
      },
      onError: (err: any) => {
        toast({ title: "Reset failed", description: err?.message || "Token may be invalid or expired", variant: "destructive" });
      }
    });
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-background relative overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-primary/5 rounded-full blur-[100px] pointer-events-none" />

      <div className="relative w-full max-w-sm space-y-8">
        <Link href="/" className="flex items-center gap-2 justify-center">
          <div className="h-8 w-8 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
            <CandlestickChart className="h-4 w-4 text-primary" />
          </div>
          <span className="font-black text-xl tracking-tighter">ZEB<span className="text-primary">VIX</span></span>
        </Link>

        {tokenStatus === "checking" && (
          <div className="text-center space-y-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto" />
            <p className="text-sm text-muted-foreground">Verifying reset link…</p>
          </div>
        )}

        {tokenStatus === "invalid" && (
          <div className="text-center space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto">
              <XCircle className="h-7 w-7 text-red-400" />
            </div>
            <h2 className="text-2xl font-black tracking-tight">Link expired</h2>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto">
              This reset link is invalid or has already been used. Request a new one.
            </p>
            <Button asChild className="w-full h-11 font-bold">
              <Link href="/auth/forgot-password">Request new link</Link>
            </Button>
          </div>
        )}

        {tokenStatus === "valid" && !success && (
          <>
            <div className="text-center">
              <div className="h-14 w-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-4">
                <KeyRound className="h-7 w-7 text-primary" />
              </div>
              <h2 className="text-2xl font-black tracking-tight">Set new password</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Choose a strong password for your account.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label className="text-sm font-medium">New Password</Label>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="h-11 bg-muted/40 border-border/50 focus:border-primary pr-10"
                  />
                  <button type="button" onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {password && (
                  <div className="space-y-1.5">
                    <div className="h-1 rounded-full bg-muted overflow-hidden">
                      <div className={`h-full rounded-full transition-all duration-300 ${strength.color}`} style={{ width: strength.width }} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Strength: <span className="font-medium text-foreground">{strength.label}</span>
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">Confirm Password</Label>
                <div className="relative">
                  <Input
                    type={showConfirm ? "text" : "password"}
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    required
                    placeholder="••••••••"
                    className={`h-11 bg-muted/40 border-border/50 focus:border-primary pr-10 ${confirm && confirm !== password ? "border-red-500/50" : ""}`}
                  />
                  <button type="button" onClick={() => setShowConfirm(!showConfirm)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {confirm && confirm !== password && (
                  <p className="text-xs text-red-400">Passwords do not match</p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-muted/30 border border-border/40 text-xs text-muted-foreground space-y-1">
                <p className={password.length >= 8 ? "text-emerald-400" : ""}>✓ At least 8 characters</p>
                <p className={/[A-Z]/.test(password) ? "text-emerald-400" : ""}>✓ One uppercase letter</p>
                <p className={/[0-9]/.test(password) ? "text-emerald-400" : ""}>✓ One number</p>
              </div>

              <Button type="submit" className="w-full h-11 font-bold shadow-lg shadow-primary/20" disabled={resetMutation.isPending}>
                {resetMutation.isPending
                  ? <span className="flex items-center gap-2"><span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />Resetting…</span>
                  : "Reset Password"}
              </Button>
            </form>
          </>
        )}

        {success && (
          <div className="text-center space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-7 w-7 text-emerald-400" />
            </div>
            <h2 className="text-2xl font-black tracking-tight">Password reset!</h2>
            <p className="text-sm text-muted-foreground">
              Your password has been updated. Redirecting you to sign in…
            </p>
          </div>
        )}

        <div className="text-center">
          <Link href="/auth/login" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-4 w-4" /> Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
