import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { Activity, AlertTriangle, Eye, PauseCircle, RefreshCw } from "lucide-react";
import { getDashboard } from "../api/dashboard-api";
import { queryKeys } from "@/lib/query-client";
import { useOrganization } from "@/context/OrganizationContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PageHeader,
  StatCard,
  LoadingState,
  LoadingCards,
  ErrorState,
  EmptyState,
  MonitorStatusBadge,
  IncidentStatusBadge,
} from "@/components/shared";
import { LatestCheckBadge } from "../components/HealthBadge";
import { formatMs } from "@/lib/utils";

// Poll slightly slower than the fastest active monitor's interval
// (clamped) so the dashboard reflects new results on its own.
const MIN_POLL_MS = 10_000;
const MAX_POLL_MS = 60_000;

export default function DashboardPage() {
  const { organizationId = "" } = useParams<{ organizationId: string }>();
  const { isAdmin } = useOrganization();

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: queryKeys.dashboard(organizationId),
    queryFn: () => getDashboard(organizationId),
    enabled: organizationId !== "",
    refetchInterval: (query) => {
      const dashboard = query.state.data as
        | { recentMonitors?: { status?: string; intervalSeconds?: number }[] }
        | undefined;
      const activeIntervals = (dashboard?.recentMonitors ?? [])
        .filter((monitor) => monitor.status === "ACTIVE")
        .map((monitor) => monitor.intervalSeconds ?? 60);
      if (activeIntervals.length === 0) return false;
      const fastest = Math.min(...activeIntervals);
      return Math.min(MAX_POLL_MS, Math.max(MIN_POLL_MS, (fastest + 5) * 1000));
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <LoadingCards count={4} />
        <LoadingState rows={4} />
      </div>
    );
  }
  if (error || !data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  const { summary, recentMonitors, recentIncidents } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Monitoring overview · refreshed every 30s${isRefetching ? " (refreshing…)" : ""}`}
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} loading={isRefetching}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total monitors" value={summary.totalMonitors} icon={Activity} />
        <StatCard
          label="Active monitors"
          value={summary.activeMonitors}
          sub="scheduled & checking"
          icon={Activity}
          tone="success"
        />
        <StatCard label="Paused monitors" value={summary.pausedMonitors} icon={PauseCircle} tone="warning" />
        <StatCard
          label="Open incidents"
          value={summary.openIncidents}
          sub="OPEN + ACKNOWLEDGED"
          icon={AlertTriangle}
          tone={summary.openIncidents > 0 ? "destructive" : "success"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold">Recent monitors</CardTitle>
            <Link to={`/app/${organizationId}/monitors`} className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {recentMonitors.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No monitors yet"
                description={
                  isAdmin
                    ? "Create your first HTTP monitor to start tracking uptime and response times."
                    : "An admin of this organization needs to create the first monitor."
                }
                action={
                  isAdmin ? (
                    <Link to={`/app/${organizationId}/monitors/new`}>
                      <Button size="sm">Create monitor</Button>
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y divide-border">
                {recentMonitors.map((monitor) => (
                  <Link
                    key={monitor.id}
                    to={`/app/${organizationId}/monitors/${monitor.id}`}
                    className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{monitor.name}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">{monitor.url}</p>
                    </div>
                    <div className="hidden items-center gap-2 sm:flex">
                      <MonitorStatusBadge status={monitor.status} />
                      <LatestCheckBadge lastCheck={monitor.lastCheck} />
                    </div>
                    <div className="w-20 text-right text-[11px] text-muted-foreground">
                      {monitor.lastCheck ? (
                        <>
                          {formatMs(monitor.lastCheck.responseTime)}
                          <span className="block text-faint-foreground">
                            {formatDistanceToNowStrict(new Date(monitor.lastCheck.checkedAt), { addSuffix: true })}
                          </span>
                        </>
                      ) : (
                        <span className="text-faint-foreground">never checked</span>
                      )}
                    </div>
                    <Eye className="h-3.5 w-3.5 shrink-0 text-faint-foreground" />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold">Recent incidents</CardTitle>
            <Link to={`/app/${organizationId}/incidents`} className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {recentIncidents.length === 0 ? (
              <EmptyState
                icon={AlertTriangle}
                title="No incidents"
                description="Nothing has breached the failure threshold. Incidents open automatically after repeated failures."
              />
            ) : (
              <div className="divide-y divide-border">
                {recentIncidents.map((incident) => (
                  <Link
                    key={incident.id}
                    to={`/app/${organizationId}/incidents/${incident.id}`}
                    className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{incident.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {incident.monitor ? incident.monitor.name : incident.monitorId}
                      </p>
                    </div>
                    <IncidentStatusBadge status={incident.status} />
                    <span className="hidden w-24 text-right text-[11px] text-muted-foreground sm:block">
                      {formatDistanceToNowStrict(new Date(incident.startedAt), { addSuffix: true })}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
