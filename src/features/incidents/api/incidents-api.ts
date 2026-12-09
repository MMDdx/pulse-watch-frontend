import { api } from "@/lib/api-client";
import type { Incident } from "@/types/api";

/** List incidents for an organization (includes monitor id/name/url). */
export async function getIncidents(organizationId: string): Promise<Incident[]> {
  return (await api.get<Incident[]>(`/incident/${organizationId}`)).data;
}

/**
 * Incident detail. NOTE: this endpoint returns the incident WITHOUT the
 * monitor object (plain findFirst) — the UI resolves the monitor from the
 * monitors list for display.
 */
export async function getIncident(organizationId: string, incidentId: string): Promise<Incident> {
  return (await api.get<Incident>(`/incident/${organizationId}/${incidentId}`)).data;
}

/**
 * Manual incident creation exists in the backend (CreateIncidentDto with
 * title + monitorId, admin-only). The monitoring worker opens and resolves
 * incidents automatically; the UI documents this rather than exposing the
 * internal creation route as a user action.
 */
export async function createIncident(
  organizationId: string,
  input: { title: string; monitorId: string },
): Promise<Incident> {
  return (await api.post<Incident>(`/incident/${organizationId}`, input)).data;
}
