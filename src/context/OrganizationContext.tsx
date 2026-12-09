import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getMyRole } from "@/features/organizations/api/organizations-api";
import type { OrganizationRole } from "@/types/api";

const ROLE_STORAGE_PREFIX = "pulsewatch.roles";

function loadRoleHint(orgId: string): OrganizationRole {
  try {
    const all = JSON.parse(
      localStorage.getItem(ROLE_STORAGE_PREFIX) ?? "{}",
    ) as Record<string, OrganizationRole>;
    return all[orgId] ?? "OWNER";
  } catch {
    return "OWNER";
  }
}

export function saveRoleHint(orgId: string, role: OrganizationRole): void {
  try {
    const all = JSON.parse(localStorage.getItem(ROLE_STORAGE_PREFIX) ?? "{}") as Record<string, string>;
    all[orgId] = role;
    localStorage.setItem(ROLE_STORAGE_PREFIX, JSON.stringify(all));
  } catch {
    /* ignore storage failures */
  }
}

interface OrganizationContextState {
  organizationId: string | null;
  /** Best-known role: fetched from the backend when it exposes currentUserRole,
   * optimistically OWNER until then, demoted to MEMBER on a 403. */
  role: OrganizationRole | null;
  isAdmin: boolean;
  selectOrganization: (orgId: string | null) => void;
  demoteRole: () => void;
}

const OrganizationContext = createContext<OrganizationContextState | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [role, setRole] = useState<OrganizationRole | null>(null);
  const queryClient = useQueryClient();

  const selectOrganization = useCallback(
    (orgId: string | null) => {
      // Scope all org data to the new org: drop cached queries so data from
      // one organization can never render inside another organization's UI.
      queryClient.removeQueries({
        predicate: (query) => {
          const key = query.queryKey[0] as string | undefined;
          return key !== "organizations" && key !== "organization";
        },
      });
      setOrganizationId(orgId);
      setRole(orgId ? loadRoleHint(orgId) : null);
    },
    [queryClient],
  );

  // Fetch the authoritative role from the backend when the current user has
  // no persisted hint for this organization (first visit). Once a hint
  // exists it came from a real server response (or a 403 demotion), so it is
  // trusted; a 403 on a management action will still demote it at any time.
  useEffect(() => {
    let cancelled = false;
    if (organizationId) {
      const stored = (() => {
        try {
          const all = JSON.parse(localStorage.getItem(ROLE_STORAGE_PREFIX) ?? "{}");
          return organizationId in (all ?? {});
        } catch {
          return false;
        }
      })();
      if (!stored) {
        getMyRole(organizationId, "OWNER")
          .then((resolved) => {
            if (!cancelled) {
              setRole(resolved);
              saveRoleHint(organizationId, resolved);
            }
          })
          .catch(() => {
            /* keep optimistic hint */
          });
      }
    }
    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  const demoteRole = useCallback(() => {
    if (organizationId) {
      saveRoleHint(organizationId, "MEMBER");
      setRole("MEMBER");
    }
  }, [organizationId]);

  const value = useMemo(
    () => ({ organizationId, role, isAdmin: role === "OWNER" || role === "ADMIN", selectOrganization, demoteRole }),
    [organizationId, role, selectOrganization, demoteRole],
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganization(): OrganizationContextState {
  const ctx = useContext(OrganizationContext);
  if (!ctx) throw new Error("useOrganization must be used within OrganizationProvider");
  return ctx;
}
