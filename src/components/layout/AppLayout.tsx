import { Outlet, useLocation } from "react-router-dom";
import { useOrganization } from "@/context/OrganizationContext";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { MobileNavigation } from "./MobileNavigation";

function pageTitle(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean); // ["app", ":orgId", page...]
  const page = parts[2] ?? "dashboard";
  if (page === "monitors" && parts[3] === "new") return "New monitor";
  if (page === "monitors" && parts[3]) return "Monitor details";
  if (page === "incidents" && parts[3]) return "Incident details";
  const titles: Record<string, string> = {
    dashboard: "Dashboard",
    monitors: "Monitors",
    incidents: "Incidents",
    members: "Members",
  };
  return titles[page] ?? "Pulsewatch";
}

export function AppLayout() {
  const { organizationId } = useOrganization();
  const location = useLocation();
  const title = pageTitle(location.pathname);

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 border-r border-border bg-sidebar md:block">
        {organizationId && <Sidebar organizationId={organizationId} />}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col md:ml-60">
        <Header title={title} />
        {/* pb-24 keeps content clear of the bottom navigation, including its
            env(safe-area-inset-bottom) extension on notched phones (pb-20
            could clip the last row when the inset is large). */}
        <main className="flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-6">
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
        {organizationId && <MobileNavigation organizationId={organizationId} />}
      </div>
    </div>
  );
}
