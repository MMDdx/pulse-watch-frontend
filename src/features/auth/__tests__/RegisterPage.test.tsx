import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { renderWithProviders, clearAuthentication } from "@/test/test-utils";
import RegisterPage from "../pages/RegisterPage";

function setup() {
  return renderWithProviders(<RegisterPage />);
}

describe("RegisterPage", () => {
  beforeEach(() => clearAuthentication());

  it("validates required fields", async () => {
    await userEvent.click(await setup().findByRole("button", { name: /create account/i }));
    expect(await screen.findByText(/email is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/password is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/please confirm your password/i)).toBeInTheDocument();
  });

  it("rejects mismatched passwords", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/email/i), "new@test.dev");
    await user.type(await screen.findByLabelText(/^password/i), "Password123!");
    await user.type(await screen.findByLabelText(/confirm password/i), "Different123!");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it("rejects invalid email", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/email/i), "nope");
    await user.type(await screen.findByLabelText(/^password/i), "Password123!");
    await user.type(await screen.findByLabelText(/confirm password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
  });

  it("shows link back to login", () => {
    setup();
    expect(screen.getByRole("link", { name: /sign in instead/i })).toHaveAttribute("href", "/login");
  });
});
