import { Link } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { useGetWalletBalances, useListNotifications } from "@workspace/api-client-react";
import { formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import { Moon, Sun, Bell, User as UserIcon, CandlestickChart, TrendingUp, LogOut, LayoutDashboard, Wallet, Briefcase, ClipboardList, Settings, ShieldAlert } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

export function Navbar() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();

  const { data: wallet } = useGetWalletBalances({ query: { enabled: !!user } });
  const { data: notificationsData } = useListNotifications(undefined, { query: { enabled: !!user } });

  const unreadCount = (notificationsData as any)?.unreadCount ?? ((notificationsData as any)?.data ?? []).filter((n: any) => !n.isRead).length;
  const totalUsdt = (wallet as any)?.totalUsdtValue ?? 0;

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/90 backdrop-blur-md">
      <div className="container mx-auto flex h-14 items-center justify-between px-4">
        {/* Logo + nav */}
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center">
              <CandlestickChart className="h-4 w-4 text-primary" />
            </div>
            <span className="font-black text-base tracking-tighter">
              ZEB<span className="text-primary">VIX</span>
            </span>
          </Link>

          <div className="hidden md:flex items-center gap-1">
            <Link href="/markets">
              <Button variant="ghost" size="sm" className="h-8 px-3 text-sm font-medium text-muted-foreground hover:text-foreground">
                <TrendingUp className="h-3.5 w-3.5 mr-1.5" /> Markets
              </Button>
            </Link>
            <Link href="/trade/BTCUSDT">
              <Button variant="ghost" size="sm" className="h-8 px-3 text-sm font-medium text-muted-foreground hover:text-foreground">
                <CandlestickChart className="h-3.5 w-3.5 mr-1.5" /> Trade
              </Button>
            </Link>
          </div>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {!user ? (
            <div className="flex items-center gap-2">
              <Link href="/auth/login">
                <Button variant="ghost" size="sm" className="h-8 px-3 text-sm font-medium">Sign In</Button>
              </Link>
              <Link href="/auth/register">
                <Button size="sm" className="h-8 px-3 text-sm font-bold shadow-sm shadow-primary/20">Get Started</Button>
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {totalUsdt > 0 && (
                <div className="hidden md:flex items-center px-2.5 py-1 rounded-lg bg-muted/50 border border-border/50">
                  <span className="text-xs font-mono font-semibold">${formatPrice(totalUsdt)}</span>
                </div>
              )}

              <Link href="/notifications" className="relative h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </Link>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="h-8 w-8 flex items-center justify-center rounded-full bg-primary/10 border border-primary/20 text-primary hover:bg-primary/20 transition-colors text-xs font-bold">
                    {(user.email?.[0] ?? "U").toUpperCase()}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <div className="px-3 py-2 border-b border-border/50">
                    <p className="text-xs font-semibold truncate">{user.firstName || user.email}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{user.email}</p>
                  </div>
                  <DropdownMenuItem asChild>
                    <Link href="/dashboard" className="flex items-center gap-2"><LayoutDashboard className="h-3.5 w-3.5" /> Dashboard</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/wallet" className="flex items-center gap-2"><Wallet className="h-3.5 w-3.5" /> Wallet</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/portfolio" className="flex items-center gap-2"><Briefcase className="h-3.5 w-3.5" /> Portfolio</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/orders" className="flex items-center gap-2"><ClipboardList className="h-3.5 w-3.5" /> Orders</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/profile" className="flex items-center gap-2"><Settings className="h-3.5 w-3.5" /> Profile</Link>
                  </DropdownMenuItem>
                  {user.role === "admin" && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/admin" className="flex items-center gap-2 text-destructive"><ShieldAlert className="h-3.5 w-3.5" /> Admin Panel</Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={logout} className="flex items-center gap-2 text-destructive cursor-pointer">
                    <LogOut className="h-3.5 w-3.5" /> Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
