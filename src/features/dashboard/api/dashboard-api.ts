import { api } from "@/lib/api-client";
import type { DashboardResponse } from "@/types/api";

export async function getDashboard(organizationId: string): Promise<DashboardResponse> {
  return (await api.get<DashboardResponse>(`/organizations/${organizationId}/dashboard`)).data;
}
