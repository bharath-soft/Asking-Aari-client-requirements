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
import { removeStoredDraft } from "../lib/draft";
import { api, getErrorMessage } from "../lib/api";

const PROMPT_STORAGE_KEY = "gfa_generator_prompt_v1";

interface AuthContextValue {
  user: User | null;
  config: AuthConfig | null;
  loading: boolean;
  bootError: string | null;
  loginDemo: () => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Re-runs the boot requests after a failed initial load (e.g. backend unreachable). */
  retryBoot: () => Promise<void>;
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

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const [authConfig, me] = await Promise.all([api.auth.config(), api.auth.me()]);
      setConfig(authConfig);
      setUser(me.user);
      setBootError(null);
    } catch (error) {
      setBootError(getErrorMessage(error));
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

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
    // Signing out is explicit: drop this user's working copy and any reused prompt from the browser.
    if (user?.id) removeStoredDraft(user.id);
    try {
      window.sessionStorage.removeItem(PROMPT_STORAGE_KEY);
    } catch {
      // ignore storage failures
    }
    setUser(null);
  }, [user?.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      config,
      loading,
      bootError,
      loginDemo,
      logout,
      refreshUser,
      retryBoot: loadSession,
    }),
    [user, config, loading, bootError, loginDemo, logout, refreshUser, loadSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
