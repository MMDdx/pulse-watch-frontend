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
import type { MonitorCheck } from "@/types/api";

/** Read a palette color from the CSS variables so the chart follows the theme. */
function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
}

/**
 * Response-time history from real check records (most recent first as
 * returned by the API — reversed here for chronological display).
 */
export function ResponseTimeChart({ checks }: { checks: MonitorCheck[] }) {
  const { theme } = useTheme();
  const gridColor = cssVar("--color-border");
  const labelColor = cssVar("--color-muted-foreground");
  const primaryColor = cssVar("--color-primary");
  const tooltipBg = cssVar("--color-surface-2");
  const tooltipBorder = cssVar("--color-border-strong");

  const data = [...checks]
    .reverse()
    .map((check) => ({
      time: new Date(check.checkedAt).getTime(),
      responseTime: check.responseTime ?? null,
    }));

  if (data.length === 0) {
    return (
      <p className="px-5 pb-5 text-sm text-muted-foreground">
        No check data yet — the chart appears once this monitor has checks.
      </p>
    );
  }

  return (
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
            tickFormatter={(value: number) => format(new Date(value), "HH:mm")}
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
            formatter={(value) =>
              [value == null ? "—" : `${Math.round(Number(value))}ms`, "Response time"] as [string, string]
            }
          />
          <Area
            type="monotone"
            dataKey="responseTime"
            stroke={primaryColor}
            strokeWidth={1.8}
            fill="url(#responseFill)"
            connectNulls
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
