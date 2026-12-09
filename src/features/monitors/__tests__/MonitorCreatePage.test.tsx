import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/react";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MonitorCreatePage from "@/features/monitors/pages/MonitorCreatePage";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/monitors/new", element: <MonitorCreatePage /> }],
    "/app/org-1/monitors/new",
  );
}

describe("MonitorCreatePage", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("requires a monitor name", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/endpoint url/i), "https://api.example.com/health");
    await user.click(screen.getByRole("button", { name: /create monitor/i }));
    expect(await screen.findByText(/monitor name is required/i)).toBeInTheDocument();
  });

  it("requires an http(s) URL", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/monitor name/i), "Primary API");
    await user.type(await screen.findByLabelText(/endpoint url/i), "example.com/health");
    await user.click(screen.getByRole("button", { name: /create monitor/i }));
    expect(await screen.findByText(/enter a full http/i)).toBeInTheDocument();
  });

  it("rejects intervals below 5 seconds", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/monitor name/i), "Primary API");
    await user.type(await screen.findByLabelText(/endpoint url/i), "https://api.example.com/health");
    await user.clear(await screen.findByLabelText(/interval/i));
    await user.type(screen.getByLabelText(/interval/i), "2");
    await user.click(screen.getByRole("button", { name: /create monitor/i }));
    expect(await screen.findByText(/interval must be at least 5 seconds/i)).toBeInTheDocument();
  });

  it("rejects timeouts above 600 seconds", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/monitor name/i), "Primary API");
    await user.type(await screen.findByLabelText(/endpoint url/i), "https://api.example.com/health");
    await user.clear(await screen.findByLabelText(/timeout/i));
    await user.type(screen.getByLabelText(/timeout/i), "700");
    await user.click(screen.getByRole("button", { name: /create monitor/i }));
    expect(await screen.findByText(/timeout must be at most 600 seconds/i)).toBeInTheDocument();
  });

  it("mentions that new monitors start paused", async () => {
    setup();
    expect(await screen.findByText(/new monitors start/i)).toBeInTheDocument();
    expect(screen.getByText(/paused/i)).toBeInTheDocument();
  });
});
