import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MembersPage from "@/features/members/pages/MembersPage";
import { organizationId, setMockOrganizationRole } from "@/test/mocks/handlers";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/members", element: <MembersPage /> }],
    `/app/${organizationId}/members`,
  );
}

describe("probe", () => {
  it("override works in this file", async () => {
    clearAuthentication();
    authenticate();
    server.use(
      http.get(`${API_BASE}/organization/:id/members`, () =>
        HttpResponse.json({ message: "nope", statusCode: 404 }, { status: 404 }),
      ),
    );
    const { api } = await import("@/lib/api-client");
    const err = await api.get("/organization/org-1/members").catch((e: unknown) => e);
    expect((err as { response?: { status?: number } })?.response?.status).toBe(404);
  });
});

describe("MembersPage", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
    setMockOrganizationRole(organizationId, "OWNER");
  });

  it("renders the real member list with emails from the new endpoint", async () => {
    setup();
    expect(await screen.findByText("owner@test.dev")).toBeInTheDocument();
    expect(screen.getByText("teammate@test.dev")).toBeInTheDocument();
    // Current session user gets the "You" annotation
    expect(screen.getByText(/you · current session/i)).toBeInTheDocument();
  });

  it("shows a backend-compatibility error when the members endpoint is missing (404)", async () => {
    server.use(
      http.get(`${API_BASE}/organization/:id/members`, () =>
        HttpResponse.json({ message: "Cannot GET ...", statusCode: 404 }, { status: 404 }),
      ),
    );
    setup();
    expect(await screen.findByText(/backend update required/i)).toBeInTheDocument();
    expect(screen.getByText(/redeploy the latest backend/i)).toBeInTheDocument();
    expect(screen.queryByText("Add member")).not.toBeInTheDocument();
  });

  it("shows the add-member form for admins and hides it for members", async () => {
    const first = setup();
    expect(await screen.findByText("owner@test.dev")).toBeInTheDocument();
    expect(screen.getAllByText("Add member").length).toBeGreaterThan(0);
    first.unmount();

    clearAuthentication();
    authenticate();
    setMockOrganizationRole("member-org", "MEMBER");
    renderAtRoute(
      [{ path: "/app/:organizationId/members", element: <MembersPage /> }],
      "/app/member-org/members",
    );
    // MEMBER view: list still renders, but the add form is hidden and the
    // role note explains read-only access.
    expect(await screen.findByText("teammate@test.dev")).toBeInTheDocument();
    expect(screen.queryByText("Add member")).not.toBeInTheDocument();
    expect(screen.getByText(/your role in this organization is member/i)).toBeInTheDocument();
  });
});
