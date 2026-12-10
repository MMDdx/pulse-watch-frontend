import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, clearAuthentication } from "@/test/test-utils";
import { authenticate } from "@/test/test-utils";
import HomePage from "../pages/HomePage";

describe("HomePage", () => {
  it("explains the project and credits the creator", () => {
    renderWithProviders(<HomePage />);
    expect(screen.getByText(/know when your apis/i)).toBeInTheDocument();
    // "Created by" and the name live in separate nodes now; match the About card as a whole.
    const about = screen.getByText(/about this project/i).closest("section");
    expect(about).not.toBeNull();
    expect(about!.textContent).toMatch(/created by/i);
    expect(about!.textContent).toContain("Mohammad Kabiri");
    // GitHub profile link in the About card, repo link in the footer.
    expect(about!.textContent).toContain("MMDdx");
    expect(about!.querySelector('a[href="https://github.com/MMDdx"]')).not.toBeNull();
    expect(document.querySelector('a[href="https://github.com/MMDdx/api-monitoring"]')).not.toBeNull();
    expect(screen.getByText(/what pulsewatch does/i)).toBeInTheDocument();
  });

  it("offers sign in / get started for anonymous visitors", () => {
    clearAuthentication();
    renderWithProviders(<HomePage />);
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: /get started/i })).toHaveAttribute("href", "/register");
  });

  it("offers the dashboard link when authenticated", () => {
    authenticate();
    renderWithProviders(<HomePage />);
    expect(screen.getAllByRole("link", { name: /open dashboard/i })[0]).toHaveAttribute("href", "/app");
  });

  it("has a working theme toggle that flips the html class", async () => {
    renderWithProviders(<HomePage />);
    const toggle = screen.getAllByRole("button", { name: /switch to light theme/i })[0];
    await userEvent.click(toggle);
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: /switch to dark theme/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("pulsewatch.theme")).toBe("dark");
  });
});
