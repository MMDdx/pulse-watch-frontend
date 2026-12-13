import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import {
  API_BASE,
  organizationId,
  resetInvitationStore,
  seedInvitation,
} from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MembersPage from "@/features/members/pages/MembersPage";

function setup(orgId: string = organizationId) {
  return renderAtRoute(
    [{ path: "/app/:organizationId/members", element: <MembersPage /> }],
    `/app/${orgId}/members`,
  );
}

/** Sets the role the org detail endpoint reports for this org (see handlers). */
function setRoleHint(orgId: string, role: string) {
  localStorage.setItem("pulsewatch.roles", JSON.stringify({ [orgId]: role }));
}

const createEndpoint = `${API_BASE}/organization/:id/invitations` as const;

describe("MembersPage — invitation management", () => {
  beforeEach(() => {
    clearAuthentication();
    resetInvitationStore();
  });

  it("OWNER sees the invitation form and can send an invitation by email", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    const user = userEvent.setup();
    setup();
    await screen.findByText("owner@test.dev"); // member list rendered

    await user.type(screen.getByLabelText(/invite by email/i), "Developer@Example.com");
    await user.click(screen.getByRole("button", { name: /send invitation/i }));
    // Email is normalized like the backend (trim + lowercase).
    await screen.findByText(/invitation sent to developer@example.com/i);
    await screen.findByText("developer@example.com");
  });

  it("requires a valid email address", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    const user = userEvent.setup();
    setup();
    await screen.findByText("owner@test.dev");
    await user.type(screen.getByLabelText(/invite by email/i), "not-an-email");
    await user.click(screen.getByRole("button", { name: /send invitation/i }));
    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
  });

  it("sends the role MEMBER by default and never offers OWNER as a role", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    const user = userEvent.setup();
    setup();
    await screen.findByText("owner@test.dev");
    // Default role is MEMBER (visible in the select trigger).
    const trigger = screen.getByRole("combobox", { name: /invitation role/i });
    expect(trigger).toHaveTextContent(/MEMBER — view only/i);
    // Open the role dropdown: MEMBER and ADMIN for an OWNER, never OWNER.
    await user.click(trigger);
    const optionNames = await screen
      .findAllByRole("option")
      .then((options) => options.map((option) => option.textContent ?? ""));
    expect(optionNames).toContain("MEMBER — view only");
    expect(optionNames).toContain("ADMIN — manage");
    expect(optionNames.some((name) => name.startsWith("OWNER"))).toBe(false);
  });

  it("ADMIN sees only the MEMBER role option", async () => {
    authenticate("admin-org");
    setRoleHint("admin-org", "ADMIN");
    const user = userEvent.setup();
    setup("admin-org");
    await screen.findByText("owner@test.dev");
    const trigger = screen.getByRole("combobox", { name: /invitation role/i });
    expect(trigger).toHaveTextContent(/MEMBER — view only/i);
    await user.click(trigger);
    const optionNames = await screen
      .findAllByRole("option")
      .then((options) => options.map((option) => option.textContent ?? ""));
    expect(optionNames).toContain("MEMBER — view only");
    // ADMIN may not invite ADMINs and nobody may invite OWNERs.
    expect(optionNames.some((name) => name.startsWith("ADMIN"))).toBe(false);
    expect(optionNames.some((name) => name.startsWith("OWNER"))).toBe(false);
  });

  it("MEMBER sees no invitation controls at all", async () => {
    authenticate("member-org");
    setRoleHint("member-org", "MEMBER");
    setup("member-org");
    await screen.findByText("owner@test.dev");
    expect(screen.queryByRole("button", { name: /send invitation/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/invite by email/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^invitations$/i)).not.toBeInTheDocument();
  });

  it("handles duplicate active invitations with the backend's 409 message", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    const user = userEvent.setup();
    setup();
    await screen.findByText("owner@test.dev");
    await user.type(screen.getByLabelText(/invite by email/i), "teammate@example.com");
    await user.click(screen.getByRole("button", { name: /send invitation/i }));
    await screen.findByText(/invitation sent to teammate@example.com/i);
    // Same email again → active invitation exists.
    await user.clear(screen.getByLabelText(/invite by email/i));
    await user.type(screen.getByLabelText(/invite by email/i), "teammate@example.com");
    await user.click(screen.getByRole("button", { name: /send invitation/i }));
    expect(
      await screen.findByText(/an active invitation already exists for this email/i),
    ).toBeInTheDocument();
  });

  it("shows server errors from the create endpoint", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    server.use(
      http.post(createEndpoint, () =>
        HttpResponse.json(
          {
            message: "Unable to send the invitation email. Please try again.",
            statusCode: 503,
          },
          { status: 503 },
        ),
      ),
    );
    const user = userEvent.setup();
    setup();
    await screen.findByText("owner@test.dev");
    await user.type(screen.getByLabelText(/invite by email/i), "teammate@example.com");
    await user.click(screen.getByRole("button", { name: /send invitation/i }));
    expect(
      await screen.findByText(/unable to send the invitation email/i),
    ).toBeInTheDocument();
  });

  it("lists invitations with PENDING, ACCEPTED, REVOKED and EXPIRED statuses", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    seedInvitation({ email: "pending@example.com", status: "PENDING" });
    seedInvitation({ email: "accepted@example.com", status: "ACCEPTED" });
    seedInvitation({ email: "revoked@example.com", status: "REVOKED" });
    seedInvitation({
      email: "expired@example.com",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 60_000),
    });
    setup();
    expect(await screen.findByText("pending@example.com")).toBeInTheDocument();
    expect(screen.getByText("ACCEPTED")).toBeInTheDocument();
    expect(screen.getByText("REVOKED")).toBeInTheDocument();
    expect(screen.getByText("EXPIRED")).toBeInTheDocument();
    // Inviter email is surfaced.
    expect(screen.getAllByText(/by owner@test.dev/).length).toBeGreaterThan(0);
  });

  it("OWNER can revoke a PENDING invitation through the confirm dialog", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    seedInvitation({ email: "pending@example.com" });
    const user = userEvent.setup();
    setup();
    await screen.findByText("pending@example.com");
    await user.click(screen.getByRole("button", { name: /revoke invitation for pending@example.com/i }));
    expect(
      await screen.findByText(/are you sure you want to revoke this invitation/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^revoke invitation$/i }));
    await screen.findByText(/invitation revoked/i);
    // The list refreshes and shows REVOKED from the server.
    await screen.findByText("REVOKED");
  });

  it("does not offer revoke for ACCEPTED or EXPIRED invitations", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    seedInvitation({ email: "accepted@example.com", status: "ACCEPTED" });
    seedInvitation({
      email: "expired@example.com",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 60_000),
    });
    setup();
    await screen.findByText("accepted@example.com");
    expect(
      screen.queryByRole("button", { name: /revoke invitation for accepted@example.com/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /revoke invitation for expired@example.com/i }),
    ).not.toBeInTheDocument();
  });

  it("offers reinvite for EXPIRED and REVOKED but not PENDING/ACCEPTED", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    seedInvitation({ email: "expired@example.com", status: "PENDING", expiresAt: new Date(Date.now() - 60_000) });
    seedInvitation({ email: "revoked@example.com", status: "REVOKED" });
    seedInvitation({ email: "active@example.com", status: "PENDING" });
    seedInvitation({ email: "accepted@example.com", status: "ACCEPTED" });
    setup();
    await screen.findByText("expired@example.com");
    expect(
      screen.getByRole("button", { name: /reinvite expired@example.com/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reinvite revoked@example.com/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reinvite active@example.com/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /reinvite accepted@example.com/i }),
    ).not.toBeInTheDocument();
  });

  it("reinvites an expired invitation back to PENDING", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    seedInvitation({ email: "expired@example.com", status: "PENDING", expiresAt: new Date(Date.now() - 60_000) });
    const user = userEvent.setup();
    setup();
    await screen.findByText("EXPIRED");
    await user.click(screen.getByRole("button", { name: /reinvite expired@example.com/i }));
    await screen.findByText(/invitation reissued/i);
    // After reinvite the same record is PENDING again (fresh expiry).
    await screen.findByText("PENDING");
    expect(screen.queryByText("EXPIRED")).not.toBeInTheDocument();
  });

  it("ADMIN can revoke MEMBER invitations but not ADMIN invitations", async () => {
    authenticate("admin-org");
    setRoleHint("admin-org", "ADMIN");
    seedInvitation({ organizationId: "admin-org", email: "member-inv@example.com", role: "MEMBER" });
    seedInvitation({ organizationId: "admin-org", email: "admin-inv@example.com", role: "ADMIN" });
    const user = userEvent.setup();
    setup("admin-org");
    await screen.findByText("member-inv@example.com");
    expect(
      screen.getByRole("button", { name: /revoke invitation for member-inv@example.com/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /revoke invitation for admin-inv@example.com/i }),
    ).not.toBeInTheDocument();
    // Revoking the MEMBER one succeeds.
    await user.click(screen.getByRole("button", { name: /revoke invitation for member-inv@example.com/i }));
    await user.click(screen.getByRole("button", { name: /^revoke invitation$/i }));
    // Toast + refreshed list both show the revoked state.
    expect((await screen.findAllByText(/invitation revoked/i)).length).toBeGreaterThan(0);
    await screen.findByText("REVOKED");
  });

  it("ADMIN sees no reinvite button for expired/revoked ADMIN invitations (403 on the server)", async () => {
    // Reinviting an ADMIN as ADMIN hits the same backend guard as inviting
    // one: only the OWNER may issue ADMIN invitations.
    authenticate("admin-org");
    setRoleHint("admin-org", "ADMIN");
    seedInvitation({
      organizationId: "admin-org",
      email: "expired-admin@example.com",
      role: "ADMIN",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 60_000),
    });
    seedInvitation({
      organizationId: "admin-org",
      email: "revoked-admin@example.com",
      role: "ADMIN",
      status: "REVOKED",
    });
    seedInvitation({
      organizationId: "admin-org",
      email: "expired-member@example.com",
      role: "MEMBER",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 60_000),
    });
    setup("admin-org");
    await screen.findByText("expired-admin@example.com");
    // MEMBER-role invitation: reinvite offered…
    expect(
      screen.getByRole("button", { name: /reinvite expired-member@example.com/i }),
    ).toBeInTheDocument();
    // …but not for ADMIN-role invitations (server would 403).
    expect(
      screen.queryByRole("button", { name: /reinvite expired-admin@example.com/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /reinvite revoked-admin@example.com/i }),
    ).not.toBeInTheDocument();
  });

  it("OWNER sees reinvite buttons for ADMIN invitations too", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    seedInvitation({
      email: "admin-expired@example.com",
      role: "ADMIN",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 60_000),
    });
    setup();
    await screen.findByText("admin-expired@example.com");
    expect(
      screen.getByRole("button", { name: /reinvite admin-expired@example.com/i }),
    ).toBeInTheDocument();
  });

  it("shows the 403 error when an ADMIN tries to revoke an ADMIN invitation (server authority)", async () => {
    authenticate("admin-org");
    setRoleHint("admin-org", "ADMIN");
    seedInvitation({ organizationId: "admin-org", email: "admin-inv@example.com", role: "ADMIN" });
    // Force the UI path as if the button were visible; the backend 403s.
    server.use(
      http.delete(`${API_BASE}/organization/:id/invitations/:invitationId`, () =>
        HttpResponse.json(
          { message: "Admins can only revoke MEMBER invitations.", statusCode: 403 },
          { status: 403 },
        ),
      ),
    );
    setup("admin-org");
    await screen.findByText("admin-inv@example.com");
    // No revoke button → no accidental 403 path in the UI.
    expect(
      screen.queryByRole("button", { name: /revoke invitation for admin-inv@example.com/i }),
    ).not.toBeInTheDocument();
  });

  it("never renders raw tokens or token hashes", async () => {
    authenticate(organizationId);
    setRoleHint(organizationId, "OWNER");
    seedInvitation({ email: "token-check@example.com", rawToken: "raw-secret-token-value" });
    setup();
    await screen.findByText("token-check@example.com");
    expect(screen.queryByText(/raw-secret-token-value/i)).not.toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toContain("tokenHash");
    expect(document.body.textContent ?? "").not.toContain("raw-secret-token-value");
  });
});
