import { screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import { AppLayout } from "@/components/layout/AppLayout";

/**
 * The header switcher (rendered by AppLayout on every /app page) carries the
 * Create organization action. These tests exercise: the organization list +
 * create action in the switcher, the shared create dialog (validation,
 * pending state, API errors), post-creation selection + navigation, and the
 * refreshed switcher options.
 */

const org = (id: string, name: string) => ({
  id,
  name,
  slug: id,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

function serveOrgs(orgs: ReturnType<typeof org>[], createdName = "Created Org") {
  // Mutable store: like the real backend, a GET after POST returns the new
  // organization too — so the invalidated query refetch reflects creation.
  let store = [...orgs];
  server.use(
    http.get(`${API_BASE}/organization`, () => HttpResponse.json(store)),
    http.post(`${API_BASE}/organization`, async ({ request }) => {
      const body = (await request.json()) as { name?: string };
      const created = org("org-created", body?.name ?? createdName);
      store = [...store, created];
      return HttpResponse.json(created, { status: 201 });
    }),
  );
}

function setup(orgs: ReturnType<typeof org>[]) {
  return renderAtRoute(
    [
      { path: "/app/:organizationId/dashboard", element: <AppLayout /> },
      { path: "/app/:organizationId/members", element: <div>members stub</div> },
    ],
    `/app/${orgs[0]?.id ?? "org-1"}/dashboard`,
  );
}

async function openSwitcher() {
  await userEvent.click(await screen.findByRole("combobox", { name: "Switch organization" }));
}

describe("OrganizationSwitcher — create organization", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  afterEach(() => {
    server.resetHandlers();
    cleanup();
  });

  it("a user with zero organizations can create one from the header", async () => {
    serveOrgs([]);
    setup([]);
    await openSwitcher();
    expect(await screen.findByText("No organizations yet")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Create organization"));
    await userEvent.type(await screen.findByLabelText(/organization name/i), "First Corp");
    await userEvent.click(screen.getByRole("button", { name: /^create organization$/i }));

    expect(await screen.findByText(/organization “First Corp” created/i)).toBeInTheDocument();
  });

  it("a user with exactly one organization can create another from the header", async () => {
    serveOrgs([org("org-1", "Acme Corp")]);
    setup([org("org-1", "Acme Corp")]);
    await openSwitcher();

    await userEvent.click(screen.getByText("Create organization"));
    await userEvent.type(await screen.findByLabelText(/organization name/i), "Second Corp");
    await userEvent.click(screen.getByRole("button", { name: /^create organization$/i }));

    expect(await screen.findByText(/organization “Second Corp” created/i)).toBeInTheDocument();
  });

  it("a user with multiple organizations can create another; switcher options refresh", async () => {
    serveOrgs([org("org-1", "Acme Corp"), org("org-2", "Globex")]);
    setup([org("org-1", "Acme Corp"), org("org-2", "Globex")]);
    await openSwitcher();
    // All current organizations are listed under the label.
    expect(screen.getByText("Your organizations")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Acme Corp" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Globex" })).toBeInTheDocument();

    await userEvent.click(screen.getByText("Create organization"));
    await userEvent.type(await screen.findByLabelText(/organization name/i), "Third Corp");
    await userEvent.click(screen.getByRole("button", { name: /^create organization$/i }));

    expect(await screen.findByText(/organization “Third Corp” created/i)).toBeInTheDocument();
    // Switcher options refresh (invalidated + optimistically updated list):
    // reopening shows the new organization too.
    await openSwitcher();
    expect(screen.getByRole("option", { name: "Third Corp" })).toBeInTheDocument();
  });

  it("validation rejects a too-short name", async () => {
    serveOrgs([org("org-1", "Acme Corp")]);
    setup([org("org-1", "Acme Corp")]);
    await openSwitcher();
    await userEvent.click(screen.getByText("Create organization"));

    await userEvent.type(await screen.findByLabelText(/organization name/i), "ab");
    await userEvent.click(screen.getByRole("button", { name: /^create organization$/i }));

    expect(await screen.findByText(/at least 3 characters/i)).toBeInTheDocument();
  });

  it("failed creation displays the backend error", async () => {
    server.use(
      http.get(`${API_BASE}/organization`, () => HttpResponse.json([org("org-1", "Acme Corp")])),
      http.post(`${API_BASE}/organization`, () =>
        HttpResponse.json(
          { message: "An organization with this name already exists.", statusCode: 409 },
          { status: 409 },
        ),
      ),
    );
    setup([org("org-1", "Acme Corp")]);
    await openSwitcher();
    await userEvent.click(screen.getByText("Create organization"));
    await userEvent.type(await screen.findByLabelText(/organization name/i), "Dup Corp");
    await userEvent.click(screen.getByRole("button", { name: /^create organization$/i }));

    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
  });

  it("repeated submission is prevented while creation is pending", async () => {
    server.use(
      http.get(`${API_BASE}/organization`, () => HttpResponse.json([org("org-1", "Acme Corp")])),
      // Never resolves: the mutation stays pending indefinitely.
      http.post(`${API_BASE}/organization`, () => new Promise(() => {}) as never),
    );
    setup([org("org-1", "Acme Corp")]);
    await openSwitcher();
    await userEvent.click(screen.getByText("Create organization"));
    await userEvent.type(await screen.findByLabelText(/organization name/i), "Pending Corp");
    const submit = screen.getByRole("button", { name: /^create organization$/i });
    await userEvent.click(submit);

    // The submit button disables while the mutation is pending (loading
    // prop) — a second submission cannot be triggered.
    await waitFor(() => {
      expect(submit).toBeDisabled();
    });
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
  });
});
