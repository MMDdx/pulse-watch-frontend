import { api } from "@/lib/api-client";
import type { Incident } from "@/types/api";

/** List incidents for an organization (includes monitor + acknowledgedBy). */
export async function getIncidents(organizationId: string): Promise<Incident[]> {
  return (await api.get<Incident[]>(`/incident/${organizationId}`)).data;
}

/**
 * Incident detail. The endpoint returns the incident including its monitor
 * and acknowledgedBy user (both via Prisma include), so the detail page can
 * render them directly.
 */
export async function getIncident(organizationId: string, incidentId: string): Promise<Incident> {
  return (await api.get<Incident>(`/incident/${organizationId}/${incidentId}`)).data;
}

/**
 * Acknowledge an OPEN incident (POST /incident/:orgId/:incidentId/acknowledge).
 * Any organization member may acknowledge; only OPEN incidents transition to
 * ACKNOWLEDGED; repeat acknowledgments keep the original user/timestamp;
 * RESOLVED incidents answer 409. Returns the updated incident.
 */
export async function acknowledgeIncident(
  organizationId: string,
  incidentId: string,
): Promise<Incident> {
  return (
    await api.post<Incident>(`/incident/${organizationId}/${incidentId}/acknowledge`)
  ).data;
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
