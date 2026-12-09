import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { getStoredToken, onUnauthorized, storeToken } from "@/lib/api-client";

interface AuthState {
  /** Null until first token check resolves; true/false afterwards. */
  isAuthenticated: boolean | null;
  login: (token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // Authenticated iff a token is stored. JWT expiry is enforced by the
  // backend; any 401 clears the token via onUnauthorized.
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(() => !!getStoredToken());

  const login = useCallback((token: string) => {
    storeToken(token);
    setIsAuthenticated(true);
  }, []);

  const logout = useCallback(() => {
    storeToken(null);
    setIsAuthenticated(false);
  }, []);

  // Wire 401 responses from the API client to logout (registered once).
  useMemo(() => {
    onUnauthorized(() => {
      storeToken(null);
      setIsAuthenticated(false);
    });
    return null;
  }, []);

  const value = useMemo(() => ({ isAuthenticated, login, logout }), [isAuthenticated, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
