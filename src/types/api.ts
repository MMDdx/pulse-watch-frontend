/* Types mirroring the Prisma schema / backend response shapes. */

export type OrganizationRole = "OWNER" | "ADMIN" | "MEMBER";
export type MonitorStatus = "ACTIVE" | "PAUSED";
export type MonitorType = "HTTP";
export type CheckStatus = "SUCCESS" | "FAILURE" | "TIMEOUT";
export type IncidentStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
export type StatsPeriod = "1h" | "24h" | "7d";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
  /** Present when the backend returns org detail (GET /organization/:id).
   * Absent on the old deployment and on list responses. */
  currentUserRole?: OrganizationRole;
}

export interface Monitor {
  id: string;
  organizationId: string;
  name: string;
  url: string;
  type: MonitorType;
  intervalSeconds: number;
  timeoutSeconds: number;
  status: MonitorStatus;
  consecutiveFailures: number;
  createdAt: string;
  updatedAt: string;
}

export interface MonitorCheck {
  id: string;
  monitorId: string;
  status: CheckStatus;
  statusCode: number | null;
  responseTime: number | null;
  errorMessage: string | null;
  checkedAt: string;
}

export interface ChecksPage {
  data: MonitorCheck[];
  total: number;
  limit: number;
  totalPages: number;
}

export interface MonitorStats {
  period: StatsPeriod;
  totalChecks: number;
  successfulChecks: number;
  failedChecks: number;
  uptimePercentage: number | null;
  averageResponseTime: number | null;
}

export interface IncidentMonitorRef {
  id: string;
  name: string;
  url: string;
}

/** User who acknowledged an incident (backend: select id + email). */
export interface IncidentAcknowledger {
  id: string;
  email: string;
}

export interface Incident {
  id: string;
  monitorId: string;
  title: string;
  status: IncidentStatus;
  startedAt: string;
  resolvedAt: string | null;
  /** Set when the incident was acknowledged; preserved after resolution. */
  acknowledgedAt: string | null;
  acknowledgedById: string | null;
  /** Included by both the list and detail endpoints (include acknowledgedBy). */
  acknowledgedBy?: IncidentAcknowledger | null;
  createdAt: string;
  updatedAt: string;
  /** Included by both the list and detail endpoints (include monitor). */
  monitor?: IncidentMonitorRef;
}

/** Monitor response-time time series (GET /organizations/:orgId/monitors/:monitorId/timeseries). */
export interface MonitorTimeSeriesPoint {
  bucket: string;
  averageResponseTime: number | null;
  failed: number;
  checks: number;
}

/**
 * Alias so tests and other modules can import the point type under the
 * shorter name the API contract uses; one interface, no duplicates.
 */
export type TimeseriesPoint = MonitorTimeSeriesPoint;

export interface MonitorTimeSeriesResponse {
  period: StatsPeriod;
  bucketSeconds: number;
  points: MonitorTimeSeriesPoint[];
}

/** Invitation status. EXPIRED is computed by the backend for PENDING
 * invitations whose expiresAt is in the past — it is never a stored status. */
export type InvitationStatus = "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";

/** Invitation entry of GET /organization/:id/invitations. */
export interface OrganizationInvitation {
  id: string;
  email: string;
  role: Exclude<OrganizationRole, "OWNER">;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  invitedBy: { id: string; email: string } | null;
}

export interface OrganizationInvitationsResponse {
  invitations: OrganizationInvitation[];
}

/** Response of POST /organization/:id/invitations — never contains the raw token. */
export interface CreateInvitationResponse {
  id: string;
  email: string;
  role: Exclude<OrganizationRole, "OWNER">;
  status: "PENDING";
  expiresAt: string;
  createdAt: string;
}

export interface CreateInvitationInput {
  email: string;
  role?: Exclude<OrganizationRole, "OWNER">;
}

/** Response of DELETE /organization/:id/invitations/:invitationId. */
export interface RevokeInvitationResponse {
  id: string;
  status: "REVOKED";
}

export interface AcceptInvitationResponse {
  message: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  role: OrganizationRole;
  acceptedAt: string;
}

export interface LoginResponse {
  accessToken: string;
}

export interface RegisterResponse {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  role: OrganizationRole;
  createdAt: string;
}

/** Entry of GET /organization/:id/members (newer backend versions). */
export interface OrganizationMemberEntry {
  userId: string;
  email: string;
  role: OrganizationRole;
  joinedAt: string;
}

export interface OrganizationMembersResponse {
  members: OrganizationMemberEntry[];
}

/** Dashboard response from GET /organizations/:orgId/dashboard. */
export interface DashboardResponse {
  summary: {
    totalMonitors: number;
    activeMonitors: number;
    pausedMonitors: number;
    openIncidents: number;
  };
  recentMonitors: Array<
    Pick<Monitor, "id" | "name" | "url" | "status" | "intervalSeconds" | "timeoutSeconds" | "consecutiveFailures" | "createdAt" | "updatedAt"> & {
      lastCheck: MonitorCheck | null;
    }
  >;
  recentIncidents: Incident[];
}

/** Manual check response (HTTP 202). */
export interface ManualCheckResponse {
  message: string;
  monitorId: string;
  jobId: string | null;
}
