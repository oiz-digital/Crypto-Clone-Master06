import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useGetLoginHistory, useChangePassword } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { ShieldCheck, Smartphone, Globe, Lock, Eye, EyeOff } from "lucide-react";

export default function SecurityPage() {
  const { toast } = useToast();
  const changePassword = useChangePassword();
  const { data: loginHistory, isLoading: loadingHistory } = useGetLoginHistory({ limit: 10 });

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({ title: "Passwords do not match", variant: "destructive" });
      return;
    }
    changePassword.mutate({ data: { currentPassword, newPassword } }, {
      onSuccess: () => {
        toast({ title: "Password changed successfully" });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      },
      onError: (err: any) => toast({ title: "Failed to change password", description: err.message, variant: "destructive" })
    });
  };

  const loginLogs = (loginHistory as any)?.data ?? [];

  const PwField = ({ id, value, onChange, show, onToggle, label, placeholder }: any) => (
    <div className="space-y-2">
      <Label className="text-xs font-medium">{label}</Label>
      <div className="relative">
        <Input id={id} type={show ? "text" : "password"} value={value} onChange={onChange}
          placeholder={placeholder}
          className="h-10 text-sm pr-10 bg-muted/40 border-border/50 focus:border-primary transition-colors" required />
        <button type="button" onClick={onToggle}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" /> Security
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage your account security settings</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Change Password */}
          <Card className="glass-card h-fit">
            <CardHeader className="py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Lock className="h-4 w-4 text-primary" /> Change Password
              </CardTitle>
            </CardHeader>
            <form onSubmit={handlePasswordSubmit}>
              <CardContent className="p-5 space-y-4">
                <PwField id="current" value={currentPassword} onChange={(e: any) => setCurrentPassword(e.target.value)}
                  show={showCurrent} onToggle={() => setShowCurrent(v => !v)}
                  label="Current Password" placeholder="Enter current password" />
                <PwField id="new" value={newPassword} onChange={(e: any) => setNewPassword(e.target.value)}
                  show={showNew} onToggle={() => setShowNew(v => !v)}
                  label="New Password" placeholder="At least 8 characters" />
                <PwField id="confirm" value={confirmPassword} onChange={(e: any) => setConfirmPassword(e.target.value)}
                  show={showConfirm} onToggle={() => setShowConfirm(v => !v)}
                  label="Confirm New Password" placeholder="Repeat new password" />
                <Button type="submit" disabled={changePassword.isPending} className="w-full font-bold shadow-lg shadow-primary/20">
                  {changePassword.isPending ? (
                    <span className="flex items-center gap-2">
                      <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                      Updating...
                    </span>
                  ) : "Update Password"}
                </Button>
              </CardContent>
            </form>
          </Card>

          {/* 2FA */}
          <Card className="glass-card h-fit">
            <CardHeader className="py-4 px-5 border-b border-border/50">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" /> Two-Factor Authentication
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <div className="p-4 rounded-xl border border-border/50 bg-muted/30 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-sm">Authenticator App</div>
                  <div className="text-xs text-muted-foreground mt-0.5">Use Google Authenticator or similar</div>
                </div>
                <Button variant="outline" size="sm" disabled className="text-xs font-semibold">Coming Soon</Button>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                2FA adds an extra layer of protection. Once enabled, you'll need your authenticator app in addition to your password.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Login History */}
        <Card className="glass-card overflow-hidden">
          <CardHeader className="py-4 px-5 border-b border-border/50">
            <CardTitle className="text-sm font-bold">Recent Login Activity</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">Date &amp; Time</th>
                  <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Device / Browser</th>
                  <th className="px-5 py-3 text-left font-semibold">IP Address</th>
                  <th className="px-5 py-3 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {loadingHistory ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}><td colSpan={4} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                  ))
                ) : loginLogs.length === 0 ? (
                  <tr><td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">No login history</td></tr>
                ) : loginLogs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 text-xs">{formatDate(log.createdAt)}</td>
                    <td className="px-5 py-3 hidden sm:table-cell">
                      <div className="flex items-center gap-2">
                        {log.userAgent?.includes("Mobile")
                          ? <Smartphone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          : <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                        <span className="truncate max-w-[180px] text-xs text-muted-foreground">
                          {log.userAgent?.split(" ")[0]}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{log.ipAddress}</td>
                    <td className="px-5 py-3 text-right">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        log.isSuccess ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"
                      }`}>
                        {log.isSuccess ? "Success" : "Failed"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </DashboardLayout>
  );
}
