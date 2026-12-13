import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getStoredToken, onUnauthorized, storeToken, TOKEN_STORAGE_KEY } from "@/lib/api-client";

interface AuthState {
  /** Null until first token check resolves; true/false afterwards. */
  isAuthenticated: boolean | null;
  login: (token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // AuthProvider sits inside QueryClientProvider, so it can flush user-scoped
  // server state when the session changes.
  const queryClient = useQueryClient();
  // Authenticated iff a token is stored. JWT expiry is enforced by the
  // backend; any 401 clears the token via onUnauthorized.
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(() => !!getStoredToken());

  const login = useCallback(
    (token: string) => {
      // A login always starts a new session: drop whatever a previous user
      // left in the query cache so user-scoped data can never bleed between
      // accounts sharing this browser. The pending invitation token lives in
      // sessionStorage and is deliberately untouched.
      queryClient.clear();
      storeToken(token);
      setIsAuthenticated(true);
    },
    [queryClient],
  );

  const logout = useCallback(() => {
    storeToken(null);
    setIsAuthenticated(false);
    // Organization-scoped server state (organizations, monitors, members,
    // incidents, …) must not outlive the session: the next visitor on this
    // browser may be a different user. The pending invitation token in
    // sessionStorage is not query-cache data and survives this clear.
    queryClient.clear();
  }, [queryClient]);

  // Mounted observers re-insert themselves into the query cache right after
  // clear() runs (React Query v5 keeps the observer's entry alive while the
  // component renders). A second clear once the session state has settled
  // removes those re-added entries; in production pages unmount on logout,
  // so this is mostly a guard for components that survive the transition.
  useEffect(() => {
    if (isAuthenticated === false) {
      queryClient.clear();
    }
  }, [isAuthenticated, queryClient]);

  // Wire 401 responses from the API client to the same session teardown as a
  // manual logout. Registered as an effect (one handler while mounted, none
  // after unmount) instead of a render-phase side effect.
  useEffect(() => {
    onUnauthorized(() => {
      storeToken(null);
      setIsAuthenticated(false);
      queryClient.clear();
    });
    return () => onUnauthorized(null);
  }, [queryClient]);

  // Cross-tab session sync: the storage event fires in every OTHER tab when
  // the token changes in this one. Mirror the change here so a logout in one
  // tab does not leave another tab rendering the previous user's cached
  // data, and a login in one tab propagates to tabs still signed out. The
  // cache is flushed too — the new session may belong to a different user.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== TOKEN_STORAGE_KEY) return;
      setIsAuthenticated(!!event.newValue);
      queryClient.clear();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [queryClient]);

  const value = useMemo(() => ({ isAuthenticated, login, logout }), [isAuthenticated, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
