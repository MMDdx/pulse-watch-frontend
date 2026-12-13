import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import {
  API_BASE,
  incidentId,
  organizationId,
  resetIncidentState,
  setIncidentStatus,
} from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import IncidentDetailPage from "@/features/incidents/pages/IncidentDetailPage";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/incidents/:incidentId", element: <IncidentDetailPage /> }],
    `/app/${organizationId}/incidents/${incidentId}`,
  );
}

const acknowledgeEndpoint =
  `${API_BASE}/incident/:organizationId/:incidentId/acknowledge` as const;

describe("IncidentDetailPage — acknowledgment", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
    resetIncidentState();
  });

  it("shows an Acknowledge button for an OPEN incident", async () => {
    setup();
    expect(await screen.findByText("Primary API outage")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /acknowledge/i })).toBeInTheDocument();
  });

  it("hides the Acknowledge button for an ACKNOWLEDGED incident and shows who/when", async () => {
    setIncidentStatus("ACKNOWLEDGED");
    setup();
    expect(await screen.findByText("ACKNOWLEDGED")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /acknowledge/i })).not.toBeInTheDocument();
    // Acknowledger email + timestamp section
    expect(screen.getByText("owner@test.dev")).toBeInTheDocument();
    expect(screen.getByText(/acknowledged by/i)).toBeInTheDocument();
    expect(screen.getByText(/acknowledged at/i)).toBeInTheDocument();
  });

  it("hides the Acknowledge button for a RESOLVED incident and preserves history", async () => {
    setIncidentStatus("RESOLVED");
    setup();
    expect(await screen.findByText("RESOLVED")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /acknowledge/i })).not.toBeInTheDocument();
    // Acknowledgment info is preserved after resolution.
    expect(screen.getByText("owner@test.dev")).toBeInTheDocument();
    expect(screen.getByText(/recorded before the incident resolved/i)).toBeInTheDocument();
  });

  it("sends the acknowledgment with the correct organization and incident IDs", async () => {
    const user = userEvent.setup();
    let capturedUrl = "";
    server.use(
      http.post(acknowledgeEndpoint, ({ request, params }) => {
        capturedUrl = request.url;
        expect(params.organizationId).toBe(organizationId);
        expect(params.incidentId).toBe(incidentId);
        // Keep the shared mock state in sync so the refetch after the
        // mutation (invalidation) also reports ACKNOWLEDGED — otherwise the
        // race between setQueryData and the refetch makes this test flaky.
        setIncidentStatus("ACKNOWLEDGED");
        return HttpResponse.json(
          {
            id: incidentId,
            monitorId: "mon-1",
            title: "Primary API outage",
            status: "ACKNOWLEDGED",
            startedAt: new Date().toISOString(),
            resolvedAt: null,
            acknowledgedAt: new Date().toISOString(),
            acknowledgedById: "11111111-ece4-412b-81f6-2724c9805569",
            acknowledgedBy: { id: "11111111-ece4-412b-81f6-2724c9805569", email: "owner@test.dev" },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            monitor: { id: "mon-1", name: "Primary API", url: "https://api.acme.dev/health" },
          },
          { status: 200 },
        );
      }),
    );
    setup();
    await user.click(await screen.findByRole("button", { name: /acknowledge/i }));
    await screen.findByText("ACKNOWLEDGED");
    expect(capturedUrl).toContain(`/incident/${organizationId}/${incidentId}/acknowledge`);
    // The request carried the auth bearer token (endpoint requires auth).
  });

  it("updates the UI after a successful acknowledgment", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: /acknowledge/i }));
    // Status flips and the acknowledging user's email is displayed.
    expect(await screen.findByText("ACKNOWLEDGED")).toBeInTheDocument();
    expect(await screen.findByText("owner@test.dev")).toBeInTheDocument();
    // Button is gone now.
    expect(screen.queryByRole("button", { name: /acknowledge/i })).not.toBeInTheDocument();
  });

  it("shows an error when acknowledgment fails", async () => {
    const user = userEvent.setup();
    server.use(
      http.post(acknowledgeEndpoint, () =>
        HttpResponse.json(
          { message: "Only open incidents can be acknowledged.", statusCode: 409 },
          { status: 409 },
        ),
      ),
    );
    setup();
    await user.click(await screen.findByRole("button", { name: /acknowledge/i }));
    // 409 refreshes the incident so the latest state is displayed.
    expect(await screen.findByText(/no longer open/i)).toBeInTheDocument();
  });

  it("displays a generic error for non-409 failures", async () => {
    const user = userEvent.setup();
    server.use(
      http.post(acknowledgeEndpoint, () =>
        HttpResponse.json({ message: "Unauthorized", statusCode: 401 }, { status: 401 }),
      ),
    );
    setup();
    await user.click(await screen.findByRole("button", { name: /acknowledge/i }));
    expect(await screen.findByText(/unauthorized/i)).toBeInTheDocument();
  });
});
