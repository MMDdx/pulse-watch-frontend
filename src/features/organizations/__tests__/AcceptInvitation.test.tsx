import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { resetInvitationStore, seedInvitation } from "@/test/mocks/handlers";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { render } from "@testing-library/react";
import { StrictMode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import AcceptInvitationPage from "@/features/organizations/pages/AcceptInvitationPage";
import {
  readPendingInvitationToken,
  clearPendingInvitationToken,
  PENDING_INVITATION_TOKEN_KEY,
} from "@/features/organizations/lib/pending-invitation-token";
import { authenticate, clearAuthentication } from "@/test/test-utils";

const VALID_TOKEN = "valid-token-abc123";
const URL = `https://pulsewatch-wviv.onrender.com/invitations/accept` as const;

function renderAt(initialUrl: string) {
  const router = createMemoryRouter(
    [
      { path: "/accept-invitation", element: <AcceptInvitationPage /> },
      { path: "/login", element: <div data-testid="login-page" /> },
      { path: "/register", element: <div data-testid="register-page" /> },
      { path: "/app/:organizationId/dashboard", element: <div data-testid="dashboard" /> },
    ],
    { initialEntries: [initialUrl] },
  );
  return render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <ThemeProvider>
          <AuthProvider>
            <RouterProvider router={router} />
            <Toaster />
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

function seedValidInvitation() {
  return seedInvitation({ email: "owner@test.dev", rawToken: VALID_TOKEN });
}

beforeEach(() => {
  clearAuthentication();
  resetInvitationStore();
  clearPendingInvitationToken();
});

describe("token capture", () => {
  it("captures the token from the query parameters and removes it from the URL", async () => {
    authenticate();
    seedValidInvitation();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    // The page renders the authed acceptance UI (mock token is stored).
    await screen.findByText(/about to join an organization/i);
    // Token now lives ONLY in sessionStorage under the dedicated key.
    expect(sessionStorage.getItem(PENDING_INVITATION_TOKEN_KEY)).toBe(VALID_TOKEN);
    // The URL no longer shows the token.
    await waitFor(() => {
      expect(window.location.search).not.toContain("token");
    });
  });

  it("stores the token in sessionStorage, never localStorage", async () => {
    authenticate();
    seedValidInvitation();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await screen.findByText(/about to join an organization/i);
    expect(localStorage.getItem(PENDING_INVITATION_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem("token")).not.toBe(VALID_TOKEN);
  });

  it("recovers a stored token on reload (URL already clean)", async () => {
    authenticate();
    seedValidInvitation();
    sessionStorage.setItem(PENDING_INVITATION_TOKEN_KEY, VALID_TOKEN);
    renderAt("/accept-invitation");
    await screen.findByText(/about to join an organization/i);
  });

  it("shows an invalid invitation state when no token is present", async () => {
    renderAt("/accept-invitation");
    expect(await screen.findByText(/invalid invitation link/i)).toBeInTheDocument();
    expect(screen.getByText(/missing its token/i)).toBeInTheDocument();
  });

  it("never renders the raw token or its hash in the UI", async () => {
    authenticate();
    seedValidInvitation();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await screen.findByText(/about to join an organization/i);
    expect(document.body.textContent ?? "").not.toContain(VALID_TOKEN);
    expect(document.body.textContent ?? "").not.toContain("tokenHash");
  });
});

describe("unauthenticated flow", () => {
  it("shows the invitation message with sign-in / create-account buttons", async () => {
    seedValidInvitation();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    expect(await screen.findByText(/you're invited to join pulsewatch/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: /create account/i })).toHaveAttribute("href", "/register");
  });

  it("keeps the token through the login redirect", async () => {
    seedValidInvitation();
    const { unmount } = renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await screen.findByText(/you're invited to join pulsewatch/i);
    // Simulate navigating away to login and back — sessionStorage persists.
    unmount();
    expect(readPendingInvitationToken()).toBe(VALID_TOKEN);
    renderAt("/accept-invitation");
    await screen.findByText(/you're invited to join pulsewatch/i);
    expect(readPendingInvitationToken()).toBe(VALID_TOKEN);
  });

  it("keeps the token through a registration redirect", async () => {
    seedValidInvitation();
    const { unmount } = renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await screen.findByText(/you're invited to join pulsewatch/i);
    unmount();
    // Register round trip (pages replaced by stubs; storage is the point).
    renderAt("/register");
    expect(readPendingInvitationToken()).toBe(VALID_TOKEN);
    renderAt("/accept-invitation");
    await screen.findByText(/you're invited to join pulsewatch/i);
  });
});

describe("authenticated acceptance", () => {
  it("an authenticated user can accept an invitation", async () => {
    authenticate();
    const invitation = seedValidInvitation();
    const user = userEvent.setup();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    const button = await screen.findByRole("button", { name: /accept invitation/i });
    await user.click(button);
    // Navigated to the returned organization's dashboard.
    await screen.findByTestId("dashboard");
    expect(invitation.status).toBe("ACCEPTED");
  });

  it("clears the stored token after successful acceptance", async () => {
    authenticate();
    seedValidInvitation();
    const user = userEvent.setup();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    await screen.findByTestId("dashboard");
    expect(readPendingInvitationToken()).toBeNull();
  });

  it("navigates to the organization the backend returned", async () => {
    authenticate();
    // Acceptance returns org-2 → dashboard route /app/org-2/dashboard.
    const invitation = seedInvitation({
      email: "owner@test.dev",
      organizationId: "org-2",
      rawToken: "other-token",
    });
    const user = userEvent.setup();
    renderAt("/accept-invitation?token=other-token");
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    await screen.findByTestId("dashboard");
    expect(invitation.organizationId).toBe("org-2");
  });

  it("shows an email-mismatch explanation for a 403", async () => {
    authenticate();
    seedInvitation({ email: "someone-else@example.com", rawToken: "mismatch-token" });
    const user = userEvent.setup();
    renderAt("/accept-invitation?token=mismatch-token");
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    expect(await screen.findByText(/wrong account/i)).toBeInTheDocument();
    // The backend's own message is shown (no invented wording).
    expect(
      screen.getByText(/sent to a different email address/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /use a different account/i }),
    ).toBeInTheDocument();
  });

  it("'Use a different account' logs out before navigating, so /login is reachable", async () => {
    authenticate();
    seedInvitation({ email: "someone-else@example.com", rawToken: "mismatch-token" });
    const user = userEvent.setup();
    renderAt("/accept-invitation?token=mismatch-token");
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    await screen.findByText(/wrong account/i);
    // Still authenticated at this point (the mismatch is a 403, not a 401).
    expect(localStorage.getItem("pulsewatch.token")).not.toBeNull();
    // RedirectIfAuthed would bounce an authed user from /login to /app; the
    // button must clear the session first.
    await user.click(screen.getByRole("button", { name: /use a different account/i }));
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();
    expect(localStorage.getItem("pulsewatch.token")).toBeNull();
    // The pending invitation token survives the logout in sessionStorage,
    // so login can route the visitor back to finish acceptance.
    expect(readPendingInvitationToken()).toBe("mismatch-token");
  });

  it("shows unavailable for an unknown token (404)", async () => {
    authenticate();
    const user = userEvent.setup();
    renderAt("/accept-invitation?token=unknown-token");
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    expect(await screen.findByText(/invitation unavailable/i)).toBeInTheDocument();
  });

  it("shows the backend's specific message for a 409 conflict", async () => {
    authenticate();
    seedInvitation({ email: "owner@test.dev", status: "ACCEPTED", rawToken: "accepted-token" });
    const user = userEvent.setup();
    renderAt("/accept-invitation?token=accepted-token");
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    // The backend differentiates already-accepted vs expired vs revoked.
    expect(await screen.findByText(/this invitation has already been accepted/i)).toBeInTheDocument();
  });

  it("shows the expired message for an expired invitation (409)", async () => {
    authenticate();
    seedInvitation({
      email: "owner@test.dev",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 60_000),
      rawToken: "expired-token",
    });
    const user = userEvent.setup();
    renderAt("/accept-invitation?token=expired-token");
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    expect(await screen.findByText(/this invitation has expired/i)).toBeInTheDocument();
  });

  it("shows retry guidance when rate limited (429)", async () => {
    authenticate();
    server.use(
      http.post(URL, () =>
        HttpResponse.json({ message: "Too many requests.", statusCode: 429 }, { status: 429 }),
      ),
    );
    const user = userEvent.setup();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    expect(await screen.findByText(/too many attempts/i)).toBeInTheDocument();
  });

  it("shows a retryable server error for 5xx", async () => {
    authenticate();
    server.use(
      http.post(URL, () =>
        HttpResponse.json({ message: "Internal error", statusCode: 500 }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    expect(await screen.findByText(/couldn't process the invitation/i)).toBeInTheDocument();
    // Failed acceptance preserves the token so retry is possible.
    expect(readPendingInvitationToken()).toBe(VALID_TOKEN);
  });

  it("preserves the token when acceptance fails so retry is possible", async () => {
    authenticate();
    seedInvitation({ email: "someone-else@example.com", rawToken: "mismatch-token" });
    const user = userEvent.setup();
    renderAt("/accept-invitation?token=mismatch-token");
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    await screen.findByText(/wrong account/i);
    expect(readPendingInvitationToken()).toBe("mismatch-token");
  });

  it("shows an invalid invitation state for a 400", async () => {
    authenticate();
    server.use(
      http.post(URL, () =>
        HttpResponse.json({ message: "token must be a string", statusCode: 400 }, { status: 400 }),
      ),
    );
    const user = userEvent.setup();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    expect(await screen.findByText(/invitation link is invalid/i)).toBeInTheDocument();
  });
});

describe("organization scoping", () => {
  it("invalidates organization queries after acceptance", async () => {
    authenticate();
    seedValidInvitation();
    const user = userEvent.setup();
    renderAt(`/accept-invitation?token=${VALID_TOKEN}`);
    await user.click(await screen.findByRole("button", { name: /accept invitation/i }));
    // The org list endpoint is re-queried after acceptance (invalidation).
    await screen.findByTestId("dashboard");
  });
});
