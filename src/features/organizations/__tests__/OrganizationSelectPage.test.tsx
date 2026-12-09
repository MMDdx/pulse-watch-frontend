import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import OrganizationSelectPage from "@/features/organizations/pages/OrganizationSelectPage";

function setup() {
  // The dashboard route must exist: the single-organization auto-redirect
  // navigates to /app/:orgId/dashboard, and a missing route crashes the router.
  return renderAtRoute(
    [
      { path: "/app", element: <OrganizationSelectPage /> },
      { path: "/app/:organizationId/dashboard", element: <div>dashboard stub</div> },
    ],
    "/app",
  );
}

describe("OrganizationSelectPage", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("renders the user's organizations", async () => {
    // Two organizations: the page shows the selection grid instead of the
    // single-organization auto-redirect.
    server.use(
      http.get(`${API_BASE}/organization`, () =>
        HttpResponse.json([
          { id: "org-1", name: "Acme Corp", slug: "acme-corp", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
          { id: "org-2", name: "Globex", slug: "globex", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
        ]),
      ),
    );
    setup();
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByText("acme-corp")).toBeInTheDocument();
    expect(screen.getByText("Globex")).toBeInTheDocument();
  });

  it("shows an empty state when the user has no organizations", async () => {
    server.use(http.get(`${API_BASE}/organization`, () => HttpResponse.json([])));
    setup();
    expect(await screen.findByText(/no organizations yet/i)).toBeInTheDocument();
  });

  it("shows an error state when the API fails", async () => {
    server.use(
      http.get(`${API_BASE}/organization`, () =>
        HttpResponse.json({ message: "Something broke", statusCode: 500 }, { status: 500 }),
      ),
    );
    setup();
    expect(await screen.findByText(/something broke/i)).toBeInTheDocument();
  });
});
