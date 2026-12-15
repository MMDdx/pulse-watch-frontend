import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { format } from "date-fns";
import { useTheme } from "@/context/ThemeContext";
import type { MonitorCheck, MonitorTimeSeriesResponse, StatsPeriod } from "@/types/api";

/** Read a palette color from the CSS variables so the chart follows the theme. */
function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
}

const PERIOD_LABELS: Record<StatsPeriod, string> = {
  "1h": "last hour",
  "24h": "last 24 hours",
  "7d": "last 7 days",
};

/** Tick label format that suits each period's bucket width. */
const TICK_FORMATS: Record<StatsPeriod, string> = {
  "1h": "HH:mm",
  "24h": "HH:mm",
  "7d": "MMM d",
};

export interface ResponseTimeChartProps {
  /** Time series from GET …/timeseries?period=… (server-side buckets). */
  timeseries: MonitorTimeSeriesResponse | undefined;
  /** Fallback for older deployments without the timeseries endpoint: raw
   * check records (most recent first), rendered as individual points. */
  fallbackChecks?: MonitorCheck[];
  fallbackError?: boolean;
  period: StatsPeriod;
  /** Monitor creation timestamp (optional): the generated bucket timeline
   * never reaches before it — a monitor created mid-period shows no fake
   * empty buckets for the time before it existed. */
  monitorCreatedAt?: string;
}

/** Chart bucket row: derived from the server's bucket data; `successful` is
 * computed so the tooltip can show total / successful / failed volumes. */
export interface ChartBucket {
  time: number;
  responseTime: number | null;
  failed: number;
  checks: number;
  successful: number;
}

/**
 * Bucket width in seconds the backend's PostgreSQL DATE_BIN aggregation uses
 * for each period — 1h→60s, 24h→900s, 7d→7200s. The generated timeline must
 * use exactly these sizes to align with the returned bucket boundaries.
 */
export const BUCKET_SECONDS: Record<StatsPeriod, number> = {
  "1h": 60,
  "24h": 900,
  "7d": 7200,
};

/** Length of each period in seconds. */
const PERIOD_SECONDS: Record<StatsPeriod, number> = {
  "1h": 3600,
  "24h": 86_400,
  "7d": 604_800,
};

/** An empty bucket placeholder: no recorded checks — nothing fabricated. */
function emptyBucket(time: number): ChartBucket {
  return { time, responseTime: null, failed: 0, checks: 0, successful: 0 };
}

/**
 * Build the chart rows for a timeseries response.
 *
 * The backend only returns a point when at least one check exists in a
 * bucket, so `points` alone cannot distinguish "no checks ran" from other
 * gaps. This generates the full bucket timeline the period implies (aligned
 * to the backend's DATE_BIN boundaries — multiples of the bucket size, same
 * as PostgreSQL aligns them), starts no earlier than the monitor's creation,
 * and merges the real server points into it. Buckets without a server point
 * become { checks: 0, responseTime: null } — visibly different from a bucket
 * where checks ran and all failed (checks > 0, failed == checks). Exported
 * for tests.
 */
export function buildChartBuckets(
  timeseries: MonitorTimeSeriesResponse,
  period: StatsPeriod,
  monitorCreatedAt?: string,
): ChartBucket[] {
  const bucketMs = BUCKET_SECONDS[period] * 1000;
  // Anchor "now" to the current bucket boundary so the timeline is a row of
  // complete aligned buckets rather than a partial one ending mid-bucket.
  const now = Date.now();
  const lastBoundary = Math.floor(now / bucketMs) * bucketMs;
  // Number of buckets the selected period spans.
  const bucketCount = PERIOD_SECONDS[period] / BUCKET_SECONDS[period];
  let start = lastBoundary - (bucketCount - 1) * bucketMs;
  // Never generate buckets for a time before the monitor existed. The first
  // bucket to keep is the one CONTAINING the creation timestamp: a monitor
  // created at 12:00:30 with 60 s buckets can have checks in the 12:00:00
  // bucket, so the boundary at-or-before creation (floor, not ceil) is the
  // correct cutoff. floor never selects a bucket that fully precedes the
  // creation timestamp, so no pre-creation bucket is ever generated.
  const createdAtMs = monitorCreatedAt ? new Date(monitorCreatedAt).getTime() : null;
  if (createdAtMs != null && !Number.isNaN(createdAtMs)) {
    const firstAlive = Math.floor(createdAtMs / bucketMs) * bucketMs;
    if (firstAlive > start) start = firstAlive;
  }

  // Generate the full aligned timeline, then merge the real server points
  // (which only cover buckets that have checks) into it.
  const byTime = new Map<number, ChartBucket>();
  for (let t = start; t <= lastBoundary; t += bucketMs) {
    byTime.set(t, emptyBucket(t));
  }
  for (const point of timeseries.points) {
    const time = new Date(point.bucket).getTime();
    byTime.set(time, {
      time,
      responseTime: point.averageResponseTime,
      failed: point.failed,
      checks: point.checks,
      successful: Math.max(0, point.checks - point.failed),
    });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/** Tooltip lines for a hovered bucket: average response time (when
 * available) plus total / successful / failed check counts. An empty bucket
 * (no recorded checks) is explicitly labeled, distinct from a bucket where
 * every recorded check failed. Exported for tests. */
export function bucketTooltipLines(
  value: number | null | undefined,
  failed?: number,
  checks?: number,
): string[] {
  const lines: string[] = [];
  if (checks != null && checks === 0) {
    lines.push("No checks recorded in this bucket");
    return lines;
  }
  if (value == null) {
    lines.push("Avg response time: no successful checks");
  } else {
    lines.push(`Avg response time: ${Math.round(Number(value))}ms`);
  }
  if (checks != null) {
    lines.push(`Total checks: ${checks}`);
    const failedCount = failed ?? 0;
    lines.push(`Successful: ${checks - failedCount}`);
    lines.push(`Failed: ${failedCount}`);
    if (failedCount === checks && checks > 0) {
      lines.push("All checks in this bucket failed");
    }
  }
  return lines;
}

/**
 * Response-time chart driven by the backend's time-series endpoint. The
 * bucket timeline is generated from the period (aligned to the backend's
 * DATE_BIN boundaries) and the real server points are merged into it, so a
 * bucket with no recorded checks is visibly present as a gap rather than
 * being silently skipped by a line connecting its neighbors. Buckets where
 * every check failed (null average with checks > 0) render as real gaps too,
 * never fabricated or bridged over. The tooltip always shows the bucket's
 * total / successful / failed check counts alongside the average — "No
 * checks recorded" for empty buckets, "All checks in this bucket failed"
 * for failed-only ones. Below the response-time chart, a compact bar chart
 * visualizes check volume from the same bucket data — successful and failed
 * checks are distinguished by color; its vertical scale is independent of
 * the response-time scale. When the endpoint is unavailable (older
 * deployment, 404), the chart clearly labels its fallback: raw recent
 * checks, not period statistics.
 */
export function ResponseTimeChart({
  timeseries,
  fallbackChecks,
  fallbackError,
  period,
  monitorCreatedAt,
}: ResponseTimeChartProps) {
  const { theme } = useTheme();
  const gridColor = cssVar("--color-border");
  const labelColor = cssVar("--color-muted-foreground");
  const primaryColor = cssVar("--color-primary");
  const successColor = cssVar("--color-success");
  const failureColor = cssVar("--color-destructive");
  const tooltipBg = cssVar("--color-surface-2");
  const tooltipBorder = cssVar("--color-border-strong");

  const data: Array<ChartBucket | { time: number; responseTime: number | null }> = (() => {
    if (timeseries) {
      return buildChartBuckets(timeseries, period, monitorCreatedAt);
    }
    return [...(fallbackChecks ?? [])]
      .reverse()
      .map((check) => ({
        time: new Date(check.checkedAt).getTime(),
        responseTime: check.responseTime ?? null,
      }));
  })();

  // A timeseries with every bucket empty (a monitor created moments ago, or
  // genuinely no checks) renders the no-data message instead of a row of
  // zero-check buckets.
  const hasAnyChecks = data.some(
    (bucket): bucket is ChartBucket => "checks" in bucket && bucket.checks > 0,
  );
  if (data.length === 0 || (timeseries && !hasAnyChecks)) {
    return (
      <p className="px-5 pb-5 text-sm text-muted-foreground">
        No check data for the {PERIOD_LABELS[period]} — the chart appears once this monitor has
        checks in the selected period.
      </p>
    );
  }

  return (
    <div>
      <div className="h-56 w-full px-2 pb-3 sm:px-4">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="responseFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={primaryColor} stopOpacity={0.35} />
                <stop offset="95%" stopColor={primaryColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(value: number) => format(new Date(value), TICK_FORMATS[period])}
              tick={{ fill: labelColor, fontSize: 10 }}
              stroke={gridColor}
              tickLine={false}
            />
            <YAxis
              width={42}
              tickFormatter={(value: number) => `${value}ms`}
              tick={{ fill: labelColor, fontSize: 10 }}
              stroke={gridColor}
              tickLine={false}
            />
            <Tooltip
              key={theme}
              contentStyle={{
                background: tooltipBg,
                border: `1px solid ${tooltipBorder}`,
                borderRadius: 8,
                fontSize: 12,
              }}
              labelFormatter={(label) => format(new Date(Number(label)), "MMM d, HH:mm:ss")}
              formatter={(value, _name, entry) => {
                const payload = (entry as { payload?: { failed?: number; checks?: number } })
                  ?.payload;
                // Recharts types the value as ValueType (string | number);
                // the chart's own data only ever puts number | null there.
                const numeric =
                  typeof value === "number" ? value : value == null ? null : Number(value);
                return bucketTooltipLines(numeric, payload?.failed, payload?.checks).map(
                  (line, index) => [line, index === 0 ? "Response time" : ""] as [string, string],
                ) as [string, string][];
              }}
            />
            <Area
              type="monotone"
              dataKey="responseTime"
              stroke={primaryColor}
              strokeWidth={1.8}
              fill="url(#responseFill)"
              // Buckets with only failed checks have null responseTime; connecting
              // them would visually hide those outage periods — keep the gaps.
              connectNulls={false}
              dot={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {timeseries && (
        <div className="h-20 w-full border-t border-border/60 px-2 pb-2 sm:px-4">
          <p className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Check volume per bucket
          </p>
          <ResponsiveContainer width="100%" height="85%">
            <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="time"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tickFormatter={(value: number) => format(new Date(value), TICK_FORMATS[period])}
                tick={{ fill: labelColor, fontSize: 10 }}
                stroke={gridColor}
                tickLine={false}
              />
              <YAxis
                width={42}
                allowDecimals={false}
                tick={{ fill: labelColor, fontSize: 10 }}
                stroke={gridColor}
                tickLine={false}
              />
              <Tooltip
                key={theme}
                cursor={{ fill: "rgba(128,128,128,0.15)" }}
                contentStyle={{
                  background: tooltipBg,
                  border: `1px solid ${tooltipBorder}`,
                  borderRadius: 8,
                  fontSize: 12,
                }}
                labelFormatter={(label) => format(new Date(Number(label)), "MMM d, HH:mm:ss")}
                formatter={(value, name, entry) => {
                  const payload = (entry as { payload?: ChartBucket })?.payload;
                  const checks = payload?.checks ?? 0;
                  const label = name === "failed" ? "Failed" : "Successful";
                  return [`${value ?? 0} of ${checks} checks`, label] as [string, string];
                }}
              />
              <Bar
                dataKey="successful"
                stackId="volume"
                name="Successful"
                fill={successColor}
                isAnimationActive={false}
              />
              <Bar
                dataKey="failed"
                stackId="volume"
                name="Failed"
                fill={failureColor}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {!timeseries && (
        <p className="border-t border-border px-5 py-2 text-[11px] text-faint-foreground">
          {fallbackError
            ? "Time-series endpoint unavailable — showing the latest individual checks from this page instead of period statistics."
            : "Latest individual checks (no time-series endpoint on this deployment) — not period statistics."}
        </p>
      )}
    </div>
  );
}
