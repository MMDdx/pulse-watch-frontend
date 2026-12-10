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

export interface Incident {
  id: string;
  monitorId: string;
  title: string;
  status: IncidentStatus;
  startedAt: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Present in list responses (include: { monitor }); absent in detail response. */
  monitor?: IncidentMonitorRef;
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

/** One bucket of GET /organizations/:orgId/monitors/:id/timeseries. */
export interface TimeseriesPoint {
  bucket: string;
  averageResponseTime: number | null;
  checks: number;
  failed: number;
}

export interface TimeseriesResponse {
  period: StatsPeriod;
  bucketSeconds: number;
  points: TimeseriesPoint[];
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
