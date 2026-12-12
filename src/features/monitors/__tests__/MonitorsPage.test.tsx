import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MonitorsPage from "@/features/monitors/pages/MonitorsPage";
import { organizationId } from "@/test/mocks/handlers";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/monitors", element: <MonitorsPage /> }],
    `/app/${organizationId}/monitors`,
  );
}

describe("MonitorsPage (admin hint)", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
    localStorage.setItem("pulsewatch.roles", JSON.stringify({ [organizationId]: "OWNER" }));
  });

  it("renders monitor rows with status and actions", async () => {
    setup();
    expect(await screen.findByText("Primary API")).toBeInTheDocument();
    expect(screen.getByText("https://api.acme.dev/health")).toBeInTheDocument();
    expect(screen.getByText("● Active")).toBeInTheDocument();
    // Admin actions visible:
    expect(screen.getByRole("button", { name: /^pause/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
  });

  it("filters monitors by search text", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Primary API");
    await user.type(screen.getByLabelText(/search monitors/i), "nonexistent");
    expect(await screen.findByText(/no monitors match/i)).toBeInTheDocument();
  });

  it("hides management actions when the server resolves a MEMBER role", async () => {
    // member-org answers currentUserRole: MEMBER — the server is the authority,
    // and a stale OWNER hint in storage must not keep controls visible.
    localStorage.setItem("pulsewatch.roles", JSON.stringify({ "member-org": "OWNER" }));
    renderAtRoute(
      [{ path: "/app/:organizationId/monitors", element: <MonitorsPage /> }],
      "/app/member-org/monitors",
    );
    await screen.findByText("Primary API");
    expect(screen.queryByRole("button", { name: /^pause/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.getByText(/read-only for your role/i)).toBeInTheDocument();
  });
});
