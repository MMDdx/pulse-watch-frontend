import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import {
  ResponseTimeChart,
  buildChartBuckets,
  bucketTooltipLines,
} from "@/features/monitors/components/ResponseTimeChart";
import { renderWithProviders } from "@/test/test-utils";
import {
  readPendingInvitationToken,
  storePendingInvitationToken,
  clearPendingInvitationToken,
} from "@/features/organizations/lib/pending-invitation-token";
import type { MonitorTimeSeriesResponse } from "@/types/api";

const baseTimeseries: MonitorTimeSeriesResponse = {
  period: "24h",
  bucketSeconds: 3600,
  points: [
    { bucket: "2026-12-11T10:00:00Z", averageResponseTime: 120, failed: 0, checks: 3 },
    { bucket: "2026-12-11T11:00:00Z", averageResponseTime: null, failed: 3, checks: 3 },
    { bucket: "2026-12-11T12:00:00Z", averageResponseTime: 130, failed: 1, checks: 4 },
  ],
};

/** jsdom lacks ResizeObserver, which ResponsiveContainer needs to size itself. */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

// ResponsiveContainer measures 0×0 in jsdom and renders nothing; recharts
// charts also accept explicit width/height props. Inject them so the paths
// and bars can be inspected.
vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  const { cloneElement, isValidElement } = await import("react");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
      // Render the inner chart with a fixed box: recharts' charts size
      // themselves from these props when no container measures them.
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children as React.ReactElement<{ width?: number; height?: number }>, {
            width: 800,
            height: 200,
          })
        : children,
  };
});

describe("ResponseTimeChart", () => {
  it("shows the no-data message when there are no points", () => {
    renderWithProviders(
      <ResponseTimeChart
        timeseries={{ period: "24h", bucketSeconds: 3600, points: [] }}
        period="24h"
      />,
    );
    expect(screen.getByText(/no check data for the last 24 hours/i)).toBeInTheDocument();
  });

  it("does not bridge all-failed buckets — the Area has connectNulls disabled", () => {
    const { container } = renderWithProviders(
      <ResponseTimeChart timeseries={baseTimeseries} period="24h" />,
    );
    const curves = container.querySelectorAll(".recharts-area-curve");
    expect(curves.length).toBeGreaterThan(0);
    // The decisive assertion: connectNulls is off, so the null bucket breaks
    // the stroke into two sub-paths (two M commands) instead of one line.
    const joined = Array.from(curves)
      .map((p) => p.getAttribute("d") ?? "")
      .join(" ");
    const moveCount = (joined.match(/M/g) ?? []).length;
    expect(moveCount).toBeGreaterThanOrEqual(2);
  });

  it("renders a stacked check-volume bar chart below the response-time chart", () => {
    const { container } = renderWithProviders(
      <ResponseTimeChart timeseries={baseTimeseries} period="24h" />,
    );
    // Successful and failed bars from the same bucket data, stacked.
    const bars = container.querySelectorAll(".recharts-bar-rectangle");
    expect(bars.length).toBeGreaterThan(0);
    // The volume section is present with its own header.
    expect(screen.getByText(/check volume per bucket/i)).toBeInTheDocument();
  });

  it("computes successful counts per bucket from the server data", () => {
    const buckets = buildChartBuckets(baseTimeseries);
    expect(buckets).toEqual([
      { time: expect.any(Number), responseTime: 120, failed: 0, checks: 3, successful: 3 },
      { time: expect.any(Number), responseTime: null, failed: 3, checks: 3, successful: 0 },
      { time: expect.any(Number), responseTime: 130, failed: 1, checks: 4, successful: 3 },
    ]);
  });

  it("tooltip lines always include totals, successful, failed, and average", () => {
    // Successful-only bucket: average present, zero failures.
    expect(bucketTooltipLines(120, 0, 3)).toEqual([
      "Avg response time: 120ms",
      "Total checks: 3",
      "Successful: 3",
      "Failed: 0",
    ]);
    // Mixed bucket.
    expect(bucketTooltipLines(130, 1, 4)).toEqual([
      "Avg response time: 130ms",
      "Total checks: 4",
      "Successful: 3",
      "Failed: 1",
    ]);
    // All-failed bucket: no average, explicit full-failure note.
    expect(bucketTooltipLines(null, 3, 3)).toEqual([
      "Avg response time: no successful checks",
      "Total checks: 3",
      "Successful: 0",
      "Failed: 3",
      "All checks in this bucket failed",
    ]);
  });

  it("omits counts when the backend did not supply them (fallback mode)", () => {
    // Older deployments / fallback checks carry no failed/checks fields.
    expect(bucketTooltipLines(120)).toEqual(["Avg response time: 120ms"]);
    expect(bucketTooltipLines(null)).toEqual(["Avg response time: no successful checks"]);
  });
});

describe("pending-invitation-token", () => {
  beforeEach(() => {
    clearPendingInvitationToken();
  });

  it("round-trips store → read → clear through sessionStorage", () => {
    expect(readPendingInvitationToken()).toBeNull();
    storePendingInvitationToken("token-1");
    expect(readPendingInvitationToken()).toBe("token-1");
    expect(sessionStorage.getItem("pulsewatch.pendingInvitationToken")).toBe("token-1");
    clearPendingInvitationToken();
    expect(readPendingInvitationToken()).toBeNull();
    expect(sessionStorage.getItem("pulsewatch.pendingInvitationToken")).toBeNull();
  });

  it("falls back to memory when sessionStorage is unavailable", () => {
    // Simulate a storage-blocked environment (private mode / disabled storage).
    const setItemSpy = vi.spyOn(sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    const getItemSpy = vi.spyOn(sessionStorage, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    const removeItemSpy = vi.spyOn(sessionStorage, "removeItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    // Store: falls back to the in-memory copy…
    storePendingInvitationToken("memory-token");
    // …read: returns the in-memory copy even though storage throws.
    expect(readPendingInvitationToken()).toBe("memory-token");
    // Clear: clears both; storage failure tolerated.
    clearPendingInvitationToken();
    expect(readPendingInvitationToken()).toBeNull();

    setItemSpy.mockRestore();
    getItemSpy.mockRestore();
    removeItemSpy.mockRestore();
  });
});
