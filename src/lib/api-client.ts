import axios, { AxiosError, type AxiosInstance } from "axios";

export const TOKEN_STORAGE_KEY = "pulsewatch.token";

/**
 * API base URL comes ONLY from the environment (.env / build-time env var).
 * There is deliberately NO hard-coded fallback: a misconfigured build should
 * fail loudly with the configuration screen in App.tsx, not silently call a
 * wrong host.
 */
const envBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();

export const isApiConfigured: boolean = !!envBaseUrl;
export const apiBaseUrl: string = envBaseUrl ? envBaseUrl.replace(/\/+$/, "") : "";

/** Request timeout. The hosted API sleeps on Render's free tier, so the
 * default is generous; otherwise "create" actions would spin forever with
 * no feedback. Override with VITE_API_TIMEOUT_MS. */
const timeoutMs = Number(import.meta.env.VITE_API_TIMEOUT_MS) > 0
  ? Number(import.meta.env.VITE_API_TIMEOUT_MS)
  : 30_000;

/** Shape of NestJS error responses: { message, error, statusCode }. */
export interface ApiErrorShape {
  message: string | string[];
  error?: string;
  statusCode?: number;
}

export function apiErrorMessage(error: unknown): string {
  const axiosError = error as AxiosError<ApiErrorShape>;
  if (axiosError?.isAxiosError) {
    if (axiosError.code === "ECONNABORTED") {
      return "The API did not respond in time — it may be waking up (Render free tier). Try again in a minute.";
    }
    if (axiosError.code === "ERR_NETWORK" || !axiosError.response) {
      return "Cannot reach the Pulsewatch API. Check your connection and VITE_API_BASE_URL.";
    }
    const data = axiosError.response?.data;
    if (data?.message) {
      return Array.isArray(data.message) ? data.message.join(" · ") : data.message;
    }
    return `Request failed (HTTP ${axiosError.response?.status ?? "unknown"}).`;
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    /* storage unavailable (private mode etc.) */
  }
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;
/** Registered once by the AuthProvider; invoked on any 401 from the API. */
export function onUnauthorized(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

export const api: AxiosInstance = axios.create({
  baseURL: apiBaseUrl,
  timeout: timeoutMs,
  headers: { "Content-Type": "application/json" },
  // jsdom's XHR cannot perform real network calls; the fetch adapter lets MSW
  // intercept requests in tests (harmless in the browser).
  adapter: typeof window !== "undefined" && typeof window.fetch === "function" ? "fetch" : undefined,
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorShape>) => {
    if (error.response?.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw error;
  },
);
