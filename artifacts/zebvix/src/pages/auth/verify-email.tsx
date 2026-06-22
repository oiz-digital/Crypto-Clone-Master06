import { useState, useEffect } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { CandlestickChart, MailCheck, CheckCircle2, XCircle, Loader2 } from "lucide-react";

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<"checking" | "success" | "error">("checking");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token) { setStatus("error"); return; }

    const acc = localStorage.getItem("zbx_access_token");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (acc) headers["Authorization"] = `Bearer ${acc}`;

    fetch("/api/v1/auth/verify-email", {
      method: "POST",
      headers,
      body: JSON.stringify({ token }),
    })
      .then(r => r.json())
      .then(d => {
        if (d.message === "Email verified successfully") setStatus("success");
        else setStatus("error");
      })
      .catch(() => setStatus("error"));
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-background relative overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-primary/5 rounded-full blur-[100px] pointer-events-none" />

      <div className="relative w-full max-w-sm space-y-8 text-center">
        <Link href="/" className="flex items-center gap-2 justify-center">
          <div className="h-8 w-8 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
            <CandlestickChart className="h-4 w-4 text-primary" />
          </div>
          <span className="font-black text-xl tracking-tighter">ZEB<span className="text-primary">VIX</span></span>
        </Link>

        {status === "checking" && (
          <div className="space-y-4">
            <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto" />
            <h2 className="text-2xl font-black tracking-tight">Verifying email…</h2>
            <p className="text-sm text-muted-foreground">Please wait while we verify your email address.</p>
          </div>
        )}

        {status === "success" && (
          <div className="space-y-4">
            <div className="h-16 w-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
            </div>
            <h2 className="text-2xl font-black tracking-tight">Email verified!</h2>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto">
              Your email address has been successfully verified. Your account security score has been updated.
            </p>
            <Button asChild className="w-full h-11 font-bold shadow-lg shadow-primary/20">
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4">
            <div className="h-16 w-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto">
              <XCircle className="h-8 w-8 text-red-400" />
            </div>
            <h2 className="text-2xl font-black tracking-tight">Verification failed</h2>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto">
              This verification link is invalid or has already been used. You can request a new one from your security settings.
            </p>
            <div className="flex flex-col gap-2">
              <Button asChild className="w-full h-11 font-bold">
                <Link href="/security">Go to Security Settings</Link>
              </Button>
              <Button asChild variant="ghost" className="w-full h-11">
                <Link href="/auth/login">Sign In</Link>
              </Button>
            </div>
          </div>
        )}

        {status !== "checking" && (
          <div className="flex items-center gap-2 justify-center p-3 rounded-xl bg-muted/30 border border-border/40">
            <MailCheck className="h-4 w-4 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">Zebvix uses 256-bit encryption to protect your account</p>
          </div>
        )}
      </div>
    </div>
  );
}
