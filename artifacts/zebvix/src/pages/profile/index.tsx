import { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/hooks/useAuth";
import { useUpdateProfile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { User, Shield, CheckCircle2, Clock, Hash } from "lucide-react";

export default function ProfilePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const updateProfile = useUpdateProfile();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName || "");
      setLastName(user.lastName || "");
      setPhone((user as any).phone || "");
    }
  }, [user]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile.mutate({ data: { firstName, lastName, phone } }, {
      onSuccess: () => toast({ title: "Profile updated successfully" }),
      onError: (err: any) => toast({ title: "Update failed", description: err.message, variant: "destructive" })
    });
  };

  const initials = user
    ? `${user.firstName?.[0] || ""}${user.lastName?.[0] || ""}`.toUpperCase() || user.email?.[0]?.toUpperCase() || "U"
    : "U";

  const meta = [
    { icon: Hash, label: "User ID", value: user?.id?.split("-")[0] ?? "-" },
    { icon: Clock, label: "Joined", value: user ? formatDate(user.createdAt).split(",")[0] : "-" },
    { icon: CheckCircle2, label: "Status", value: user?.status ?? "-", color: user?.status === "active" ? "text-emerald-400" : undefined },
    { icon: Shield, label: "KYC Level", value: String((user as any)?.kycLevel ?? "-") },
  ];

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-xl font-black tracking-tight">Profile</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage your personal information</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Avatar card */}
          <Card className="glass-card lg:col-span-1 h-fit">
            <CardContent className="p-6 flex flex-col items-center text-center">
              <div className="h-20 w-20 rounded-full bg-primary/15 border-2 border-primary/30 flex items-center justify-center text-2xl font-black text-primary mb-4 shadow-lg shadow-primary/10">
                {initials}
              </div>
              <h2 className="text-lg font-black">{user?.firstName} {user?.lastName}</h2>
              <p className="text-sm text-muted-foreground mt-0.5 truncate max-w-full">{user?.email}</p>

              {user?.role === "admin" && (
                <div className="mt-3 px-3 py-1 rounded-full bg-destructive/10 border border-destructive/20 text-xs font-bold text-destructive">
                  Administrator
                </div>
              )}

              <div className="w-full mt-6 space-y-3 pt-4 border-t border-border/50">
                {meta.map(({ icon: Icon, label, value, color }) => (
                  <div key={label} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Icon className="h-3.5 w-3.5" />
                      <span>{label}</span>
                    </div>
                    <span className={`font-mono font-semibold text-xs ${color ?? "text-foreground"}`}>{value}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Edit form */}
          <Card className="glass-card lg:col-span-2">
            <CardHeader className="pb-4 px-5 border-b border-border/50 pt-5">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <User className="h-4 w-4 text-primary" /> Personal Information
              </CardTitle>
            </CardHeader>
            <form onSubmit={handleSubmit}>
              <CardContent className="p-5 space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">First Name</Label>
                    <Input value={firstName} onChange={e => setFirstName(e.target.value)} required
                      className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary transition-colors" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Last Name</Label>
                    <Input value={lastName} onChange={e => setLastName(e.target.value)} required
                      className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary transition-colors" />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium">Email Address</Label>
                  <Input value={user?.email || ""} disabled className="h-10 text-sm bg-muted/60 text-muted-foreground border-border/30" />
                  <p className="text-[10px] text-muted-foreground">Email cannot be changed after registration.</p>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium">Phone Number</Label>
                  <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+1 (555) 000-0000"
                    className="h-10 text-sm bg-muted/40 border-border/50 focus:border-primary transition-colors" />
                </div>

                <div className="pt-2 border-t border-border/50">
                  <Button type="submit" disabled={updateProfile.isPending} className="font-bold shadow-lg shadow-primary/20">
                    {updateProfile.isPending ? (
                      <span className="flex items-center gap-2">
                        <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                        Saving...
                      </span>
                    ) : "Save Changes"}
                  </Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
