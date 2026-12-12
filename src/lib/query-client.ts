import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        const status = (error as { response?: { status?: number } })?.response?.status;
        // Don't retry auth/permission/not-found errors — they are deterministic.
        if (status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429) {
          return false;
        }
        return failureCount < 2;
      },
      refetchOnWindowFocus: true,
      staleTime: 15_000,
    },
    mutations: {
      retry: false,
    },
  },
});

export const queryKeys = {
  organizations: ["organizations"] as const,
  organization: (id: string) => ["organization", id] as const,
  dashboard: (orgId: string) => ["dashboard", orgId] as const,
  monitors: (orgId: string) => ["monitors", orgId] as const,
  monitor: (orgId: string, monitorId: string) => ["monitor", orgId, monitorId] as const,
  monitorChecks: (orgId: string, monitorId: string, page: number, limit: number) =>
    ["monitor-checks", orgId, monitorId, page, limit] as const,
  monitorStats: (orgId: string, monitorId: string, period: string) =>
    ["monitor-stats", orgId, monitorId, period] as const,
  monitorTimeseries: (orgId: string, monitorId: string, period: string) =>
    ["monitor-timeseries", orgId, monitorId, period] as const,
  incidents: (orgId: string) => ["incidents", orgId] as const,
  incident: (orgId: string, incidentId: string) => ["incident", orgId, incidentId] as const,
  members: (orgId: string) => ["members", orgId] as const,
  invitations: (orgId: string) => ["organizations", orgId, "invitations"] as const,
};
