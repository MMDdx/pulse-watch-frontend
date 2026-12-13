import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { ArrowLeft, Clock, Gauge, Pencil, Pause, Play, RefreshCw, Trash2, Zap } from "lucide-react";
import {
  getMonitor,
  getChecks,
  getMonitorStats,
  getMonitorTimeseries,
  pauseMonitor,
  resumeMonitor,
  runManualCheck,
  deleteMonitor,
} from "../api/monitors-api";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage } from "@/lib/api-client";
import { useOrganization } from "@/context/OrganizationContext";
import type { StatsPeriod } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  StatCard,
  LoadingState,
  LoadingCards,
  ErrorState,
  EmptyState,
  MonitorStatusBadge,
  ConfirmDialog,
  Pagination,
} from "@/components/shared";
import { LatestCheckBadge } from "@/features/dashboard/components/HealthBadge";
import { CheckHistoryTable } from "../components/CheckHistoryTable";
import { ResponseTimeChart } from "../components/ResponseTimeChart";
import { EditMonitorDialog } from "../components/MonitorFormDialog";
import { formatMs, formatNumber, formatPercent } from "@/lib/utils";

const CHECKS_LIMIT = 20;

/** Manual check polling: query the check history every 3s until a check
 * newer than the submitted-at timestamp appears, then refresh everything. */
const MANUAL_CHECK_POLL_INTERVAL_MS = 3_000;
/** Give up silently after this long and just refresh once. */
const MANUAL_CHECK_POLL_TIMEOUT_MS = 60_000;

/**
 * Auto-refresh policy for the detail page: poll roughly one check interval
 * after the latest possible scheduled check, clamped to a sane range.
 * The floor keeps fast monitors (interval 10-20s) from hammering the API;
 * the cap keeps slow monitors from looking frozen.
 */
export function autoRefreshIntervalMs(intervalSeconds: number | null | undefined): number {
  const seconds = typeof intervalSeconds === "number" && intervalSeconds > 0 ? intervalSeconds : 60;
  return Math.min(60_000, Math.max(10_000, (seconds + 5) * 1000));
}

export default function MonitorDetailPage() {
  const { organizationId = "", monitorId = "" } = useParams<{
    organizationId: string;
    monitorId: string;
  }>();
  const { isAdmin, demoteRole } = useOrganization();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [checksPage, setChecksPage] = useState(1);
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>("24h");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [manualCheckPending, setManualCheckPending] = useState(false);
  /** Timestamp captured immediately before a manual check is submitted;
   * used as the polling finish condition. */
  const manualCheckSubmittedAtRef = useRef<number | null>(null);
  /** Handle of the active manual-check polling timer (see
   * pollForManualCheckResult); cleared on unmount so no timer outlives the page. */
  const manualCheckPollRef = useRef<number | null>(null);
  /** True while a polling fetch is in flight — prevents overlapping requests
   * when the interval fires faster than the server answers. */
  const manualCheckPollInFlightRef = useRef(false);

  const monitorQuery = useQuery({
    queryKey: queryKeys.monitor(organizationId, monitorId),
    queryFn: () => getMonitor(organizationId, monitorId),
    enabled: organizationId !== "" && monitorId !== "",
    // Periodically refresh the monitor itself so scheduled status changes
    // (auto-pause at 6 consecutive failures, later resume) surface without a
    // manual refresh. The function form re-evaluates after every refetch:
    // polling stops as soon as the monitor is no longer ACTIVE.
    refetchInterval: (query) => {
      const monitor = query.state.data;
      if (!monitor || monitor.status !== "ACTIVE") return false;
      return autoRefreshIntervalMs(monitor.intervalSeconds);
    },
    refetchIntervalInBackground: false,
  });

  /** Auto-refresh interval for the other detail-page queries, or false to
   * stop polling (monitor not loaded yet or PAUSED — no scheduled checks
   * will be saved, so periodic requests would be pure waste). */
  const autoRefresh = (() => {
    const monitor = monitorQuery.data;
    if (!monitor || monitor.status !== "ACTIVE") return false as const;
    return autoRefreshIntervalMs(monitor.intervalSeconds);
  })();

  const checksQuery = useQuery({
    queryKey: queryKeys.monitorChecks(organizationId, monitorId, checksPage, CHECKS_LIMIT),
    queryFn: () => getChecks(organizationId, monitorId, { page: checksPage, limit: CHECKS_LIMIT }),
    enabled: organizationId !== "" && monitorId !== "",
    refetchInterval: autoRefresh,
    refetchIntervalInBackground: false,
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.monitorStats(organizationId, monitorId, statsPeriod),
    queryFn: () => getMonitorStats(organizationId, monitorId, statsPeriod),
    enabled: organizationId !== "" && monitorId !== "",
    refetchInterval: autoRefresh,
    refetchIntervalInBackground: false,
  });

  // Server-bucketed response-time series for the selected period. Older
  // deployments answer 404 — the chart then falls back to raw checks and
  // says so explicitly (retry:false keeps the fallback stable).
  const timeseriesQuery = useQuery({
    queryKey: queryKeys.monitorTimeseries(organizationId, monitorId, statsPeriod),
    queryFn: () => getMonitorTimeseries(organizationId, monitorId, statsPeriod),
    enabled: organizationId !== "" && monitorId !== "",
    refetchInterval: autoRefresh,
    refetchIntervalInBackground: false,
    retry: (failureCount, error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return failureCount < 2;
    },
  });

  const invalidateMonitor = () => {
    void queryClient.invalidateQueries({ queryKey: ["monitor", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-checks", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-stats", organizationId, monitorId] });
    void queryClient.invalidateQueries({
      queryKey: ["monitor-timeseries", organizationId, monitorId],
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.monitors(organizationId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(organizationId) });
  };

  const lifecycleMutation = useMutation({
    mutationFn: (action: "pause" | "resume") =>
      action === "pause"
        ? pauseMonitor(organizationId, monitorId)
        : resumeMonitor(organizationId, monitorId),
    onSuccess: (monitor) => {
      toast.success(
        monitor.status === "ACTIVE"
          ? "Monitor resumed — scheduled checks are starting"
          : "Monitor paused — scheduled checks stopped",
      );
      invalidateMonitor();
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
    },
  });

  const manualCheckMutation = useMutation({
    mutationFn: () => runManualCheck(organizationId, monitorId),
    onMutate: () => {
      // Capture the timestamp BEFORE submitting: the finish condition is a
      // check whose checkedAt is newer than this moment.
      manualCheckSubmittedAtRef.current = Date.now();
      setManualCheckPending(true);
    },
    onSuccess: (response) => {
      toast.success(response.message ?? "Manual check queued");
      // The check runs asynchronously in BullMQ. Poll the check history
      // every 3s until a check newer than the submitted timestamp shows up,
      // then refresh monitor details and statistics. Never fabricated.
      pollForManualCheckResult();
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
      setManualCheckPending(false);
    },
  });

  /**
   * Poll the check history every MANUAL_CHECK_POLL_INTERVAL_MS until a check
   * newer than the submitted timestamp appears (or the timeout elapses),
   * then refresh monitor details and statistics. No result is ever
   * fabricated client-side — only real stored checks end the polling.
   * The timer is tracked in manualCheckPollRef and cleared on unmount;
   * an in-flight guard prevents overlapping fetches.
   */
  const pollForManualCheckResult = () => {
    const submittedAt = manualCheckSubmittedAtRef.current;
    if (submittedAt == null) {
      setManualCheckPending(false);
      invalidateMonitor();
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - startedAt > MANUAL_CHECK_POLL_TIMEOUT_MS) {
        window.clearInterval(timer);
        manualCheckPollRef.current = null;
        setManualCheckPending(false);
        invalidateMonitor();
        return;
      }
      if (manualCheckPollInFlightRef.current) return; // skip overlapping tick
      manualCheckPollInFlightRef.current = true;
      void queryClient
        .fetchQuery({
          queryKey: queryKeys.monitorChecks(organizationId, monitorId, 1, CHECKS_LIMIT),
          queryFn: () => getChecks(organizationId, monitorId, { page: 1, limit: CHECKS_LIMIT }),
          staleTime: 0,
        })
        .then((page) => {
          const hasNewCheck = page.data.some(
            (check) => new Date(check.checkedAt).getTime() > submittedAt,
          );
          if (hasNewCheck) {
            window.clearInterval(timer);
            manualCheckPollRef.current = null;
            setManualCheckPending(false);
            invalidateMonitor();
          }
        })
        .catch(() => {
          /* transient fetch error: keep polling until the timeout */
        })
        .finally(() => {
          manualCheckPollInFlightRef.current = false;
        });
    }, MANUAL_CHECK_POLL_INTERVAL_MS);
    // Track the active timer so the unmount effect can clear it.
    manualCheckPollRef.current = timer;
  };

  // Cleanup: never leave a polling timer running after the page unmounts
  // (React Query observers tear down with the component, but this interval
  // is plain window state).
  useEffect(
    () => () => {
      if (manualCheckPollRef.current != null) {
        window.clearInterval(manualCheckPollRef.current);
        manualCheckPollRef.current = null;
      }
    },
    [],
  );

  const deleteMutation = useMutation({
    mutationFn: () => deleteMonitor(organizationId, monitorId),
  });

  const monitor = monitorQuery.data;

  if (monitorQuery.isLoading) {
    return (
      <div className="space-y-6">
        <LoadingCards count={4} />
        <LoadingState rows={6} />
      </div>
    );
  }
  if (monitorQuery.error || !monitor) {
    return (
      <div>
        <Link
          to={`/app/${organizationId}/monitors`}
          className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to monitors
        </Link>
        <ErrorState error={monitorQuery.error} onRetry={() => void monitorQuery.refetch()} />
      </div>
    );
  }

  const stats = statsQuery.data;
  const latestCheck = checksQuery.data?.data?.[0] ?? null;
  const active = monitor.status === "ACTIVE";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <Link
          to={`/app/${organizationId}/monitors`}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> All monitors
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight">{monitor.name}</h1>
          <MonitorStatusBadge status={monitor.status} />
          <LatestCheckBadge lastCheck={latestCheck} />
        </div>
        <p className="break-all font-mono text-xs text-muted-foreground">{monitor.url}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => invalidateMonitor()}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
        {isAdmin && (
          <>
            {active ? (
              <Button
                variant="outline"
                size="sm"
                loading={lifecycleMutation.isPending && lifecycleMutation.variables === "pause"}
                onClick={() => lifecycleMutation.mutate("pause")}
              >
                <Pause className="h-3.5 w-3.5" /> Pause
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                loading={lifecycleMutation.isPending && lifecycleMutation.variables === "resume"}
                onClick={() => lifecycleMutation.mutate("resume")}
              >
                <Play className="h-3.5 w-3.5 text-success" /> Resume
              </Button>
            )}
            <Button
              size="sm"
              loading={manualCheckPending || manualCheckMutation.isPending}
              disabled={!active}
              title={
                active
                  ? "Queue a one-time check now"
                  : "Resume the monitor to run manual checks (backend rejects checks on paused monitors)"
              }
              onClick={() => manualCheckMutation.mutate()}
            >
              <Zap className="h-3.5 w-3.5" /> Run check
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" /> Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:bg-destructive/10"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={`Uptime (${statsPeriod})`}
          value={formatPercent(stats?.uptimePercentage)}
          sub={
            stats
              ? `${formatNumber(stats.successfulChecks)}/${formatNumber(stats.totalChecks)} checks OK`
              : "loading…"
          }
          icon={Gauge}
          tone={
            stats?.uptimePercentage == null
              ? "default"
              : stats.uptimePercentage >= 95
                ? "success"
                : stats.uptimePercentage >= 80
                  ? "warning"
                  : "destructive"
          }
        />
        <StatCard
          label={`Avg response (${statsPeriod})`}
          value={formatMs(stats?.averageResponseTime)}
          sub="successful checks only"
          icon={Clock}
        />
        <StatCard
          label="Consecutive failures"
          value={monitor.consecutiveFailures}
          sub="monitor auto-pauses at 6"
          icon={Zap}
          tone={monitor.consecutiveFailures > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Last check"
          value={latestCheck ? format(new Date(latestCheck.checkedAt), "HH:mm:ss") : "—"}
          sub={
            latestCheck
              ? `${latestCheck.status} · ${latestCheck.statusCode ?? "—"} · ${formatMs(latestCheck.responseTime)}`
              : "never checked"
          }
          icon={Clock}
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-semibold">Response time history</CardTitle>
          <Select value={statsPeriod} onValueChange={(value) => setStatsPeriod(value as StatsPeriod)}>
            <SelectTrigger className="h-8 w-[110px] text-xs" aria-label="Statistics period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1h">Last hour</SelectItem>
              <SelectItem value="24h">Last 24 hours</SelectItem>
              <SelectItem value="7d">Last 7 days</SelectItem>
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent className="p-0">
          {statsQuery.isLoading && <LoadingState rows={2} />}
          {!statsQuery.isLoading && (
            <>
              <div className="grid grid-cols-2 divide-x divide-border border-b border-border sm:grid-cols-4">
                {[
                  ["Total checks", formatNumber(stats?.totalChecks)],
                  ["Successful", formatNumber(stats?.successfulChecks)],
                  ["Failed", formatNumber(stats?.failedChecks)],
                  ["Uptime", formatPercent(stats?.uptimePercentage)],
                ].map(([label, value]) => (
                  <div key={label} className="px-4 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {label}
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{value}</p>
                  </div>
                ))}
              </div>
              <ResponseTimeChart
                timeseries={timeseriesQuery.data}
                fallbackChecks={checksQuery.data?.data ?? []}
                fallbackError={timeseriesQuery.isError}
                period={statsPeriod}
                // Bucket timeline never reaches before the monitor existed.
                monitorCreatedAt={monitorQuery.data?.createdAt}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-semibold">Check history</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {checksQuery.isLoading && <LoadingState rows={4} />}
          {checksQuery.error && !checksQuery.isLoading && (
            <ErrorState error={checksQuery.error} onRetry={() => void checksQuery.refetch()} />
          )}
          {checksQuery.data && checksQuery.data.data.length === 0 && (
            <EmptyState
              icon={Clock}
              title="No checks recorded yet"
              description={
                active
                  ? isAdmin
                    ? "Checks appear when the scheduler runs — or queue one with “Run check”."
                    : "This monitor has not recorded any checks yet."
                  : "This monitor is paused. Resume it to start scheduled checks."
              }
            />
          )}
          {checksQuery.data && checksQuery.data.data.length > 0 && (
            <>
              <CheckHistoryTable checks={checksQuery.data.data} />
              <Pagination
                page={checksPage}
                totalPages={checksQuery.data.totalPages}
                total={checksQuery.data.total}
                onPageChange={setChecksPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      <EditMonitorDialog
        organizationId={organizationId}
        monitor={editOpen ? monitor : null}
        onUpdated={() => {
          setEditOpen(false);
          invalidateMonitor();
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete monitor"
        description="This permanently deletes the monitor along with its check history and incidents. This cannot be undone."
        confirmLabel="Delete monitor"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => {
          deleteMutation.mutate(undefined as never, {
            onSuccess: () => {
              toast.success("Monitor deleted");
              void queryClient.invalidateQueries({ queryKey: queryKeys.monitors(organizationId) });
              void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(organizationId) });
              navigate(`/app/${organizationId}/monitors`);
            },
            onError: (error) => {
              const status = (error as { response?: { status?: number } })?.response?.status;
              if (status === 403) demoteRole();
              toast.error(apiErrorMessage(error));
            },
          });
        }}
      />
    </div>
  );
}
