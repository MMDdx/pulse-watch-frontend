import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Header } from "@/components/layout/Header";
import { renderWithProviders } from "@/test/test-utils";
import { TOKEN_STORAGE_KEY, storeToken } from "@/lib/api-client";

/** Base64url-encode a JWT the way the backend signs it: header.payload.sig
 *  with { sub, email } claims in the payload (part 1). */
function makeToken(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64({ alg: "none" })}.${b64(payload)}.sig`;
}

const OWNER_EMAIL = "developer@example.com";

function loginAs(email: string) {
  storeToken(
    makeToken({
      sub: "11111111-ece4-412b-81f6-2724c9805569",
      email,
      iat: 1700000000,
      exp: 1900000000,
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  storeToken(null);
  localStorage.clear();
  sessionStorage.clear();
});

async function openUserMenu() {
  // The dropdown content lives in a Radix portal and appears asynchronously.
  await userEvent.click(await screen.findByRole("button", { name: "User menu" }));
}

describe("Header user menu", () => {
  it("shows the authenticated user's email instead of the literal Account label", async () => {
    loginAs(OWNER_EMAIL);
    renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    const label = await screen.findByText(OWNER_EMAIL);
    expect(label).toBeInTheDocument();
    expect(screen.queryByText(/^Account$/)).not.toBeInTheDocument();
    // The full address stays available on hover (title tooltip).
    expect(label.closest("[title]")?.getAttribute("title")).toBe(OWNER_EMAIL);
  });

  it("shows the new account's email after switching accounts", async () => {
    loginAs("first@example.com");
    const { unmount } = renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    expect(await screen.findByText("first@example.com")).toBeInTheDocument();
    // Sign out from the menu: the token is cleared from storage.
    await userEvent.click(screen.getByRole("menuitem", { name: /sign out/i }));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    unmount();

    // Sign in as a different account and render fresh.
    loginAs("second@example.com");
    renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    expect(await screen.findByText("second@example.com")).toBeInTheDocument();
    expect(screen.queryByText("first@example.com")).not.toBeInTheDocument();
  });

  it("falls back to the Account label when the email is unavailable", async () => {
    // Token present but its payload lacks an email claim.
    storeToken(makeToken({ sub: "11111111-ece4-412b-81f6-2724c9805569" }));
    renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    expect(await screen.findByText("Account")).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });

  it("falls back when no token is stored at all", async () => {
    renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    expect(await screen.findByText("Account")).toBeInTheDocument();
  });

  it("signs out from the menu", async () => {
    loginAs(OWNER_EMAIL);
    renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: /sign out/i }));
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("long emails truncate visually but keep the full address in the tooltip", async () => {
    const longEmail = "very.long.address.that.exceeds.the.dropdown.width@example-domain.com";
    loginAs(longEmail);
    renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    const label = await screen.findByText(longEmail);
    // Truncation via CSS class on the wrapper span.
    expect(label.className).toContain("truncate");
    // The full address is not hidden from the user: native title tooltip.
    expect(label.closest("[title]")?.getAttribute("title")).toBe(longEmail);
  });

  it("uses the token's own email, never another member's or an inviter's", async () => {
    // The org switcher / members pages carry other emails; only the JWT
    // claims feed the label.
    loginAs("me@example.com");
    renderWithProviders(<Header title="Dashboard" />);
    await openUserMenu();
    expect(await screen.findByText("me@example.com")).toBeInTheDocument();
    expect(screen.queryByText("owner@test.dev")).not.toBeInTheDocument();
  });
});
