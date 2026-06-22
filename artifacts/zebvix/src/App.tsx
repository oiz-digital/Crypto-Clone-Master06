import { Route, Switch, Router as WouterRouter } from 'wouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from 'next-themes';
import { ProtectedRoute } from '@/components/ProtectedRoute';

import LandingPage from '@/pages/landing';
import MarketsPage from '@/pages/markets';
import TradePage from '@/pages/trade';
import LoginPage from '@/pages/auth/login';
import RegisterPage from '@/pages/auth/register';
import ForgotPasswordPage from '@/pages/auth/forgot-password';
import ResetPasswordPage from '@/pages/auth/reset-password';
import VerifyEmailPage from '@/pages/auth/verify-email';
import DashboardPage from '@/pages/dashboard';
import WalletPage from '@/pages/wallet';
import PortfolioPage from '@/pages/portfolio';
import OrdersPage from '@/pages/orders';
import ProfilePage from '@/pages/profile';
import SecurityPage from '@/pages/security';
import ApiKeysPage from '@/pages/api-keys';
import NotificationsPage from '@/pages/notifications';
import ReferralPage from '@/pages/referral';

import AdminDashboard from '@/pages/admin/dashboard';
import AdminUsers from '@/pages/admin/users';
import AdminUserDetail from '@/pages/admin/user-detail';
import AdminOrders from '@/pages/admin/orders';
import AdminTrades from '@/pages/admin/trades';
import AdminMarkets from '@/pages/admin/markets';
import AdminAnalytics from '@/pages/admin/analytics';
import AdminSettings from '@/pages/admin/settings';
import AdminAuditLogs from '@/pages/admin/audit-logs';
import NotFound from '@/pages/not-found';

const queryClient = new QueryClient();

function Router() {
  return (
    <Switch>
      <Route path="/" component={LandingPage} />
      <Route path="/markets" component={MarketsPage} />
      <Route path="/trade/:symbol" component={TradePage} />
      <Route path="/auth/login" component={LoginPage} />
      <Route path="/auth/register" component={RegisterPage} />
      <Route path="/auth/forgot-password" component={ForgotPasswordPage} />
      <Route path="/auth/reset-password" component={ResetPasswordPage} />
      <Route path="/auth/verify-email" component={VerifyEmailPage} />

      {/* Protected Routes */}
      <Route path="/dashboard">
        <ProtectedRoute><DashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/wallet">
        <ProtectedRoute><WalletPage /></ProtectedRoute>
      </Route>
      <Route path="/portfolio">
        <ProtectedRoute><PortfolioPage /></ProtectedRoute>
      </Route>
      <Route path="/orders">
        <ProtectedRoute><OrdersPage /></ProtectedRoute>
      </Route>
      <Route path="/profile">
        <ProtectedRoute><ProfilePage /></ProtectedRoute>
      </Route>
      <Route path="/security">
        <ProtectedRoute><SecurityPage /></ProtectedRoute>
      </Route>
      <Route path="/api-keys">
        <ProtectedRoute><ApiKeysPage /></ProtectedRoute>
      </Route>
      <Route path="/notifications">
        <ProtectedRoute><NotificationsPage /></ProtectedRoute>
      </Route>
      <Route path="/referral">
        <ProtectedRoute><ReferralPage /></ProtectedRoute>
      </Route>

      {/* Admin Routes */}
      <Route path="/admin">
        <ProtectedRoute adminOnly><AdminDashboard /></ProtectedRoute>
      </Route>
      <Route path="/admin/users">
        <ProtectedRoute adminOnly><AdminUsers /></ProtectedRoute>
      </Route>
      <Route path="/admin/users/:id">
        <ProtectedRoute adminOnly><AdminUserDetail /></ProtectedRoute>
      </Route>
      <Route path="/admin/orders">
        <ProtectedRoute adminOnly><AdminOrders /></ProtectedRoute>
      </Route>
      <Route path="/admin/trades">
        <ProtectedRoute adminOnly><AdminTrades /></ProtectedRoute>
      </Route>
      <Route path="/admin/markets">
        <ProtectedRoute adminOnly><AdminMarkets /></ProtectedRoute>
      </Route>
      <Route path="/admin/analytics">
        <ProtectedRoute adminOnly><AdminAnalytics /></ProtectedRoute>
      </Route>
      <Route path="/admin/settings">
        <ProtectedRoute adminOnly><AdminSettings /></ProtectedRoute>
      </Route>
      <Route path="/admin/audit-logs">
        <ProtectedRoute adminOnly><AdminAuditLogs /></ProtectedRoute>
      </Route>

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
