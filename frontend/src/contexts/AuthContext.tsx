import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
  setUnauthorizedHandler,
} from '../services/api';
import { authService } from '../services/authService';
import type {
  LoginPayload,
  RegisterPayload,
  RegisterResponse,
  User,
} from '../types/auth';

export interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionExpiredMessage: string | null;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
  clearSessionMessage: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  const handleSessionExpired = useCallback(() => {
    clearAccessToken();
    setUser(null);
    setSessionExpiredMessage('Your session has expired. Please log in again.');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleSessionExpired);
    return () => setUnauthorizedHandler(null);
  }, [handleSessionExpired]);

  useEffect(() => {
    let isMounted = true;

    async function hydrateSession() {
      const token = getAccessToken();
      if (!token) {
        if (isMounted) setIsLoading(false);
        return;
      }

      try {
        const currentUser = await authService.getCurrentUser();
        if (isMounted) {
          setUser(currentUser);
          setSessionExpiredMessage(null);
        }
      } catch {
        if (isMounted) {
          clearAccessToken();
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void hydrateSession();
    return () => {
      isMounted = false;
    };
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const response = await authService.login(payload);
    setAccessToken(response.access_token);
    setUser(response.user);
    setSessionExpiredMessage(null);
    return response.user;
  }, []);

  const register = useCallback(
    async (payload: RegisterPayload): Promise<RegisterResponse> => {
      return authService.register(payload);
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      if (getAccessToken()) {
        await authService.logout();
      }
    } catch {
      // Always clear local auth state even if the network request fails.
    } finally {
      clearAccessToken();
      setUser(null);
      setSessionExpiredMessage(null);
    }
  }, []);

  const clearSessionMessage = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      sessionExpiredMessage,
      login,
      register,
      logout,
      clearSessionMessage,
    }),
    [user, isLoading, sessionExpiredMessage, login, register, logout, clearSessionMessage],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

