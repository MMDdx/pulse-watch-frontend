import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict, intervalToDuration } from "date-fns";
import { ArrowLeft, ExternalLink, Monitor } from "lucide-react";
import { getIncident } from "../api/incidents-api";
import { getMonitors } from "@/features/monitors/api/monitors-api";
import { queryKeys } from "@/lib/query-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  IncidentStatusBadge,
} from "@/components/shared";

export default function IncidentDetailPage() {
  const { organizationId = "", incidentId = "" } = useParams<{
    organizationId: string;
    incidentId: string;
  }>();

  const incidentQuery = useQuery({
    queryKey: queryKeys.incident(organizationId, incidentId),
    queryFn: () => getIncident(organizationId, incidentId),
    enabled: organizationId !== "" && incidentId !== "",
  });

  // Detail endpoint returns the incident without monitor info; resolve the
  // monitor from the organization's monitor list for display.
  const monitorsQuery = useQuery({
    queryKey: queryKeys.monitors(organizationId),
    queryFn: () => getMonitors(organizationId),
    enabled: organizationId !== "",
  });

  if (incidentQuery.isLoading) return <LoadingState rows={4} />;
  if (incidentQuery.error || !incidentQuery.data) {
    return <ErrorState error={incidentQuery.error} onRetry={() => void incidentQuery.refetch()} />;
  }

  const incident = incidentQuery.data;
  const monitor = monitorsQuery.data?.find((m) => m.id === incident.monitorId);

  // Length of the incident: startedAt → resolvedAt (or "ongoing").
  const durationLabel = (() => {
    const start = new Date(incident.startedAt);
    const end = incident.resolvedAt ? new Date(incident.resolvedAt) : new Date();
    const parts = intervalToDuration({ start, end });
    const units: [number, string][] = [
      [parts.days ?? 0, "d"],
      [parts.hours ?? 0, "h"],
      [parts.minutes ?? 0, "m"],
      [parts.seconds ?? 0, "s"],
    ];
    const nonZero = units.filter(([v]) => v > 0).slice(0, 2);
    return nonZero.length ? nonZero.map(([v, u]) => `${v}${u}`).join(" ") : "0s";
  })();

  return (
    <div>
      <Link
        to={`/app/${organizationId}/incidents`}
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> All incidents
      </Link>

      <PageHeader title={incident.title} actions={<IncidentStatusBadge status={incident.status} />} />

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-semibold">Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Started at
              </p>
              <p className="mt-0.5 font-mono text-sm">
                {format(new Date(incident.startedAt), "MMM d, yyyy HH:mm:ss")}
              </p>
              <p className="text-[11px] text-faint-foreground">
                {formatDistanceToNowStrict(new Date(incident.startedAt), { addSuffix: true })}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Resolved at
              </p>
              {incident.resolvedAt ? (
                <>
                  <p className="mt-0.5 font-mono text-sm">
                    {format(new Date(incident.resolvedAt), "MMM d, yyyy HH:mm:ss")}
                  </p>
                  <p className="text-[11px] text-faint-foreground">
                    {formatDistanceToNowStrict(new Date(incident.resolvedAt), { addSuffix: true })}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-sm text-muted-foreground">Unresolved — ongoing incident</p>
              )}
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Duration
              </p>
              <p className="mt-0.5 text-sm">
                {incident.resolvedAt ? durationLabel : `${durationLabel} so far`}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Incident ID
              </p>
              <p className="mt-0.5 break-all font-mono text-xs">{incident.id}</p>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface-2 px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Affected monitor
            </p>
            {monitor ? (
              <Link
                to={`/app/${organizationId}/monitors/${monitor.id}`}
                className="mt-1 flex items-center gap-2 text-sm font-medium hover:text-primary"
              >
                <Monitor className="h-4 w-4 text-primary" /> {monitor.name}
                <ExternalLink className="h-3 w-3 text-faint-foreground" />
              </Link>
            ) : (
              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                {incident.monitorId}
              </p>
            )}
            {monitor && (
              <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                {monitor.url}
              </p>
            )}
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Incidents are managed by the Pulsewatch monitoring worker: they open automatically
            after repeated failures (3 consecutive) and resolve on a successful recovery check.
            The current backend exposes no manual acknowledge/resolve operations, so none are
            offered here.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
