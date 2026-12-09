import { Badge } from "@/components/ui/badge";
import type { MonitorCheck } from "@/types/api";

/**
 * Health derived ONLY from the latest check result. A monitor that has never
 * been checked is "No data" — never healthy. ACTIVE status ≠ healthy.
 */
export function LatestCheckBadge({ lastCheck }: { lastCheck: MonitorCheck | null }) {
  if (!lastCheck) {
    return <Badge variant="neutral" title="This monitor has never been checked">NO DATA</Badge>;
  }
  const variant =
    lastCheck.status === "SUCCESS" ? "success" : lastCheck.status === "FAILURE" ? "destructive" : "warning";
  const label =
    lastCheck.status === "SUCCESS" ? "UP" : lastCheck.status === "FAILURE" ? "DOWN" : "TIMEOUT";
  return (
    <Badge
      variant={variant}
      title={`Last check: ${lastCheck.status} · ${lastCheck.statusCode ?? "—"} · ${lastCheck.responseTime ?? "—"}ms`}
    >
      {label}
    </Badge>
  );
}
