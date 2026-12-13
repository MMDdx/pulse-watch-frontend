import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format, formatDistanceToNowStrict, intervalToDuration } from "date-fns";
import { ArrowLeft, BadgeCheck, ExternalLink, Monitor } from "lucide-react";
import { getIncident, acknowledgeIncident } from "../api/incidents-api";
import { getMonitors } from "@/features/monitors/api/monitors-api";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  const queryClient = useQueryClient();

  const incidentQuery = useQuery({
    queryKey: queryKeys.incident(organizationId, incidentId),
    queryFn: () => getIncident(organizationId, incidentId),
    enabled: organizationId !== "" && incidentId !== "",
    // Refresh every 30s while the incident is still OPEN or ACKNOWLEDGED so
    // the worker's automatic resolution and any other member's acknowledgment
    // appear without a manual reload. The function form re-evaluates after
    // every refetch: once the incident is RESOLVED, polling stops. The
    // acknowledging user and timestamp are fields of the incident payload and
    // keep rendering after resolution.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "OPEN" || status === "ACKNOWLEDGED" ? 30_000 : false;
    },
    refetchIntervalInBackground: false,
  });

  // The detail endpoint includes the monitor; the monitors list is only a
  // fallback for older deployments that returned the incident without it.
  const monitorsQuery = useQuery({
    queryKey: queryKeys.monitors(organizationId),
    queryFn: () => getMonitors(organizationId),
    enabled: organizationId !== "",
  });

  const acknowledgeMutation = useMutation({
    mutationFn: () => acknowledgeIncident(organizationId, incidentId),
    onSuccess: (incident) => {
      toast.success("Incident acknowledged");
      // Refresh the incident detail and list (and dashboard counters) so the
      // acknowledged state, user and timestamp come from the server.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.incident(organizationId, incidentId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.incidents(organizationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(organizationId) });
      // Optimistically show the server payload while queries refetch.
      queryClient.setQueryData(queryKeys.incident(organizationId, incidentId), incident);
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        // Another request acknowledged or resolved it in the meantime —
        // refresh so the latest backend state is displayed.
        toast.error("The incident is no longer open — refreshing its latest state");
        void queryClient.invalidateQueries({
          queryKey: queryKeys.incident(organizationId, incidentId),
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.incidents(organizationId) });
        return;
      }
      toast.error(apiErrorMessage(error));
    },
  });

  if (incidentQuery.isLoading) return <LoadingState rows={4} />;
  if (incidentQuery.error || !incidentQuery.data) {
    return <ErrorState error={incidentQuery.error} onRetry={() => void incidentQuery.refetch()} />;
  }

  const incident = incidentQuery.data;
  // Prefer the monitor embedded in the incident; resolve from the list otherwise.
  const monitor =
    incident.monitor ?? monitorsQuery.data?.find((m) => m.id === incident.monitorId);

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

  const acknowledgedBy = incident.acknowledgedBy ?? null;
  const isAcknowledged = incident.status === "ACKNOWLEDGED";
  const isResolved = incident.status === "RESOLVED";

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
          {incident.status === "OPEN" && (
            <Button
              size="sm"
              loading={acknowledgeMutation.isPending}
              onClick={() => acknowledgeMutation.mutate()}
            >
              <BadgeCheck className="h-3.5 w-3.5" /> Acknowledge
            </Button>
          )}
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

          {/* Acknowledgment block — shown for ACKNOWLEDGED incidents and for
              RESOLVED ones that were acknowledged before resolution. */}
          {(acknowledgedBy || incident.acknowledgedAt) && (
            <div
              className="rounded-lg border border-warning/40 bg-warning/5 px-4 py-3"
              data-testid="incident-acknowledgment"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-warning">
                Acknowledgment
              </p>
              <div className="mt-1 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Acknowledged by
                  </p>
                  <p className="mt-0.5 text-sm font-medium">
                    {acknowledgedBy?.email ?? "A member who has since been removed"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Acknowledged at
                  </p>
                  {incident.acknowledgedAt ? (
                    <>
                      <p className="mt-0.5 font-mono text-sm">
                        {format(new Date(incident.acknowledgedAt), "MMM d, yyyy HH:mm")}
                      </p>
                      <p className="text-[11px] text-faint-foreground">
                        {formatDistanceToNowStrict(new Date(incident.acknowledgedAt), {
                          addSuffix: true,
                        })}
                      </p>
                    </>
                  ) : (
                    <p className="mt-0.5 text-sm text-muted-foreground">—</p>
                  )}
                </div>
              </div>
              {isResolved && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Acknowledgment was recorded before the incident resolved.
                </p>
              )}
            </div>
          )}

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
            {isAcknowledged
              ? " This incident is acknowledged — the team knows about it; resolution still happens automatically when the service recovers."
              : isResolved
                ? " This incident was resolved automatically by the monitoring worker when the service recovered."
                : " Any organization member can acknowledge an open incident to record that it is being looked into."}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
