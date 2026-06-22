import { useState } from "react";
import { useChangePassword, useGetSecuritySettings, useGetLoginHistory } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { UserLayout } from "@/components/layout/UserLayout";
import {
  Shield, Eye, EyeOff, CheckCircle2, XCircle, Monitor, Smartphone, Tablet,
  Globe, KeyRound, Lock, AlertTriangle, Smartphone as PhoneIcon,
  MailCheck, LogOut, RefreshCw, Activity, Clock, Fingerprint,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

function ScoreRing({ score, size = 80 }: { score: number; size?: number }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const pct = score / 100;
  const color = score >= 70 ? "#10b981" : score >= 40 ? "#f59e0b" : "#ef4444";
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={8} className="text-muted/30" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={8}
        strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} strokeLinecap="round"
        style={{ transition: "stroke-dashoffset 0.6s ease" }} />
    </svg>
  );
}

function DeviceIcon({ device }: { device?: string | null }) {
  const d = (device ?? "").toLowerCase();
  if (d.includes("mobile") || d.includes("phone")) return <Smartphone className="h-4 w-4" />;
  if (d.includes("tablet") || d.includes("ipad")) return <Tablet className="h-4 w-4" />;
  return <Monitor className="h-4 w-4" />;
}

function timeAgo(date: string | Date) {
  const diff = Date.now() - new Date(date).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function SecurityPage() {
  const { toast } = useToast();
  const { logout } = useAuth();
  const changePasswordMutation = useChangePassword();

  const { data: security } = useGetSecuritySettings();
  const [sessions, setSessions] = useState<any[]>([]);
  const refetchSessions = async () => {
    try {
      const token = localStorage.getItem("zbx_access_token");
      const res = await fetch("/api/v1/user/sessions", { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setSessions(await res.json());
    } catch {}
  };
  const { data: loginHistory } = useGetLoginHistory();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [terminatingId, setTerminatingId] = useState<string | null>(null);
  const [terminatingAll, setTerminatingAll] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  const securityScore = (security as any)?.securityScore ?? 0;
  const riskScore = (security as any)?.riskScore ?? 0;

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({ title: "Passwords don't match", variant: "destructive" });
      return;
    }
    changePasswordMutation.mutate({ data: { currentPassword, newPassword } }, {
      onSuccess: () => {
        toast({ title: "Password changed", description: "Your password has been updated" });
        setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      },
      onError: (err: any) => toast({ title: "Failed", description: err?.message || "Check your current password", variant: "destructive" }),
    });
  };

  const terminateSession = async (sessionId: string) => {
    setTerminatingId(sessionId);
    try {
      const token = localStorage.getItem("zbx_access_token");
      await fetch(`/api/v1/user/sessions/${sessionId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      await refetchSessions();
      toast({ title: "Session terminated" });
    } catch {
      toast({ title: "Failed to terminate session", variant: "destructive" });
    } finally {
      setTerminatingId(null);
    }
  };

  const terminateAllSessions = async () => {
    setTerminatingAll(true);
    try {
      const token = localStorage.getItem("zbx_access_token");
      await fetch("/api/v1/auth/logout-all", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      logout();
    } catch {
      toast({ title: "Failed", variant: "destructive" });
    } finally {
      setTerminatingAll(false);
    }
  };

  const sendVerification = async () => {
    setSendingVerification(true);
    try {
      const token = localStorage.getItem("zbx_access_token");
      await fetch("/api/v1/auth/send-verification", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      toast({ title: "Verification email sent", description: "Check your inbox" });
    } catch {
      toast({ title: "Failed to send email", variant: "destructive" });
    } finally {
      setSendingVerification(false);
    }
  };

  const sessionList = Array.isArray(sessions) ? sessions : [];
  const historyData = (loginHistory as any)?.data ?? [];

  const scoreLabel = securityScore >= 80 ? "Excellent" : securityScore >= 60 ? "Good" : securityScore >= 40 ? "Fair" : "Weak";
  const scoreColor = securityScore >= 80 ? "text-emerald-400" : securityScore >= 60 ? "text-blue-400" : securityScore >= 40 ? "text-yellow-400" : "text-red-400";

  return (
    <UserLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-black tracking-tight flex items-center gap-2">
            <Shield className="h-6 w-6 text-primary" /> Security Center
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Manage your account security, sessions and access</p>
        </div>

        {/* Score Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {/* Security Score */}
          <div className="glass-card col-span-2 p-5 flex items-center gap-5">
            <div className="relative shrink-0">
              <ScoreRing score={securityScore} size={80} />
              <div className="absolute inset-0 flex items-center justify-center">
                <span className={`text-lg font-black ${scoreColor}`}>{securityScore}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-widest font-medium">Security Score</p>
              <p className={`text-2xl font-black ${scoreColor}`}>{scoreLabel}</p>
              <p className="text-xs text-muted-foreground mt-1">Based on your security settings</p>
            </div>
          </div>

          {/* Risk Score */}
          <div className="glass-card p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className={`h-4 w-4 ${riskScore >= 60 ? "text-red-400" : riskScore >= 30 ? "text-yellow-400" : "text-emerald-400"}`} />
              <p className="text-xs text-muted-foreground uppercase tracking-widest font-medium">Risk Score</p>
            </div>
            <p className={`text-2xl font-black ${riskScore >= 60 ? "text-red-400" : riskScore >= 30 ? "text-yellow-400" : "text-emerald-400"}`}>{riskScore}</p>
            <p className="text-xs text-muted-foreground">{riskScore < 30 ? "Low risk" : riskScore < 60 ? "Medium risk" : "High risk"}</p>
          </div>

          {/* Active Sessions */}
          <div className="glass-card p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              <p className="text-xs text-muted-foreground uppercase tracking-widest font-medium">Sessions</p>
            </div>
            <p className="text-2xl font-black text-primary">{sessionList.length}</p>
            <p className="text-xs text-muted-foreground">Active devices</p>
          </div>
        </div>

        {/* Security Checklist */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground mb-4">Security Status</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              {
                icon: MailCheck, label: "Email Verified",
                ok: (security as any)?.emailVerified,
                action: !(security as any)?.emailVerified ? (
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={sendVerification} disabled={sendingVerification}>
                    {sendingVerification ? "Sending…" : "Verify now"}
                  </Button>
                ) : null,
              },
              { icon: PhoneIcon, label: "Phone Verified", ok: (security as any)?.phoneVerified, action: <Badge variant="outline" className="text-xs">Coming soon</Badge> },
              { icon: Fingerprint, label: "2FA Enabled", ok: (security as any)?.twoFactorEnabled, action: <Badge variant="outline" className="text-xs">Coming soon</Badge> },
              {
                icon: KeyRound, label: "Strong Password",
                ok: !!(security as any)?.lastPasswordChangedAt,
                desc: (security as any)?.lastPasswordChangedAt ? `Changed ${timeAgo((security as any).lastPasswordChangedAt)}` : "Never changed",
              },
              { icon: Globe, label: "Login Alerts", ok: (security as any)?.loginAlerts ?? true },
              { icon: Lock, label: "Withdrawal Confirmation", ok: (security as any)?.withdrawalConfirmation ?? true },
            ].map(({ icon: Icon, label, ok, action, desc }) => (
              <div key={label} className={`flex items-center justify-between p-3 rounded-xl border ${ok ? "border-emerald-500/20 bg-emerald-500/5" : "border-yellow-500/20 bg-yellow-500/5"}`}>
                <div className="flex items-center gap-3">
                  {ok ? <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" /> : <XCircle className="h-4 w-4 text-yellow-400 shrink-0" />}
                  <div>
                    <p className="text-xs font-semibold">{label}</p>
                    {desc && <p className="text-xs text-muted-foreground">{desc}</p>}
                  </div>
                </div>
                {action}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Change Password */}
          <div className="glass-card p-5">
            <div className="flex items-center gap-2 mb-4">
              <KeyRound className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Change Password</h2>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Current Password</Label>
                <div className="relative">
                  <Input type={showCurrent ? "text" : "password"} value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)} required
                    placeholder="••••••••" className="h-10 bg-muted/40 border-border/50 focus:border-primary pr-10 text-sm" />
                  <button type="button" onClick={() => setShowCurrent(!showCurrent)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                    {showCurrent ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">New Password</Label>
                <div className="relative">
                  <Input type={showNew ? "text" : "password"} value={newPassword}
                    onChange={e => setNewPassword(e.target.value)} required
                    placeholder="••••••••" className="h-10 bg-muted/40 border-border/50 focus:border-primary pr-10 text-sm" />
                  <button type="button" onClick={() => setShowNew(!showNew)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                    {showNew ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Confirm New Password</Label>
                <Input type="password" value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)} required
                  placeholder="••••••••"
                  className={`h-10 bg-muted/40 border-border/50 focus:border-primary text-sm ${confirmPassword && confirmPassword !== newPassword ? "border-red-500/50" : ""}`} />
                {confirmPassword && confirmPassword !== newPassword && (
                  <p className="text-xs text-red-400">Passwords do not match</p>
                )}
              </div>

              <Button type="submit" disabled={changePasswordMutation.isPending} className="w-full h-10 text-sm font-bold shadow-sm shadow-primary/20">
                {changePasswordMutation.isPending
                  ? <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />Updating…</span>
                  : "Update Password"}
              </Button>
            </form>
          </div>

          {/* 2FA */}
          <div className="glass-card p-5">
            <div className="flex items-center gap-2 mb-4">
              <Fingerprint className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Two-Factor Auth</h2>
            </div>
            <div className="space-y-4">
              {/* TOTP */}
              <div className="p-4 rounded-xl border border-border/50 bg-muted/20 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-bold">Authenticator App</p>
                  <p className="text-xs text-muted-foreground mt-1">Google Authenticator, Authy or any TOTP app</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge variant="outline" className="text-xs border-yellow-500/30 text-yellow-400">Coming soon</Badge>
                </div>
              </div>
              {/* Passkey */}
              <div className="p-4 rounded-xl border border-border/50 bg-muted/20 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-bold">Passkey (FIDO2)</p>
                  <p className="text-xs text-muted-foreground mt-1">WebAuthn biometric or hardware key</p>
                </div>
                <Badge variant="outline" className="text-xs border-yellow-500/30 text-yellow-400">Coming soon</Badge>
              </div>
              {/* SMS */}
              <div className="p-4 rounded-xl border border-border/50 bg-muted/20 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-bold">SMS / Mobile OTP</p>
                  <p className="text-xs text-muted-foreground mt-1">One-time code sent to your phone</p>
                </div>
                <Badge variant="outline" className="text-xs border-yellow-500/30 text-yellow-400">Coming soon</Badge>
              </div>
            </div>
          </div>
        </div>

        {/* Active Sessions */}
        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Active Sessions</h2>
              <Badge variant="secondary" className="text-xs">{sessionList.length}</Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => refetchSessions()}>
                <RefreshCw className="h-3 w-3 mr-1" /> Refresh
              </Button>
              {sessionList.length > 1 && (
                <Button variant="outline" size="sm" className="h-7 text-xs border-red-500/30 text-red-400 hover:text-red-300 hover:border-red-400/50"
                  onClick={terminateAllSessions} disabled={terminatingAll}>
                  <LogOut className="h-3 w-3 mr-1" />
                  {terminatingAll ? "Terminating…" : "Terminate All"}
                </Button>
              )}
            </div>
          </div>

          {sessionList.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">No active sessions found</div>
          ) : (
            <div className="space-y-2">
              {sessionList.map((s: any) => (
                <div key={s.id} className={`flex items-center justify-between p-4 rounded-xl border transition-colors ${s.isCurrent ? "border-primary/30 bg-primary/5" : "border-border/40 bg-muted/10 hover:border-border/60"}`}>
                  <div className="flex items-center gap-4">
                    <div className={`h-9 w-9 rounded-xl flex items-center justify-center ${s.isCurrent ? "bg-primary/10 border border-primary/20" : "bg-muted/40 border border-border/30"}`}>
                      <DeviceIcon device={s.device} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">{s.browser ?? "Unknown Browser"} on {s.os ?? "Unknown OS"}</p>
                        {s.isCurrent && <Badge variant="default" className="text-xs h-4 px-1.5">Current</Badge>}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><Globe className="h-3 w-3" />{s.ipAddress ?? "Unknown IP"}</span>
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{timeAgo(s.lastActivityAt)}</span>
                      </div>
                    </div>
                  </div>
                  {!s.isCurrent && (
                    <Button variant="ghost" size="sm" className="h-7 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10"
                      onClick={() => terminateSession(s.id)} disabled={terminatingId === s.id}>
                      <LogOut className="h-3 w-3 mr-1" />
                      {terminatingId === s.id ? "…" : "End"}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Login History */}
        <div className="glass-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Login History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/40">
                  <th className="text-left py-2 pr-4 text-muted-foreground font-medium uppercase tracking-wider">Status</th>
                  <th className="text-left py-2 pr-4 text-muted-foreground font-medium uppercase tracking-wider">Device</th>
                  <th className="text-left py-2 pr-4 text-muted-foreground font-medium uppercase tracking-wider">IP Address</th>
                  <th className="text-left py-2 pr-4 text-muted-foreground font-medium uppercase tracking-wider">Risk</th>
                  <th className="text-left py-2 text-muted-foreground font-medium uppercase tracking-wider">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {historyData.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">No login history</td></tr>
                ) : historyData.map((h: any) => (
                  <tr key={h.id} className="hover:bg-muted/10 transition-colors">
                    <td className="py-2.5 pr-4">
                      {h.success
                        ? <span className="flex items-center gap-1 text-emerald-400"><CheckCircle2 className="h-3 w-3" />Success</span>
                        : <span className="flex items-center gap-1 text-red-400"><XCircle className="h-3 w-3" />Failed</span>}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="flex items-center gap-1">
                        <DeviceIcon device={h.device} />
                        <span className="text-muted-foreground">{h.browser ?? h.device ?? "Unknown"}</span>
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-muted-foreground">{h.ip ?? "–"}</td>
                    <td className="py-2.5 pr-4">
                      <span className={`font-mono ${(h.riskScore ?? 0) >= 60 ? "text-red-400" : (h.riskScore ?? 0) >= 30 ? "text-yellow-400" : "text-emerald-400"}`}>
                        {h.riskScore ?? 0}
                      </span>
                    </td>
                    <td className="py-2.5 text-muted-foreground">{timeAgo(h.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </UserLayout>
  );
}
