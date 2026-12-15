import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MonitorDetailPage from "@/features/monitors/pages/MonitorDetailPage";
import { monitorId, organizationId } from "@/test/mocks/handlers";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/monitors/:monitorId", element: <MonitorDetailPage /> }],
    `/app/${organizationId}/monitors/${monitorId}`,
  );
}

describe("MonitorDetailPage", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("renders monitor overview from real API data", async () => {
    setup();
    expect(await screen.findByText("Primary API")).toBeInTheDocument();
    expect(screen.getByText("https://api.acme.dev/health")).toBeInTheDocument();
    expect(screen.getByText("● Active")).toBeInTheDocument();
    expect(screen.getByText("UP")).toBeInTheDocument(); // latest check health
  });

  it("renders statistics from the stats endpoint", async () => {
    setup();
    await screen.findByText("Primary API");
    expect(await screen.findAllByText("95.00%")).not.toHaveLength(0); // uptime 24h
    expect(screen.getByText("131ms")).toBeInTheDocument(); // avg response
  });

  it("renders check history rows", async () => {
    setup();
    await screen.findByText("Primary API");
    // jsdom applies no Tailwind media queries, so both the desktop table and
    // the mobile card list render; scope to the table for the row check.
    const table = screen.getByRole("table");
    expect(within(table).getByText("SUCCESS")).toBeInTheDocument();
    expect(within(table).getByText("200")).toBeInTheDocument();
  });

  it("pause action calls the pause endpoint and shows success toast", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Primary API");
    await user.click(await screen.findByRole("button", { name: /^pause/i }));
    expect(await screen.findByText(/monitor paused/i)).toBeInTheDocument();
  });

  it("run check queues a manual check and toasts the queued message", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Primary API");
    await user.click(await screen.findByRole("button", { name: /run check/i }));
    expect(await screen.findByText(/manual check queued successfully/i)).toBeInTheDocument();
  });

  it("run check is rejected for a paused monitor (backend 409)", async () => {
    server.use(
      http.post(
        `${API_BASE}/organizations/:organizationId/monitors/:monitorId/check`,
        () =>
          HttpResponse.json(
            {
              message: "Cannot run a manual check for a paused monitor. Resume it first.",
              statusCode: 409,
            },
            { status: 409 },
          ),
      ),
    );
    const user = userEvent.setup();
    setup();
    await screen.findByText("Primary API");
    await user.click(await screen.findByRole("button", { name: /run check/i }));
    expect(
      await screen.findByText(/cannot run a manual check for a paused monitor/i),
    ).toBeInTheDocument();
  });
});
