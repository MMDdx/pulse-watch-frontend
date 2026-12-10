import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getMyRole } from "@/features/organizations/api/organizations-api";
import type { OrganizationRole } from "@/types/api";

interface OrganizationContextState {
  organizationId: string | null;
  /** Authoritative role from the backend (GET /organization/:id →
   * currentUserRole). null while loading or when it could not be resolved. */
  role: OrganizationRole | null;
  /** True once the backend responded (even if the role is unknown). */
  roleResolved: boolean;
  isAdmin: boolean;
  selectOrganization: (orgId: string | null) => void;
  demoteRole: () => void;
}

const OrganizationContext = createContext<OrganizationContextState | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [role, setRole] = useState<OrganizationRole | null>(null);
  const [roleResolved, setRoleResolved] = useState(false);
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
      // The role is NOT carried over: it is re-resolved from the backend on
      // every switch (an owner may have changed it since the last visit).
      setRole(null);
      setRoleResolved(false);
    },
    [queryClient],
  );

  // Always resolve the authoritative role when entering/switching an org.
  // Old deployments (pre currentUserRole) fall back to the optimistic OWNER
  // hint inside getMyRole; request failures resolve to no role, so
  // privileged actions stay hidden instead of flashing owner controls.
  useEffect(() => {
    let cancelled = false;
    if (organizationId) {
      getMyRole(organizationId, "OWNER")
        .then((resolved) => {
          if (cancelled) return;
          setRole(resolved);
          setRoleResolved(true);
        })
        .catch(() => {
          if (cancelled) return;
          setRole(null);
          setRoleResolved(true);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  /** 403 from a management action: the server just said we are not
   * privileged — demote the view immediately. */
  const demoteRole = useCallback(() => setRole("MEMBER"), []);

  const value = useMemo(
    () => ({
      organizationId,
      role,
      roleResolved,
      isAdmin: roleResolved && (role === "OWNER" || role === "ADMIN"),
      selectOrganization,
      demoteRole,
    }),
    [organizationId, role, roleResolved, selectOrganization, demoteRole],
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganization(): OrganizationContextState {
  const ctx = useContext(OrganizationContext);
  if (!ctx) throw new Error("useOrganization must be used within OrganizationProvider");
  return ctx;
}
