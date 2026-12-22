import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AuthConfig, User } from "@gfa/shared";
import { api, getErrorMessage } from "../lib/api";

interface AuthContextValue {
  user: User | null;
  config: AuthConfig | null;
  loading: boolean;
  bootError: string | null;
  loginDemo: () => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const response = await api.auth.me();
      setUser(response.user);
    } catch (error) {
      setBootError(getErrorMessage(error));
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [authConfig, me] = await Promise.all([api.auth.config(), api.auth.me()]);
        if (cancelled) return;
        setConfig(authConfig);
        setUser(me.user);
        setBootError(null);
      } catch (error) {
        if (cancelled) return;
        setBootError(getErrorMessage(error));
        setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener("gfa:unauthorized", onUnauthorized);
    return () => window.removeEventListener("gfa:unauthorized", onUnauthorized);
  }, []);

  const loginDemo = useCallback(async () => {
    const response = await api.auth.demoLogin();
    setUser(response.user);
    return response.user;
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, config, loading, bootError, loginDemo, logout, refreshUser }),
    [user, config, loading, bootError, loginDemo, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
