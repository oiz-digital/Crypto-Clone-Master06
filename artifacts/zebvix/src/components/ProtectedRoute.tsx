import { ReactNode, useEffect } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';

export function ProtectedRoute({ children, adminOnly = false }: { children: ReactNode; adminOnly?: boolean }) {
  const [, setLocation] = useLocation();
  const { accessToken, user } = useAuth();

  useEffect(() => {
    if (!accessToken) {
      setLocation('/auth/login');
      return;
    }
    
    if (adminOnly && user?.role !== 'admin') {
      setLocation('/dashboard');
    }
  }, [accessToken, user, setLocation, adminOnly]);

  if (!accessToken) return null;
  if (adminOnly && user?.role !== 'admin') return null;

  return <>{children}</>;
}
