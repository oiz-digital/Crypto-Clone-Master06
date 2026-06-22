import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useListNotifications, useMarkNotificationRead } from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { Bell, CheckCircle2, Info, AlertCircle, ChevronRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

function getNotifIcon(type: string, isRead: boolean) {
  const cls = `h-4 w-4 ${isRead ? "text-muted-foreground" : ""}`;
  if (type === "SYSTEM") return <Info className={cls + (isRead ? "" : " text-blue-400")} />;
  if (type === "ALERT") return <AlertCircle className={cls + (isRead ? "" : " text-yellow-400")} />;
  return <CheckCircle2 className={cls + (isRead ? "" : " text-emerald-400")} />;
}

function getNotifAccent(type: string) {
  if (type === "SYSTEM") return "border-l-blue-400";
  if (type === "ALERT") return "border-l-yellow-400";
  return "border-l-emerald-400";
}

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { data: notifsData, isLoading } = useListNotifications({ limit: 50 });
  const markRead = useMarkNotificationRead();

  const notifications = (notifsData as any)?.data ?? [];
  const unreadCount = (notifsData as any)?.unreadCount ?? notifications.filter((n: any) => !n.isRead).length;

  const handleMarkRead = (id: string) => {
    markRead.mutate({ id }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/v1/user/notifications"] })
    });
  };

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-6 max-w-3xl">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2">
              <Bell className="h-5 w-5 text-primary" /> Notifications
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Stay updated on your account activity</p>
          </div>
          {unreadCount > 0 && (
            <div className="px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-xs font-bold text-primary">
              {unreadCount} unread
            </div>
          )}
        </div>

        <div className="glass-card rounded-xl overflow-hidden">
          {isLoading ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
            </div>
          ) : notifications.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center text-muted-foreground gap-3">
              <div className="h-14 w-14 rounded-full bg-muted/50 border border-border/50 flex items-center justify-center">
                <Bell className="h-6 w-6 opacity-40" />
              </div>
              <p className="text-sm">No notifications yet</p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {notifications.map((n: any) => (
                <div
                  key={n.id}
                  className={`flex gap-4 p-5 transition-colors cursor-pointer group border-l-2 ${
                    !n.isRead ? `${getNotifAccent(n.type)} bg-primary/[0.02] hover:bg-primary/[0.05]` : "border-l-transparent hover:bg-muted/20"
                  }`}
                  onClick={() => !n.isRead && handleMarkRead(n.id)}
                >
                  <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    !n.isRead ? "bg-muted border border-border/50" : "bg-muted/50"
                  }`}>
                    {getNotifIcon(n.type, n.isRead)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <p className={`text-sm font-semibold ${!n.isRead ? "text-foreground" : "text-muted-foreground"}`}>
                        {n.title}
                      </p>
                      <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0 mt-0.5">
                        {formatDate(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed mt-1 line-clamp-2">{n.message}</p>
                  </div>

                  {!n.isRead ? (
                    <div className="shrink-0 flex items-center">
                      <div className="h-2 w-2 rounded-full bg-primary" />
                    </div>
                  ) : (
                    <ChevronRight className="h-4 w-4 text-muted-foreground/30 shrink-0 self-center opacity-0 group-hover:opacity-100 transition-opacity" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
