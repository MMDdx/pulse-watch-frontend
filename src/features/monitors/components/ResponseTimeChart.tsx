import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { format } from "date-fns";
import { useTheme } from "@/context/ThemeContext";
import type { MonitorCheck, TimeseriesPoint } from "@/types/api";

/** Read a palette color from the CSS variables so the chart follows the theme. */
function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
}

export interface ResponseTimeChartProps {
  /** Bucketed series for the selected period (preferred data source). */
  timeseries?: TimeseriesPoint[];
  /** Bucket size in seconds, used to label the chart's granularity. */
  bucketSeconds?: number;
  /** Latest checks (fallback when the backend has no timeseries endpoint). */
  checks?: MonitorCheck[];
  /** Human label of what the data actually covers. */
  label: string;
}

/**
 * Response-time chart. With `timeseries` (GET .../timeseries) each point is a
 * time bucket within the selected period, so the chart matches the stats
 * selector. Without it (older backends), it renders the most recent checks
 * and the caller must label it honestly as "latest N checks".
 */
export function ResponseTimeChart({ timeseries, bucketSeconds, checks, label }: ResponseTimeChartProps) {
  const { theme } = useTheme();
  const gridColor = cssVar("--color-border");
  const labelColor = cssVar("--color-muted-foreground");
  const primaryColor = cssVar("--color-primary");
  const tooltipBg = cssVar("--color-surface-2");
  const tooltipBorder = cssVar("--color-border-strong");

  const data = timeseries
    ? timeseries.map((point) => ({
        time: new Date(point.bucket).getTime(),
        responseTime: point.averageResponseTime,
        failed: point.failed,
        checks: point.checks,
      }))
    : [...(checks ?? [])]
        .reverse()
        .map((check) => ({
          time: new Date(check.checkedAt).getTime(),
          responseTime: check.responseTime ?? null,
          failed: check.status === "FAILURE" || check.status === "TIMEOUT" ? 1 : 0,
          checks: 1,
        }));

  if (data.length === 0) {
    return (
      <p className="px-5 pb-5 text-sm text-muted-foreground">
        No check data yet — the chart appears once this monitor has checks.
      </p>
    );
  }

  const formatBucket = (value: number) => {
    // Wide ranges show the day too; dense buckets show the time only.
    if (bucketSeconds && bucketSeconds >= 7200) return format(value, "EEE HH:mm");
    if (bucketSeconds && bucketSeconds >= 900) return format(value, "HH:mm");
    return format(value, "HH:mm:ss");
  };

  return (
    <div>
      <div className="flex items-center justify-between border-b border-border px-5 py-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-faint-foreground">
          {label}
        </p>
        <p className="text-[10px] text-faint-foreground">
          {timeseries
            ? `${timeseries.length} point${timeseries.length === 1 ? "" : "s"} · ${
                bucketSeconds
                  ? bucketSeconds >= 3600
                    ? `${Math.round(bucketSeconds / 3600)}h buckets`
                    : bucketSeconds >= 60
                      ? `${Math.round(bucketSeconds / 60)}m buckets`
                      : `${bucketSeconds}s buckets`
                  : ""
              }`
            : "most recent checks"}
        </p>
      </div>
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
              tickFormatter={(value: number) =>
                timeseries ? formatBucket(value) : format(value, "HH:mm:ss")
              }
              tick={{ fill: labelColor, fontSize: 10 }}
              stroke={gridColor}
              tickLine={{ stroke: gridColor }}
              minTickGap={28}
            />
            <YAxis
              width={42}
              tick={{ fill: labelColor, fontSize: 10 }}
              stroke={gridColor}
              tickLine={{ stroke: gridColor }}
              tickFormatter={(value: number) => `${Math.round(value)}`}
            />
            <Tooltip
              key={theme}
              contentStyle={{
                background: tooltipBg,
                border: `1px solid ${tooltipBorder}`,
                borderRadius: 8,
                fontSize: 12,
              }}
              labelFormatter={(value) => format(Number(value), "d MMM, HH:mm:ss")}
              formatter={(value) => [
                value == null ? "—" : `${Math.round(Number(value))} ms`,
                "Response time",
              ]}
            />
            <Area
              type="monotone"
              dataKey="responseTime"
              stroke={primaryColor}
              strokeWidth={2}
              fill="url(#responseFill)"
              connectNulls
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
