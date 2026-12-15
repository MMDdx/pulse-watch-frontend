import { format } from "date-fns";
import { Ban } from "lucide-react";
import type { MonitorCheck } from "@/types/api";
import { CheckStatusBadge } from "@/components/shared";
import { timeAgo, formatMs } from "@/lib/utils";

/**
 * Check history. Wide screens get the five-column table; below the sm
 * breakpoint the same data renders as compact cards — a table row of
 * checked-at/result/code/time/error does not fit a 320px viewport without
 * cramped truncation, while a stacked card keeps every value readable and
 * nothing overlapping.
 */
export function CheckHistoryTable({ checks }: { checks: MonitorCheck[] }) {
  return (
    <>
      {/* Mobile: compact cards */}
      <ul className="space-y-2 sm:hidden">
        {checks.map((check) => (
          <li key={check.id} className="rounded-lg border border-border/70 bg-surface/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold">
                  {format(new Date(check.checkedAt), "MMM d, HH:mm:ss")}
                </p>
                <p className="text-[10px] text-faint-foreground">{timeAgo(check.checkedAt)}</p>
              </div>
              <CheckStatusBadge status={check.status} />
            </div>
            <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <div className="flex gap-1.5">
                <dt className="text-faint-foreground">HTTP</dt>
                <dd className="font-mono tabular-nums">{check.statusCode ?? "—"}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt className="text-faint-foreground">Time</dt>
                <dd className="font-mono tabular-nums">{formatMs(check.responseTime)}</dd>
              </div>
            </dl>
            {check.errorMessage ? (
              <p className="mt-2 break-words text-xs text-destructive/90" title={check.errorMessage}>
                {check.errorMessage}
              </p>
            ) : (
              <p className="mt-2 flex items-center gap-1 text-xs text-faint-foreground">
                <Ban className="h-3 w-3" /> no error
              </p>
            )}
          </li>
        ))}
      </ul>

      {/* Desktop: table */}
      <div className="hidden overflow-x-auto sm:block">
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
    </>
  );
}
