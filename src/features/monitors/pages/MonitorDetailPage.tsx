import { useRef, useState } from "react";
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

/** Poll a queued manual check every few seconds until a NEW check lands
 * (the worker may be busy), giving up after this timeout. */
const MANUAL_CHECK_POLL_INTERVAL_MS = 3_000;
const MANUAL_CHECK_POLL_TIMEOUT_MS = 60_000;

/** Clamp for the monitor's intervalSeconds when auto-refreshing data. */
const MIN_REFRESH_MS = 10_000;
const MAX_REFRESH_MS = 60_000;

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

  /** Timestamp captured BEFORE the manual-check request is submitted, so a
   * very fast worker can never slip a result under the comparison clock. */
  const manualCheckQueuedAtRef = useRef<Date | null>(null);

  const monitorQuery = useQuery({
    queryKey: queryKeys.monitor(organizationId, monitorId),
    queryFn: () => getMonitor(organizationId, monitorId),
    enabled: organizationId !== "" && monitorId !== "",
  });

  const monitor = monitorQuery.data;
  const active = monitor?.status === "ACTIVE";

  /** Poll slightly slower than the monitor's own check interval so new
   * results arrive on screen without the user hitting Refresh. Paused
   * monitors produce no new data, so they don't need polling. */
  const refreshIntervalMs = monitor
    ? Math.min(
        MAX_REFRESH_MS,
        Math.max(MIN_REFRESH_MS, (monitor.intervalSeconds + 5) * 1000),
      )
    : MIN_REFRESH_MS;

  const checksQuery = useQuery({
    queryKey: queryKeys.monitorChecks(organizationId, monitorId, checksPage, CHECKS_LIMIT),
    queryFn: () => getChecks(organizationId, monitorId, { page: checksPage, limit: CHECKS_LIMIT }),
    enabled: organizationId !== "" && monitorId !== "",
    refetchInterval: active ? refreshIntervalMs : false,
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.monitorStats(organizationId, monitorId, statsPeriod),
    queryFn: () => getMonitorStats(organizationId, monitorId, statsPeriod),
    enabled: organizationId !== "" && monitorId !== "",
    refetchInterval: active ? refreshIntervalMs : false,
  });

  // Bucketed series matching the selected period. Older backends answer 404;
  // the chart then falls back to the latest checks, honestly labeled.
  const timeseriesQuery = useQuery({
    queryKey: queryKeys.monitorTimeseries(organizationId, monitorId, statsPeriod),
    queryFn: () => getMonitorTimeseries(organizationId, monitorId, statsPeriod),
    enabled: organizationId !== "" && monitorId !== "",
    retry: (failureCount, error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      return status !== 404 && failureCount < 2;
    },
    refetchInterval: active ? refreshIntervalMs : false,
  });

  const invalidateMonitor = () => {
    void queryClient.invalidateQueries({ queryKey: ["monitor", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-checks", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-stats", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-timeseries", organizationId, monitorId] });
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

  const invalidateMonitorData = () => {
    void queryClient.invalidateQueries({ queryKey: ["monitor", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-checks", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-stats", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: ["monitor-timeseries", organizationId, monitorId] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.monitors(organizationId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(organizationId) });
  };

  /**
   * Poll the history every few seconds until a check NEWER than the queue
   * timestamp arrives, then stop. Gives up after the timeout — the periodic
   * auto-refresh picks the result up later. The comparison timestamp was
   * captured BEFORE the request was submitted, so even a worker that
   * completes within milliseconds is still counted.
   */
  const pollForQueuedCheck = (queuedAt: Date) => {
    const startedAt = Date.now();

    const poll = async () => {
      if (Date.now() - startedAt > MANUAL_CHECK_POLL_TIMEOUT_MS) {
        toast.info("The manual check is still queued — results will appear shortly.");
        invalidateMonitorData();
        return;
      }

      let hasNewerCheck = false;
      try {
        const page = await getChecks(organizationId, monitorId, { page: 1, limit: 1 });
        const newest = page.data[0];
        // >= covers a fast worker that recorded the check in the same
        // second the request was submitted.
        hasNewerCheck = newest ? new Date(newest.checkedAt) >= queuedAt : false;
      } catch {
        // transient error: try again on the next tick
      }

      if (hasNewerCheck) {
        invalidateMonitorData();
        toast.success("New check result arrived");
      } else {
        window.setTimeout(() => void poll(), MANUAL_CHECK_POLL_INTERVAL_MS);
      }
    };

    window.setTimeout(() => void poll(), MANUAL_CHECK_POLL_INTERVAL_MS);
  };

  const manualCheckMutation = useMutation({
    mutationFn: () => runManualCheck(organizationId, monitorId),
    onMutate: () => {
      // Capture the reference time before the request goes out — the worker
      // may complete before the HTTP response returns.
      manualCheckQueuedAtRef.current = new Date();
      setManualCheckPending(true);
    },
    onSuccess: (response) => {
      toast.success(response.message ?? "Manual check queued");
      pollForQueuedCheck(manualCheckQueuedAtRef.current ?? new Date());
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
    },
    onSettled: () => setManualCheckPending(false),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteMonitor(organizationId, monitorId),
  });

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
              loading={manualCheckPending}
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
                timeseries={timeseriesQuery.isSuccess ? timeseriesQuery.data?.points : undefined}
                bucketSeconds={timeseriesQuery.data?.bucketSeconds}
                checks={checksQuery.data?.data ?? []}
                label={
                  timeseriesQuery.isSuccess
                    ? `Average response time (${statsPeriod})`
                    : "Latest 20 checks — even spacing"
                }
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
