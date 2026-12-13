import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MembersPage from "@/features/members/pages/MembersPage";
import { API_BASE, organizationId, mockUserId } from "@/test/mocks/handlers";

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

  it("hides the remove button until the server resolves the role (stale-hint guard)", async () => {
    // A cached OWNER hint must not flash remove buttons before the server
    // confirms the role (issue 4: cached-role controls).
    authenticate("member-org");
    localStorage.setItem("pulsewatch.roles", JSON.stringify({ "member-org": "OWNER" }));
    renderAtRoute(
      [{ path: "/app/:organizationId/members", element: <MembersPage /> }],
      "/app/member-org/members",
    );
    // member-org resolves as MEMBER on the server → controls never appear.
    await screen.findByText("teammate@test.dev");
    expect(
      screen.queryByRole("button", { name: /remove member teammate@test.dev/i }),
    ).not.toBeInTheDocument();
    // Once resolved, the note reports the server's MEMBER role, not the hint.
    expect(
      await screen.findByText(/your role in this organization is member\b/i),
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

  it("ADMIN only sees remove buttons for regular MEMBERs — not for other ADMINs or the OWNER", async () => {
    // Mirrors the backend guard: "Admins can only remove regular members."
    clearAuthentication();
    authenticate("admin-org");
    localStorage.setItem("pulsewatch.roles", JSON.stringify({ "admin-org": "ADMIN" }));
    server.use(
      http.get(`${API_BASE}/organization/:id/members`, () =>
        HttpResponse.json({
          members: [
            {
              userId: mockUserId,
              email: "owner@test.dev",
              role: "OWNER",
              joinedAt: "2026-01-01T00:00:00Z",
            },
            {
              userId: "user-2",
              email: "admin-two@test.dev",
              role: "ADMIN",
              joinedAt: "2026-01-03T00:00:00Z",
            },
            {
              userId: "user-3",
              email: "teammate@test.dev",
              role: "MEMBER",
              joinedAt: "2026-01-02T00:00:00Z",
            },
          ],
        }),
      ),
    );
    renderAtRoute(
      [{ path: "/app/:organizationId/members", element: <MembersPage /> }],
      "/app/admin-org/members",
    );
    await screen.findByText("admin-two@test.dev");
    // ADMIN may remove the regular MEMBER…
    expect(
      screen.getByRole("button", { name: /remove member teammate@test.dev/i }),
    ).toBeInTheDocument();
    // …but not the OWNER or a fellow ADMIN, exactly as the backend enforces.
    expect(
      screen.queryByRole("button", { name: /remove member owner@test.dev/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /remove member admin-two@test.dev/i }),
    ).not.toBeInTheDocument();
  });
});
