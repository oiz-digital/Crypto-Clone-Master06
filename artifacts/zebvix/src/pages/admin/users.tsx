import { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { useAdminListUsers } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { Link } from "wouter";
import { Search, Eye, Users } from "lucide-react";

export default function AdminUsers() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");

  const { data: usersData, isLoading } = useAdminListUsers({
    search: search || undefined,
    status: status !== "all" ? status as any : undefined,
    limit: 50,
  });

  const users = (usersData as any)?.data ?? [];
  const total = (usersData as any)?.total ?? users.length;

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" /> Users
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage platform users</p>
          </div>
          {total > 0 && (
            <div className="px-2.5 py-1 rounded-full bg-muted border border-border/50 text-xs font-bold text-muted-foreground">
              {total.toLocaleString()} users
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-center">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search by email..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9 h-9 text-sm bg-muted/40 border-border/50 focus:border-primary"
            />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-sm bg-muted/40 border-border/50">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="suspended">Suspended</SelectItem>
              <SelectItem value="banned">Banned</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Card className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">User</th>
                  <th className="px-5 py-3 text-left font-semibold">Role</th>
                  <th className="px-5 py-3 text-left font-semibold">Status</th>
                  <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">KYC</th>
                  <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Joined</th>
                  <th className="px-5 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}><td colSpan={6} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                  ))
                ) : users.length === 0 ? (
                  <tr><td colSpan={6} className="py-12 text-center text-sm text-muted-foreground">No users found</td></tr>
                ) : users.map((u: any) => (
                  <tr key={u.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="h-7 w-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                          {(u.email?.[0] ?? "U").toUpperCase()}
                        </div>
                        <div>
                          <div className="text-sm font-semibold truncate max-w-[180px]">{u.email}</div>
                          {(u.firstName || u.lastName) && (
                            <div className="text-[10px] text-muted-foreground">{u.firstName} {u.lastName}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.role === "admin" ? "bg-primary/15 text-primary border border-primary/20" : "bg-muted text-muted-foreground"}`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        u.status === "active" ? "bg-emerald-500/10 text-emerald-400" :
                        u.status === "suspended" ? "bg-yellow-500/10 text-yellow-500" :
                        "bg-red-500/10 text-red-400"
                      }`}>
                        {u.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground hidden sm:table-cell">{u.kycLevel}</td>
                    <td className="px-5 py-3 text-xs text-muted-foreground hidden md:table-cell">
                      {formatDate(u.createdAt).split(",")[0]}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link href={`/admin/users/${u.id}`}>
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs hover:bg-primary/10 hover:text-primary gap-1">
                          <Eye className="h-3 w-3" /> View
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AdminLayout>
  );
}
