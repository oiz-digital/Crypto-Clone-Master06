import { AdminLayout } from "@/components/layout/AdminLayout";
import { useGetAuditLogs } from "@workspace/api-client-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { ScrollText, Shield } from "lucide-react";

function actionColor(action: string) {
  if (action.startsWith("DELETE") || action.includes("BAN")) return "bg-red-500/10 text-red-400 border-red-500/20";
  if (action.startsWith("CREATE") || action.includes("ENABLE")) return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
  if (action.startsWith("UPDATE") || action.startsWith("TOGGLE")) return "bg-blue-500/10 text-blue-400 border-blue-500/20";
  return "bg-muted text-muted-foreground border-border/50";
}

export default function AdminAuditLogs() {
  const { data: logsData, isLoading } = useGetAuditLogs({ limit: 100 });
  const logs = (logsData as any)?.data ?? (Array.isArray(logsData) ? logsData : []);
  const total = (logsData as any)?.total ?? logs.length;

  return (
    <AdminLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <ScrollText className="h-5 w-5 text-primary" /> Audit Logs
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Immutable record of administrative actions</p>
          </div>
          {total > 0 && (
            <div className="px-2.5 py-1 rounded-full bg-muted border border-border/50 text-xs font-bold text-muted-foreground">
              {total.toLocaleString()} entries
            </div>
          )}
        </div>

        <Card className="glass-card overflow-hidden">
          <CardHeader className="py-3 px-5 border-b border-border/50">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" /> Admin Activity
            </CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider border-b border-border/50 bg-muted/20">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">Timestamp</th>
                  <th className="px-5 py-3 text-left font-semibold">Admin</th>
                  <th className="px-5 py-3 text-left font-semibold">Action</th>
                  <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Target Entity</th>
                  <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}><td colSpan={5} className="px-5 py-3"><Skeleton className="h-6 w-full" /></td></tr>
                  ))
                ) : logs.length === 0 ? (
                  <tr><td colSpan={5} className="py-12 text-center text-sm text-muted-foreground">No audit logs found</td></tr>
                ) : logs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 text-xs text-muted-foreground whitespace-nowrap">{formatDate(log.createdAt)}</td>
                    <td className="px-5 py-3 text-xs font-semibold">{log.userEmail}</td>
                    <td className="px-5 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${actionColor(log.action ?? "")}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground hidden sm:table-cell">
                      {log.entityType}:{log.entityId?.substring(0, 8)}…
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-muted-foreground hidden md:table-cell">{log.ipAddress}</td>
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
