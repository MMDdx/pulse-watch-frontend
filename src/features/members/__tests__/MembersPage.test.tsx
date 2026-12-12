import { screen } from "@testing-library/react";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MembersPage from "@/features/members/pages/MembersPage";
import { organizationId } from "@/test/mocks/handlers";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/members", element: <MembersPage /> }],
    `/app/${organizationId}/members`,
  );
}

describe("MembersPage", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
    localStorage.setItem("pulsewatch.roles", JSON.stringify({ [organizationId]: "OWNER" }));
  });

  it("renders the real member list with emails from the endpoint", async () => {
    setup();
    expect(await screen.findByText("owner@test.dev")).toBeInTheDocument();
    expect(screen.getByText("teammate@test.dev")).toBeInTheDocument();
    // Current session user gets the "You" annotation
    expect(screen.getByText(/you · current session/i)).toBeInTheDocument();
  });

  it("renders role badges for each member", async () => {
    setup();
    await screen.findByText("owner@test.dev");
    expect(screen.getByText("OWNER")).toBeInTheDocument();
    expect(screen.getByText("MEMBER")).toBeInTheDocument();
  });

  it("shows remove actions for admins but not for the current member", async () => {
    setup();
    await screen.findByText("teammate@test.dev");
    // The current user (owner@test.dev) has no remove button for themselves.
    expect(
      screen.queryByRole("button", { name: /remove member owner@test.dev/i }),
    ).not.toBeInTheDocument();
    // Other members do.
    expect(
      screen.getByRole("button", { name: /remove member teammate@test.dev/i }),
    ).toBeInTheDocument();
  });

  it("keeps the member list but hides management UI for MEMBERs", async () => {
    clearAuthentication();
    authenticate("member-org");
    localStorage.setItem("pulsewatch.roles", JSON.stringify({ "member-org": "MEMBER" }));
    renderAtRoute(
      [{ path: "/app/:organizationId/members", element: <MembersPage /> }],
      "/app/member-org/members",
    );
    // MEMBER view: list renders, but remove actions and the invitations
    // section (form + list) are hidden and the role note explains read-only.
    expect(await screen.findByText("teammate@test.dev")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /remove member teammate@test.dev/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send invitation/i })).not.toBeInTheDocument();
    expect(screen.getByText(/your role in this organization is member/i)).toBeInTheDocument();
  });
});
