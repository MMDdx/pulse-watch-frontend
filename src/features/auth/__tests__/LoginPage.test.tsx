import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE } from "@/test/mocks/handlers";
import { mockToken } from "@/test/mocks/handlers";
import { renderWithProviders, clearAuthentication } from "@/test/test-utils";
import LoginPage from "../pages/LoginPage";

function setup() {
  return renderWithProviders(<LoginPage />);
}

describe("LoginPage", () => {
  beforeEach(() => clearAuthentication());

  it("shows validation errors for empty fields", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    expect(await screen.findByText(/email is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/password is required/i)).toBeInTheDocument();
  });

  it("rejects an invalid email format", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/email/i), "not-an-email");
    await user.type(await screen.findByLabelText(/^password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
  });

  it("shows API error message on invalid credentials", async () => {
    server.use(
      http.post(`${API_BASE}/auth/login`, () =>
        HttpResponse.json(
          { message: "Invalid email or password", error: "Unauthorized", statusCode: 401 },
          { status: 401 },
        ),
      ),
    );
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/email/i), "owner@test.dev");
    await user.type(await screen.findByLabelText(/^password/i), "WrongPassword");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByText(/invalid email or password/i)).toBeInTheDocument();
  });

  it("stores the JWT after a successful login", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/email/i), "owner@test.dev");
    await user.type(await screen.findByLabelText(/^password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await screen.findByText(/welcome back to pulsewatch/i);
    expect(localStorage.getItem("pulsewatch.token")).toBe(mockToken);
  });

  it("shows link to registration", () => {
    setup();
    expect(screen.getByRole("link", { name: /create one/i })).toHaveAttribute("href", "/register");
  });

  it("has password visibility toggle", async () => {
    const user = userEvent.setup();
    setup();
    const passwordInput = await screen.findByLabelText(/^password/i);
    await user.type(passwordInput, "secret");
    expect(passwordInput).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: /show password/i }));
    expect(passwordInput).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: /hide password/i }));
    expect(passwordInput).toHaveAttribute("type", "password");
  });
});
