import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Activity, Plus, RefreshCw, Search } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import {
  getMonitors,
  pauseMonitor,
  resumeMonitor,
  deleteMonitor,
} from "../api/monitors-api";
import { autoRefreshIntervalMs } from "./MonitorDetailPage";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage } from "@/lib/api-client";
import { useOrganization } from "@/context/OrganizationContext";
import type { Monitor, MonitorStatus } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  ConfirmDialog,
} from "@/components/shared";
import { MonitorTable } from "../components/MonitorTable";
import { CreateMonitorDialog, EditMonitorDialog } from "../components/MonitorFormDialog";

type StatusFilter = "ALL" | "ACTIVE" | "PAUSED";

export default function MonitorsPage() {
  const { organizationId = "" } = useParams<{ organizationId: string }>();
  const { isAdmin, demoteRole } = useOrganization();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [editMonitor, setEditMonitor] = useState<Monitor | null>(null);
  const [deleteMonitorId, setDeleteMonitorId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const { data: monitors, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.monitors(organizationId),
    queryFn: () => getMonitors(organizationId),
    enabled: organizationId !== "",
    // Auto-refresh the list so scheduled checks, auto-pausing after repeated
    // failures and status changes surface without a manual Refresh. Polling
    // follows the fastest ACTIVE monitor ((intervalSeconds + 5)s, clamped to
    // [10s, 60s]); the function form re-evaluates after every refetch, so
    // polling stops as soon as the backend pauses the last active monitor.
    refetchInterval: (query) => {
      const active = (query.state.data ?? []).filter((m) => m.status === "ACTIVE");
      if (active.length === 0) return false;
      const fastest = Math.min(...active.map((m) => m.intervalSeconds));
      return autoRefreshIntervalMs(fastest);
    },
    refetchIntervalInBackground: false,
  });

  const invalidateMonitors = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.monitors(organizationId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(organizationId) });
  };

  const lifecycleMutation = useMutation({
    mutationFn: ({ monitor, action }: { monitor: Monitor; action: "pause" | "resume" }) =>
      action === "pause"
        ? pauseMonitor(organizationId, monitor.id)
        : resumeMonitor(organizationId, monitor.id),
    onMutate: ({ monitor }) => setPendingId(monitor.id),
    onSuccess: (monitor) => {
      toast.success(
        monitor.status === "ACTIVE"
          ? "Monitor resumed — scheduled checks are starting"
          : "Monitor paused — scheduled checks stopped",
      );
      setPendingId(null);
      invalidateMonitors();
    },
    onError: (mutationError) => {
      const status = (mutationError as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(mutationError));
      setPendingId(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (monitorId: string) => deleteMonitor(organizationId, monitorId),
  });

  const filtered = useMemo(() => {
    if (!monitors) return [];
    const needle = search.trim().toLowerCase();
    return monitors.filter((monitor) => {
      const matchesStatus =
        statusFilter === "ALL" || monitor.status === (statusFilter as MonitorStatus);
      const matchesSearch =
        !needle ||
        monitor.name.toLowerCase().includes(needle) ||
        monitor.url.toLowerCase().includes(needle);
      return matchesStatus && matchesSearch;
    });
  }, [monitors, search, statusFilter]);

  return (
    <div>
      <PageHeader
        title="Monitors"
        description={
          isAdmin
            ? "HTTP endpoints this organization checks on a schedule."
            : "HTTP endpoints this organization checks on a schedule (read-only for your role)."
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            {isAdmin && (
              <Button size="sm" onClick={() => navigate(`/app/${organizationId}/monitors/new`)}>
                <Plus className="h-3.5 w-3.5" /> New monitor
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint-foreground" />
          <Input
            className="pl-8"
            placeholder="Search by name or URL…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search monitors"
          />
        </div>
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
          <SelectTrigger className="h-9 w-[140px]" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            <SelectItem value="ACTIVE">Active only</SelectItem>
            <SelectItem value="PAUSED">Paused only</SelectItem>
          </SelectContent>
        </Select>
        {monitors && (
          <span className="text-xs text-muted-foreground">
            {filtered.length} of {monitors.length}
          </span>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading && <LoadingState rows={4} />}
          {error && !isLoading && <ErrorState error={error} onRetry={() => refetch()} />}

          {monitors && monitors.length === 0 && (
            <EmptyState
              icon={Activity}
              title="No monitors yet"
              description={
                isAdmin
                  ? "Create your first HTTP monitor to track uptime, response times and incidents."
                  : "An OWNER or ADMIN of this organization needs to create the first monitor."
              }
              action={
                isAdmin ? (
                  <Link to={`/app/${organizationId}/monitors/new`}>
                    <Button size="sm">Create monitor</Button>
                  </Link>
                ) : undefined
              }
            />
          )}

          {monitors && monitors.length > 0 && filtered.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-muted-foreground">
              No monitors match your search or filter.
            </div>
          )}

          {filtered.length > 0 && (
            <MonitorTable
              monitors={filtered}
              isAdmin={isAdmin}
              organizationId={organizationId}
              pendingId={pendingId}
              onPause={(monitor) => lifecycleMutation.mutate({ monitor, action: "pause" })}
              onResume={(monitor) => lifecycleMutation.mutate({ monitor, action: "resume" })}
              onEdit={(monitor) => setEditMonitor(monitor)}
              onDelete={(monitor) => setDeleteMonitorId(monitor.id)}
            />
          )}
        </CardContent>
      </Card>

      {createOpen && (
        <Dialog open onOpenChange={setCreateOpen}>
          <CreateMonitorDialog
            organizationId={organizationId}
            onCreated={() => {
              setCreateOpen(false);
              invalidateMonitors();
            }}
          />
        </Dialog>
      )}

      <EditMonitorDialog
        organizationId={organizationId}
        monitor={editMonitor}
        onUpdated={() => {
          setEditMonitor(null);
          invalidateMonitors();
        }}
      />

      <ConfirmDialog
        open={deleteMonitorId !== null}
        onOpenChange={(open) => !open && setDeleteMonitorId(null)}
        title="Delete monitor"
        description="This permanently deletes the monitor along with its check history and incidents. This cannot be undone."
        confirmLabel="Delete monitor"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteMonitorId) return;
          deleteMutation.mutate(deleteMonitorId, {
            onSuccess: () => {
              toast.success("Monitor deleted");
              setDeleteMonitorId(null);
              invalidateMonitors();
            },
            onError: (deleteError) => {
              const status = (deleteError as { response?: { status?: number } })?.response?.status;
              if (status === 403) demoteRole();
              toast.error(apiErrorMessage(deleteError));
              setDeleteMonitorId(null);
            },
          });
        }}
      />
    </div>
  );
}
