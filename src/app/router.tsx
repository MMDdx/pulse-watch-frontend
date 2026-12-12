import { createBrowserRouter, Navigate, Outlet, useLocation } from "react-router-dom";
import { isApiConfigured } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import LoginPage from "@/features/auth/pages/LoginPage";
import RegisterPage from "@/features/auth/pages/RegisterPage";
import HomePage from "@/features/home/pages/HomePage";
import { AppLayout } from "@/components/layout/AppLayout";
import OrganizationSelectPage from "@/features/organizations/pages/OrganizationSelectPage";
import AcceptInvitationPage from "@/features/organizations/pages/AcceptInvitationPage";
import { RequireOrganization } from "@/features/organizations/components/RequireOrganization";
import DashboardPage from "@/features/dashboard/pages/DashboardPage";
import MonitorsPage from "@/features/monitors/pages/MonitorsPage";
import MonitorCreatePage from "@/features/monitors/pages/MonitorCreatePage";
import MonitorDetailPage from "@/features/monitors/pages/MonitorDetailPage";
import IncidentsPage from "@/features/incidents/pages/IncidentsPage";
import IncidentDetailPage from "@/features/incidents/pages/IncidentDetailPage";
import MembersPage from "@/features/members/pages/MembersPage";

function ApiNotConfigured() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-lg font-bold">Configuration missing</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">VITE_API_BASE_URL</code>{" "}
        is not set. Create{" "}
        <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">frontend/.env</code>{" "}
        with the API base URL (see{" "}
        <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">.env.example</code>)
        and restart the dev server.
      </p>
    </div>
  );
}

function RequireApi() {
  if (!isApiConfigured) return <ApiNotConfigured />;
  return <Outlet />;
}

function RequireAuth() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (isAuthenticated === null) return null; // first token check pending
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

/** Keep signed-in users off the login/register screens. */
function RedirectIfAuthed() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated === true) return <Navigate to="/app" replace />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: <RequireApi />,
    children: [
      // Public landing page with the project About section.
      { path: "/", element: <HomePage /> },
      // Public invitation acceptance (token captured to sessionStorage; the
      // backend requires a signed-in user, so the page guides login/register).
      { path: "/accept-invitation", element: <AcceptInvitationPage /> },
      {
        element: <RedirectIfAuthed />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/register", element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: "/app", element: <OrganizationSelectPage /> },
          {
            path: "/app/:organizationId",
            element: <RequireOrganization />,
            children: [
              {
                element: <AppLayout />,
                children: [
                  { index: true, element: <Navigate to="dashboard" replace /> },
                  { path: "dashboard", element: <DashboardPage /> },
                  { path: "monitors", element: <MonitorsPage /> },
                  { path: "monitors/new", element: <MonitorCreatePage /> },
                  { path: "monitors/:monitorId", element: <MonitorDetailPage /> },
                  { path: "incidents", element: <IncidentsPage /> },
                  { path: "incidents/:incidentId", element: <IncidentDetailPage /> },
                  { path: "members", element: <MembersPage /> },
                ],
              },
            ],
          },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
