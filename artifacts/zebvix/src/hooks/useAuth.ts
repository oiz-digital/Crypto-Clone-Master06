import { create } from 'zustand';
import { UserProfile } from '@workspace/api-client-react/src/generated/api.schemas';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: UserProfile | null;
  login: (tokens: { accessToken: string; refreshToken: string }, user: UserProfile) => void;
  logout: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  accessToken: localStorage.getItem('zbx_access_token'),
  refreshToken: localStorage.getItem('zbx_refresh_token'),
  user: localStorage.getItem('zbx_user') ? JSON.parse(localStorage.getItem('zbx_user')!) : null,
  login: (tokens, user) => {
    localStorage.setItem('zbx_access_token', tokens.accessToken);
    localStorage.setItem('zbx_refresh_token', tokens.refreshToken);
    localStorage.setItem('zbx_user', JSON.stringify(user));
    set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user });
  },
  logout: () => {
    localStorage.removeItem('zbx_access_token');
    localStorage.removeItem('zbx_refresh_token');
    localStorage.removeItem('zbx_user');
    set({ accessToken: null, refreshToken: null, user: null });
  },
}));
