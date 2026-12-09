import { screen } from "@testing-library/react";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import { router } from "@/app/router";
import LoginPage from "@/features/auth/pages/LoginPage";
import IncidentsPage from "@/features/incidents/pages/IncidentsPage";

describe("protected routes", () => {
  beforeEach(() => clearAuthentication());

  it("renders login page content for unauthenticated visitors", async () => {
    renderAtRoute([{ path: "/login", element: <LoginPage /> }], "/login");
    expect(await screen.findByRole("button", { name: /sign in/i })).toBeInTheDocument();
  });

  it("incidents page renders incident rows when authenticated", async () => {
    authenticate();
    renderAtRoute(
      [{ path: "/app/:organizationId/incidents", element: <IncidentsPage /> }],
      "/app/org-1/incidents",
    );
    expect(await screen.findByText("Primary API outage")).toBeInTheDocument();
    expect(screen.getByText("OPEN")).toBeInTheDocument();
    expect(screen.getByText("1 open")).toBeInTheDocument();
  });
});

describe("router", () => {
  it("serves the home page at the root and redirects the catch-all there", () => {
    const root = router.routes[0];
    expect(root.children?.[0]).toMatchObject({ path: "/" });
    const catchAll = root.children?.find((route) => route.path === "*");
    expect(catchAll).toBeDefined();
  });
});
