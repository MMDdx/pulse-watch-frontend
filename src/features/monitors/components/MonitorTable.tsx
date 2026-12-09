import { Link } from "react-router-dom";
import { Pencil, Pause, Play, Trash2 } from "lucide-react";
import type { Monitor } from "@/types/api";
import { Button } from "@/components/ui/button";
import { MonitorStatusBadge } from "@/components/shared";
import { formatDuration } from "@/lib/utils";

interface MonitorTableProps {
  monitors: Monitor[];
  isAdmin: boolean;
  organizationId: string;
  onPause: (monitor: Monitor) => void;
  onResume: (monitor: Monitor) => void;
  onEdit: (monitor: Monitor) => void;
  onDelete: (monitor: Monitor) => void;
  pendingId: string | null;
}

export function MonitorTable({
  monitors,
  isAdmin,
  organizationId,
  onPause,
  onResume,
  onEdit,
  onDelete,
  pendingId,
}: MonitorTableProps) {
  return (
    <div className="divide-y divide-border">
      {monitors.map((monitor) => {
        const pending = pendingId === monitor.id;
        return (
          <div key={monitor.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div className="min-w-0 flex-1 basis-52">
              <Link to={`/app/${organizationId}/monitors/${monitor.id}`} className="text-sm font-medium hover:text-primary">
                {monitor.name}
              </Link>
              <p className="truncate font-mono text-[11px] text-muted-foreground">{monitor.url}</p>
              <p className="mt-1 text-[11px] text-faint-foreground">
                every {formatDuration(monitor.intervalSeconds)} · timeout {monitor.timeoutSeconds}s
                {monitor.consecutiveFailures > 0 && (
                  <span className="text-warning"> · {monitor.consecutiveFailures} consecutive failures</span>
                )}
              </p>
            </div>
            <MonitorStatusBadge status={monitor.status} />
            <div className="ml-auto flex items-center gap-1.5">
              {isAdmin && (
                <>
                  {monitor.status === "ACTIVE" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() => onPause(monitor)}
                      title="Stop scheduled checks"
                    >
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() => onResume(monitor)}
                      title="Resume scheduled checks"
                    >
                      <Play className="h-3.5 w-3.5 text-success" /> Resume
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" disabled={pending} onClick={() => onEdit(monitor)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10"
                    disabled={pending}
                    onClick={() => onDelete(monitor)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
