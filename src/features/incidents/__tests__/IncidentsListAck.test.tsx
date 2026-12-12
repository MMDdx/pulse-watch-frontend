import { screen } from "@testing-library/react";
import { organizationId, resetIncidentState, setIncidentStatus } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import IncidentsPage from "@/features/incidents/pages/IncidentsPage";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/incidents", element: <IncidentsPage /> }],
    `/app/${organizationId}/incidents`,
  );
}

describe("IncidentsPage — acknowledgment info in the list", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
    resetIncidentState();
  });

  it("shows the acknowledging user's email for acknowledged incidents", async () => {
    setIncidentStatus("ACKNOWLEDGED");
    setup();
    expect(await screen.findByText("ACKNOWLEDGED")).toBeInTheDocument();
    expect(screen.getByText(/ack · owner@test.dev/i)).toBeInTheDocument();
    expect(screen.getByText(/acknowledged \d+/i)).toBeInTheDocument();
  });

  it("shows no acknowledgment info for plain OPEN incidents", async () => {
    setup();
    expect(await screen.findByText("OPEN")).toBeInTheDocument();
    expect(screen.queryByText(/ack ·/i)).not.toBeInTheDocument();
  });
});
