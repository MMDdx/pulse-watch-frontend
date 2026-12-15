import { useNavigate } from "react-router-dom";
import { LogOut, UserRound } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { decodeCurrentUserClaims } from "@/lib/current-user";
import { ThemeToggle } from "./ThemeToggle";
import { OrganizationSwitcher } from "./OrganizationSwitcher";

interface HeaderProps {
  title: string;
}

export function Header({ title }: HeaderProps) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  // The authenticated identity comes from the session's own JWT claims
  // ({ sub, email } — signed by the backend), not from the selected
  // organization's members or any inviter. No extra request.
  const claims = decodeCurrentUserClaims();

  return (
    // gap-2 below sm keeps a 320px viewport workable: title truncates into
    // the space left by the narrower switcher (w-[110px]), and the theme and
    // user buttons keep comfortable spacing. The dropdown label truncates
    // with a title tooltip, so long emails never overflow the menu.
    <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/85 px-4 py-3 backdrop-blur-md sm:gap-3 sm:px-6">
      <h1 className="min-w-0 flex-1 truncate text-base font-semibold sm:text-lg">{title}</h1>
      <OrganizationSwitcher />
      <ThemeToggle />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="User menu">
            <UserRound className="h-4.5 w-4.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel className="max-w-[16rem]">
            <span className="block truncate" title={claims?.email ?? undefined}>
              {claims?.email ?? "Account"}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              logout();
              navigate("/login", { replace: true });
            }}
            className="text-destructive focus:text-destructive"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
