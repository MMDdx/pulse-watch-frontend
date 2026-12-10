import { api } from "@/lib/api-client";
import type { ChecksPage, ManualCheckResponse, Monitor, MonitorStats, StatsPeriod, TimeseriesResponse } from "@/types/api";

export interface CreateMonitorInput {
  name: string;
  url: string;
  intervalSeconds?: number;
  timeoutSeconds?: number;
}

export interface UpdateMonitorInput {
  name?: string;
  intervalSeconds?: number;
  timeoutSeconds?: number;
}

export interface ChecksQuery {
  page?: number;
  limit?: number;
}

export async function getMonitors(organizationId: string): Promise<Monitor[]> {
  return (await api.get<Monitor[]>(`/organizations/${organizationId}/monitors`)).data;
}

export async function getMonitor(organizationId: string, monitorId: string): Promise<Monitor> {
  return (await api.get<Monitor>(`/organizations/${organizationId}/monitors/${monitorId}`)).data;
}

export async function createMonitor(
  organizationId: string,
  input: CreateMonitorInput,
): Promise<Monitor> {
  return (await api.post<Monitor>(`/organizations/${organizationId}/monitors`, input)).data;
}

export async function updateMonitor(
  organizationId: string,
  monitorId: string,
  input: UpdateMonitorInput,
): Promise<Monitor> {
  return (
    await api.patch<Monitor>(`/organizations/${organizationId}/monitors/${monitorId}`, input)
  ).data;
}

export async function deleteMonitor(organizationId: string, monitorId: string): Promise<Monitor> {
  return (await api.delete<Monitor>(`/organizations/${organizationId}/monitors/${monitorId}`)).data;
}

export async function pauseMonitor(organizationId: string, monitorId: string): Promise<Monitor> {
  return (await api.post<Monitor>(`/organizations/${organizationId}/monitors/${monitorId}/pause`)).data;
}

export async function resumeMonitor(organizationId: string, monitorId: string): Promise<Monitor> {
  return (await api.post<Monitor>(`/organizations/${organizationId}/monitors/${monitorId}/resume`)).data;
}

/** Queues a one-time BullMQ check. HTTP 202 — the check runs asynchronously. */
export async function runManualCheck(
  organizationId: string,
  monitorId: string,
): Promise<ManualCheckResponse> {
  return (
    await api.post<ManualCheckResponse>(
      `/organizations/${organizationId}/monitors/${monitorId}/check`,
    )
  ).data;
}

export async function getChecks(
  organizationId: string,
  monitorId: string,
  query: ChecksQuery,
): Promise<ChecksPage> {
  return (
    await api.get<ChecksPage>(`/organizations/${organizationId}/monitors/${monitorId}/checks`, {
      params: { page: query.page ?? 1, limit: query.limit ?? 20 },
    })
  ).data;
}

export async function getMonitorStats(
  organizationId: string,
  monitorId: string,
  period: StatsPeriod,
): Promise<MonitorStats> {
  return (
    await api.get<MonitorStats>(`/organizations/${organizationId}/monitors/${monitorId}/stats`, {
      params: { period },
    })
  ).data;
}

/**
 * Bucketed response-time series for the selected period (1h → 1m buckets,
 * 24h → 15m, 7d → 2h). Newer backend versions only; older deployments
 * answer 404 and callers fall back to the latest-checks chart.
 */
export async function getMonitorTimeseries(
  organizationId: string,
  monitorId: string,
  period: StatsPeriod,
): Promise<TimeseriesResponse> {
  return (
    await api.get<TimeseriesResponse>(
      `/organizations/${organizationId}/monitors/${monitorId}/timeseries`,
      { params: { period } },
    )
  ).data;
}
