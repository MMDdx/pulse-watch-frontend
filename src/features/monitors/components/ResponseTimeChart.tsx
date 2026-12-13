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

/** Build the chart rows from the server's bucket data. Exported for tests. */
export function buildChartBuckets(timeseries: MonitorTimeSeriesResponse): ChartBucket[] {
  return timeseries.points.map((point) => ({
    time: new Date(point.bucket).getTime(),
    responseTime: point.averageResponseTime,
    failed: point.failed,
    checks: point.checks,
    successful: Math.max(0, point.checks - point.failed),
  }));
}

/** Tooltip lines for a hovered bucket: average response time (when
 * available) plus total / successful / failed check counts. Exported for
 * tests. */
export function bucketTooltipLines(
  value: number | null | undefined,
  failed?: number,
  checks?: number,
): string[] {
  const lines: string[] = [];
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
 * Response-time chart driven by the backend's time-series endpoint. Each
 * point is a real server-computed bucket average; buckets with no data —
 * including periods where every check failed (null average) — render as real
 * gaps, never fabricated or bridged over. The tooltip always shows the
 * bucket's total / successful / failed check counts alongside the average.
 * Below the response-time chart, a compact bar chart visualizes check
 * volume from the same bucket data — successful and failed checks are
 * distinguished by color; its vertical scale is independent of the
 * response-time scale. When the endpoint is unavailable (older deployment,
 * 404), the chart clearly labels its fallback: raw recent checks, not
 * period statistics.
 */
export function ResponseTimeChart({
  timeseries,
  fallbackChecks,
  fallbackError,
  period,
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
      return buildChartBuckets(timeseries);
    }
    return [...(fallbackChecks ?? [])]
      .reverse()
      .map((check) => ({
        time: new Date(check.checkedAt).getTime(),
        responseTime: check.responseTime ?? null,
      }));
  })();

  if (data.length === 0) {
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
