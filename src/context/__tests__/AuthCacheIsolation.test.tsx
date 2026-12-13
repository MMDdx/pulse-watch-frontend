import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { server } from "@/test/mocks/server";
import { API_BASE, mockToken, organizationId } from "@/test/mocks/handlers";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { OrganizationProvider, useOrganization } from "@/context/OrganizationContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { api, getStoredToken, storeToken } from "@/lib/api-client";
import {
  storePendingInvitationToken,
  readPendingInvitationToken,
  clearPendingInvitationToken,
} from "@/features/organizations/lib/pending-invitation-token";
import { render } from "@testing-library/react";

/** Page fragment that reads the same query keys the real pages use. Only
 * mounts its queries once authenticated — as the app's routes do behind
 * RequireAuth. */
function CachedQueriesView() {
  const { isAuthenticated } = useAuth();
  const dashboard = useQuery({
    queryKey: ["dashboard", organizationId],
    queryFn: async () => {
      const response = await api.get(`/organizations/${organizationId}/dashboard`);
      return response.data as { monitorsUp: number };
    },
    enabled: isAuthenticated === true,
  });
  const monitors = useQuery({
    queryKey: ["monitors", organizationId],
    queryFn: async () => {
      const response = await api.get(`/organizations/${organizationId}/monitors`);
      return response.data as Array<{ id: string }>;
    },
    enabled: isAuthenticated === true,
  });
  const members = useQuery({
    queryKey: ["members", organizationId],
    queryFn: async () => {
      const response = await api.get(`/organization/${organizationId}/members`);
      return response.data as { members: Array<{ email: string }> };
    },
    enabled: isAuthenticated === true,
  });
  const incidents = useQuery({
    queryKey: ["incidents", organizationId],
    queryFn: async () => {
      const response = await api.get(`/incident/${organizationId}`);
      return response.data as Array<{ id: string }>;
    },
    enabled: isAuthenticated === true,
  });
  const loaded = [dashboard.data, monitors.data, members.data, incidents.data].every(Boolean);
  return <div data-testid="cached">{loaded ? "all loaded" : "loading"}</div>;
}

function LoginButton() {
  const { login } = useAuth();
  return (
    <button type="button" onClick={() => login(mockToken)}>
      Sign in
    </button>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  return (
    <button type="button" onClick={() => logout()}>
      Sign out
    </button>
  );
}

/** Reads the organization context for assertions. */
function OrgProbe() {
  const { organizationId: org, role, roleResolved } = useOrganization();
  return (
    <div
      data-testid="org-probe"
      data-org={org ?? "none"}
      data-role={role ?? "none"}
      data-resolved={String(roleResolved)}
    />
  );
}

/** Selects an organization in the context, like RequireOrganization does. */
function OrgSelectButton() {
  const { selectOrganization } = useOrganization();
  return (
    <button type="button" onClick={() => selectOrganization(organizationId)}>
      Select org
    </button>
  );
}

function freshClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

let testClient: QueryClient;

function Harness({ children }: { children?: React.ReactNode }) {
  return (
    <QueryClientProvider client={testClient}>
      <ThemeProvider>
        <AuthProvider>
          <OrganizationProvider>
            <MemoryRouter>{children ?? <CachedQueriesView />}</MemoryRouter>
          </OrganizationProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe("authentication cache isolation", () => {
  beforeEach(() => {
    storeToken(mockToken);
    storePendingInvitationToken("invite-token-123");
    testClient = freshClient();
  });
  afterEach(() => {
    testClient.clear();
    storeToken(null);
    clearPendingInvitationToken();
    vi.restoreAllMocks();
    server.resetHandlers();
  });

  it("manual logout clears cached dashboard, monitor, member and incident data", async () => {
    render(
      <Harness>
        <CachedQueriesView />
        <LogoutButton />
      </Harness>,
    );
    // All four queries have fetched and are cached.
    expect(await screen.findByText("all loaded")).toBeInTheDocument();
    expect(testClient.getQueryCache().getAll().length).toBeGreaterThanOrEqual(4);

    await act(async () => {
      screen.getByRole("button", { name: "Sign out" }).click();
    });

    // The cache is empty: no query retains its data.
    await waitFor(() => {
      expect(testClient.getQueryCache().getAll()).toHaveLength(0);
    });
    expect(getStoredToken()).toBeNull();
  });

  it("a 401 response clears cached data and ends the session", async () => {
    render(
      <Harness>
        <CachedQueriesView />
      </Harness>,
    );
    expect(await screen.findByText("all loaded")).toBeInTheDocument();

    // Make the monitors endpoint answer 401 — like an expired JWT mid-session.
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors`, () =>
        HttpResponse.json({ message: "Unauthorized", statusCode: 401 }, { status: 401 }),
      ),
    );

    await act(async () => {
      await testClient.refetchQueries({ queryKey: ["monitors", organizationId] });
    });

    // Session terminated and cache flushed.
    expect(getStoredToken()).toBeNull();
    await waitFor(() => {
      expect(testClient.getQueryCache().getAll()).toHaveLength(0);
    });
  });

  it("the organization context resets after logout", async () => {
    render(
      <Harness>
        <OrgProbe />
        <OrgSelectButton />
        <LogoutButton />
      </Harness>,
    );
    // Populate the context with a selected organization and resolved role.
    await act(async () => {
      screen.getByRole("button", { name: "Select org" }).click();
    });
    await waitFor(() => {
      expect(screen.getByTestId("org-probe")).toHaveAttribute("data-org", organizationId);
    });

    await act(async () => {
      screen.getByRole("button", { name: "Sign out" }).click();
    });
    // Organization, role and role-resolution are all reset.
    await waitFor(() => {
      const probe = screen.getByTestId("org-probe");
      expect(probe).toHaveAttribute("data-org", "none");
      expect(probe).toHaveAttribute("data-role", "none");
      expect(probe).toHaveAttribute("data-resolved", "false");
    });
  });

  it("the pending invitation token survives logout", async () => {
    render(
      <Harness>
        <LogoutButton />
      </Harness>,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Sign out" }).click();
    });
    // The invitation token is sessionStorage state, not query-cache state:
    // it must survive the logout cache flush (account-switch flow).
    expect(readPendingInvitationToken()).toBe("invite-token-123");
  });

  it("logging in after logout fetches fresh API data — no stale cache reuse", async () => {
    let monitorsFetches = 0;
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors`, () => {
        monitorsFetches += 1;
        return HttpResponse.json([{ id: "mon-1" }]);
      }),
    );

    const { unmount } = render(
      <Harness>
        <>
          <CachedQueriesView />
          <LogoutButton />
        </>
      </Harness>,
    );
    expect(await screen.findByText("all loaded")).toBeInTheDocument();
    const fetchesAfterFirstLogin = monitorsFetches;
    expect(fetchesAfterFirstLogin).toBeGreaterThan(0);

    // Logout → cache cleared → unmount → fresh session (new client, as the
    // app would present after navigating back through /login).
    await act(async () => {
      screen.getByRole("button", { name: "Sign out" }).click();
    });
    await waitFor(() => {
      expect(testClient.getQueryCache().getAll()).toHaveLength(0);
    });
    unmount();

    // Second user's session: new QueryClient, login through the auth context.
    testClient = freshClient();
    render(
      <Harness>
        <LoginButton />
        <CachedQueriesView />
      </Harness>,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Sign in" }).click();
    });
    expect(await screen.findByText("all loaded")).toBeInTheDocument();
    // The new session's data came from the network, not a stale cache.
    expect(monitorsFetches).toBeGreaterThan(fetchesAfterFirstLogin);
  });

  it("a storage-event logout in another tab clears this tab's session", async () => {
    render(
      <Harness>
        <OrgProbe />
        <OrgSelectButton />
      </Harness>,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Select org" }).click();
    });
    await waitFor(() => {
      expect(screen.getByTestId("org-probe")).toHaveAttribute("data-org", organizationId);
    });

    // Another tab logs out: it removes the token from localStorage and this
    // tab receives the storage event (the key is already gone — the other
    // tab's logout did the removing).
    await act(async () => {
      storeToken(null);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "pulsewatch.token",
          oldValue: mockToken,
          newValue: null,
        }),
      );
    });
    expect(getStoredToken()).toBeNull();
    await waitFor(() => {
      expect(screen.getByTestId("org-probe")).toHaveAttribute("data-org", "none");
    });
  });
});
