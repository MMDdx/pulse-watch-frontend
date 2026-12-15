import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { AlertTriangle, Plus, Search } from "lucide-react";
import { getIncidents } from "../api/incidents-api";
import { queryKeys } from "@/lib/query-client";
import { useOrganization } from "@/context/OrganizationContext";
import { Button } from "@/components/ui/button";
import { CreateIncidentDialog } from "../components/CreateIncidentDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  IncidentStatusBadge,
} from "@/components/shared";
import type { IncidentStatus } from "@/types/api";

type StatusFilter = "ALL" | "OPEN" | "ACKNOWLEDGED" | "RESOLVED";

export default function IncidentsPage() {
  const { organizationId = "" } = useParams<{ organizationId: string }>();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  // Manual creation is admin-only on the backend (assertOrganizationAdmin).
  // isAdmin stays false until the server-resolved role confirms it, so the
  // action never renders on a stale local hint — and the backend still
  // authorizes the submission itself.
  const { isAdmin, roleResolved } = useOrganization();

  const { data: incidents, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.incidents(organizationId),
    queryFn: () => getIncidents(organizationId),
    enabled: organizationId !== "",
    // Auto-refresh every 30s so newly created and worker-resolved incidents
    // appear without a manual reload — even when everything currently shown
    // is RESOLVED, new incidents can open at any time. Background tabs stay
    // silent (refetchIntervalInBackground: false). Filters and search are
    // component state and survive refetches untouched.
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const filtered = useMemo(() => {
    if (!incidents) return [];
    const needle = search.trim().toLowerCase();
    return incidents.filter((incident) => {
      const matchesStatus =
        statusFilter === "ALL" || incident.status === (statusFilter as IncidentStatus);
      const matchesSearch =
        !needle ||
        incident.title.toLowerCase().includes(needle) ||
        (incident.monitor?.name ?? "").toLowerCase().includes(needle);
      return matchesStatus && matchesSearch;
    });
  }, [incidents, statusFilter, search]);

  const counts = useMemo(() => {
    const base = { OPEN: 0, ACKNOWLEDGED: 0, RESOLVED: 0 };
    for (const incident of incidents ?? []) base[incident.status] += 1;
    return base;
  }, [incidents]);

  return (
    <div>
      <PageHeader
        title="Incidents"
        description="Opened automatically after repeated failures and resolved on recovery."
        actions={
          roleResolved && isAdmin ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Create incident
            </Button>
          ) : undefined
        }
      />

      <CreateIncidentDialog
        organizationId={organizationId}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint-foreground" />
          <Input
            className="pl-8"
            placeholder="Search incidents…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search incidents"
          />
        </div>
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
          <SelectTrigger className="h-9 w-[160px]" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            <SelectItem value="OPEN">Open</SelectItem>
            <SelectItem value="ACKNOWLEDGED">Acknowledged</SelectItem>
            <SelectItem value="RESOLVED">Resolved</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex gap-1.5 text-[11px] text-muted-foreground">
          <span className="rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-destructive">
            {counts.OPEN} open
          </span>
          <span className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-warning">
            {counts.ACKNOWLEDGED} ack
          </span>
          <span className="rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-success">
            {counts.RESOLVED} resolved
          </span>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading && <LoadingState rows={4} />}
          {error && !isLoading && <ErrorState error={error} onRetry={() => refetch()} />}

          {incidents && incidents.length === 0 && (
            <EmptyState
              icon={AlertTriangle}
              title="No incidents"
              description="Nothing has breached the failure threshold. Incidents open automatically after 3 consecutive failures and auto-resolve on recovery."
            />
          )}

          {incidents && incidents.length > 0 && filtered.length === 0 && (
            <div className="px-5 py-10 text-center text-sm text-muted-foreground">
              No incidents match your search or filter.
            </div>
          )}

          {filtered.length > 0 && (
            <div className="divide-y divide-border">
              {filtered.map((incident) => (
                <Link
                  key={incident.id}
                  to={`/app/${organizationId}/incidents/${incident.id}`}
                  className="flex flex-wrap items-center gap-3 px-5 py-4 transition-colors hover:bg-surface-2"
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate text-sm font-medium">{incident.title}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {incident.monitor ? (
                        <>
                          {incident.monitor.name} ·{" "}
                          <span className="font-mono">{incident.monitor.url}</span>
                        </>
                      ) : (
                        <span className="font-mono">{incident.monitorId}</span>
                      )}
                    </p>
                  </div>
                  <IncidentStatusBadge status={incident.status} />
                  {/* Acknowledgment info — only when the incident was acknowledged. */}
                  {incident.acknowledgedBy && (
                    <span
                      className="hidden max-w-40 truncate text-[11px] text-muted-foreground sm:inline-block"
                      title={`Acknowledged by ${incident.acknowledgedBy.email}`}
                    >
                      ack · {incident.acknowledgedBy.email}
                    </span>
                  )}
                  <div className="ml-auto text-right text-[11px] text-muted-foreground">
                    <span className="block">
                      opened{" "}
                      {formatDistanceToNowStrict(new Date(incident.startedAt), { addSuffix: true })}
                    </span>
                    <span className="block text-faint-foreground">
                      {incident.resolvedAt
                        ? `resolved ${formatDistanceToNowStrict(new Date(incident.resolvedAt), { addSuffix: true })}`
                        : incident.acknowledgedAt
                          ? `acknowledged ${formatDistanceToNowStrict(new Date(incident.acknowledgedAt), { addSuffix: true })}`
                          : "unresolved"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
