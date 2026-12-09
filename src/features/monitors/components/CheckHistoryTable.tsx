import { format } from "date-fns";
import { Ban } from "lucide-react";
import type { MonitorCheck } from "@/types/api";
import { CheckStatusBadge } from "@/components/shared";
import { timeAgo, formatMs } from "@/lib/utils";

export function CheckHistoryTable({ checks }: { checks: MonitorCheck[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
            <th className="px-5 py-2.5 font-semibold">Checked at</th>
            <th className="px-5 py-2.5 font-semibold">Result</th>
            <th className="px-5 py-2.5 font-semibold">HTTP code</th>
            <th className="px-5 py-2.5 font-semibold">Response time</th>
            <th className="px-5 py-2.5 font-semibold">Error</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => (
            <tr key={check.id} className="border-b border-border/60 last:border-0 hover:bg-surface-2/60">
              <td className="whitespace-nowrap px-5 py-3 font-mono text-xs">
                {format(new Date(check.checkedAt), "MMM d, HH:mm:ss")}
                <span className="block text-[10px] text-faint-foreground">{timeAgo(check.checkedAt)}</span>
              </td>
              <td className="px-5 py-3">
                <CheckStatusBadge status={check.status} />
              </td>
              <td className="px-5 py-3 font-mono text-xs tabular-nums">{check.statusCode ?? "—"}</td>
              <td className="px-5 py-3 font-mono text-xs tabular-nums">{formatMs(check.responseTime)}</td>
              <td className="max-w-[240px] px-5 py-3">
                {check.errorMessage ? (
                  <span className="block truncate text-xs text-destructive/90" title={check.errorMessage}>
                    {check.errorMessage}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs text-faint-foreground">
                    <Ban className="h-3 w-3" /> —
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
