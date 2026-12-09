import { Link, NavLink } from "react-router-dom";
import { Activity, Gauge, Monitor, AlertTriangle, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "dashboard", label: "Dashboard", icon: Gauge },
  { to: "monitors", label: "Monitors", icon: Monitor },
  { to: "incidents", label: "Incidents", icon: AlertTriangle },
  { to: "members", label: "Members", icon: Users },
];

export function Sidebar({ organizationId }: { organizationId: string }) {
  const base = `/app/${organizationId}`;
  return (
    <div className="flex h-full flex-col">
      <Link to="/app" className="flex items-center gap-2.5 px-5 py-5">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/15 text-primary">
          <Activity className="h-4.5 w-4.5" />
        </span>
        <span>
          <span className="block text-[15px] font-bold leading-tight tracking-tight">Pulsewatch</span>
          <span className="block text-[10px] text-faint-foreground">API monitoring</span>
        </span>
      </Link>

      <nav className="flex-1 space-y-1 px-3 py-2">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={`${base}/${item.to}`}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/12 text-primary"
                  : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
              )
            }
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <p className="px-5 pb-4 text-[10px] leading-relaxed text-faint-foreground">
        Know when your APIs stop beating.
      </p>
    </div>
  );
}
