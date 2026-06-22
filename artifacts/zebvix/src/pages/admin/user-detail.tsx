import { useState, useEffect } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { useParams, Link } from "wouter";
import { useAdminGetUser, useAdminUpdateUser } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { ArrowLeft, UserCog, Shield, Mail, Phone, Calendar, Hash } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

function InfoField({ icon: Icon, label, value }: { icon: any; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/40">
      <div className="h-7 w-7 rounded-lg bg-muted/60 border border-border/50 flex items-center justify-center shrink-0 mt-0.5">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
      <div>
        <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">{label}</div>
        <div className="text-sm font-semibold mt-0.5">{value || <span className="text-muted-foreground/50">—</span>}</div>
      </div>
    </div>
  );
}

export default function AdminUserDetail() {
  const { id } = useParams();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: user, isLoading } = useAdminGetUser(id!);
  const updateUser = useAdminUpdateUser();

  const [role, setRole] = useState("user");
  const [status, setStatus] = useState("active");
  const [kycLevel, setKycLevel] = useState("none");

  useEffect(() => {
    if (user) {
      setRole(user.role);
      setStatus(user.status);
      setKycLevel(user.kycLevel);
    }
  }, [user]);

  const handleSave = () => {
    updateUser.mutate({ id: id!, data: { role: role as any, status: status as any, kycLevel: kycLevel as any } }, {
      onSuccess: () => {
        toast({ title: "User updated successfully" });
        queryClient.invalidateQueries({ queryKey: ["/api/v1/admin/users", id] });
      },
      onError: (err: any) => toast({ title: "Failed to update user", description: err.message, variant: "destructive" })
    });
  };

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6 max-w-4xl">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Link href="/admin/users">
            <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-muted/60">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <UserCog className="h-5 w-5 text-primary" /> User Detail
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {isLoading ? <Skeleton className="h-4 w-40 inline-block" /> : user?.email ?? "Unknown user"}
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : !user ? (
          <Card className="glass-card">
            <CardContent className="py-16 text-center text-muted-foreground">User not found</CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Profile Info */}
            <Card className="glass-card">
              <CardHeader className="py-4 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Mail className="h-4 w-4 text-primary" /> Profile Info
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-2">
                <div className="flex items-center gap-3 mb-4">
                  <div className="h-14 w-14 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-xl font-black text-primary">
                    {(user.email?.[0] ?? "U").toUpperCase()}
                  </div>
                  <div>
                    <div className="font-bold text-base">{user.firstName} {user.lastName}</div>
                    <div className="text-sm text-muted-foreground">{user.email}</div>
                    <div className="flex gap-1 mt-1">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${user.role === "admin" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                        {user.role}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        user.status === "active" ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"
                      }`}>
                        {user.status}
                      </span>
                    </div>
                  </div>
                </div>

                <InfoField icon={Mail} label="Email" value={user.email} />
                <InfoField icon={Phone} label="Phone" value={user.phone} />
                <InfoField icon={Calendar} label="Joined" value={formatDate(user.createdAt)} />
                <InfoField icon={Hash} label="Referral Code" value={<span className="font-mono">{user.referralCode}</span>} />
              </CardContent>
            </Card>

            {/* Access Controls */}
            <Card className="glass-card">
              <CardHeader className="py-4 px-5 border-b border-border/50">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary" /> Access &amp; Status
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Role</Label>
                  <Select value={role} onValueChange={setRole}>
                    <SelectTrigger className="h-10 bg-muted/40 border-border/50 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Account Status</Label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger className="h-10 bg-muted/40 border-border/50 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                      <SelectItem value="banned">Banned</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">KYC Level</Label>
                  <Select value={kycLevel} onValueChange={setKycLevel}>
                    <SelectTrigger className="h-10 bg-muted/40 border-border/50 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="level1">Level 1 — Basic</SelectItem>
                      <SelectItem value="level2">Level 2 — Full</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="p-3 rounded-lg bg-muted/20 border border-border/40 text-xs text-muted-foreground">
                  Changes take effect immediately. Suspending or banning a user will log them out of all sessions.
                </div>

                <Button onClick={handleSave} disabled={updateUser.isPending}
                  className="w-full font-bold shadow-lg shadow-primary/20 mt-2">
                  {updateUser.isPending ? (
                    <span className="flex items-center gap-2">
                      <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                      Saving...
                    </span>
                  ) : "Save Changes"}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
