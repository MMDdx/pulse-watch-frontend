import { Badge } from "@/components/ui/badge";
import type { CheckStatus, IncidentStatus, MonitorStatus, OrganizationRole } from "@/types/api";

/**
 * Monitor status (ACTIVE / PAUSED). NOTE: ACTIVE only means the monitor is
 * scheduled — health must be judged from the latest check (CheckStatusBadge).
 */
export function MonitorStatusBadge({ status }: { status: MonitorStatus }) {
  return (
    <Badge variant={status === "ACTIVE" ? "success" : "neutral"} title={`Monitor is ${status.toLowerCase()}`}>
      {status === "ACTIVE" ? "● Active" : "⏸ Paused"}
    </Badge>
  );
}

export function CheckStatusBadge({ status }: { status: CheckStatus }) {
  const variant = status === "SUCCESS" ? "success" : status === "FAILURE" ? "destructive" : "warning";
  return <Badge variant={variant}>{status}</Badge>;
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const variant =
    status === "OPEN" ? "destructive" : status === "ACKNOWLEDGED" ? "warning" : "success";
  return <Badge variant={variant}>{status}</Badge>;
}

export function RoleBadge({ role }: { role: OrganizationRole }) {
  const variant = role === "OWNER" ? "default" : role === "ADMIN" ? "outline" : "neutral";
  return <Badge variant={variant}>{role}</Badge>;
}
