import { NavLink } from "react-router-dom";
import { Gauge, Monitor, AlertTriangle, Users } from "lucide-react";
import { cn } from "@/lib/utils";

export function MobileNavigation({ organizationId }: { organizationId: string }) {
  const base = `/app/${organizationId}`;
  const items = [
    { to: `${base}/dashboard`, label: "Home", icon: Gauge },
    { to: `${base}/monitors`, label: "Monitors", icon: Monitor },
    { to: `${base}/incidents`, label: "Incidents", icon: AlertTriangle },
    { to: `${base}/members`, label: "Members", icon: Users },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-background/95 backdrop-blur-md md:hidden">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            cn(
              "flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium",
              isActive ? "text-primary" : "text-muted-foreground",
            )
          }
        >
          <item.icon className="h-4.5 w-4.5" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
