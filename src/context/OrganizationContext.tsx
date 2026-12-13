import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { getMyRole } from "@/features/organizations/api/organizations-api";
import type { OrganizationRole } from "@/types/api";

const ROLE_STORAGE_PREFIX = "pulsewatch.roles";

/** Role hint cache: purely a UX speedup — the server response is always
 * authoritative and a 403 on any action demotes it immediately. The hint is
 * also never trusted for management UI on its own: `isAdmin` stays false until
 * `roleResolved` confirms the server's current answer. */
export function saveRoleHint(orgId: string, role: OrganizationRole): void {
  try {
    const all = JSON.parse(localStorage.getItem(ROLE_STORAGE_PREFIX) ?? "{}") as Record<string, string>;
    all[orgId] = role;
    localStorage.setItem(ROLE_STORAGE_PREFIX, JSON.stringify(all));
  } catch {
    /* ignore storage failures */
  }
}

function loadRoleHint(orgId: string): OrganizationRole | null {
  try {
    const all = JSON.parse(
      localStorage.getItem(ROLE_STORAGE_PREFIX) ?? "{}",
    ) as Record<string, OrganizationRole>;
    return all[orgId] ?? null;
  } catch {
    return null;
  }
}

interface OrganizationContextState {
  organizationId: string | null;
  /** Server-resolved role; null while resolving or when it could not be
   * determined — privileged UI stays hidden until a role is known. */
  role: OrganizationRole | null;
  /** True once the role request settled (resolved or failed). */
  roleResolved: boolean;
  isAdmin: boolean;
  selectOrganization: (orgId: string | null) => void;
  demoteRole: () => void;
}

const OrganizationContext = createContext<OrganizationContextState | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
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
      // Start from the cached hint (if any) but always re-resolve from the
      // server below — the hint is never the authority.
      setRole(orgId ? loadRoleHint(orgId) : null);
      setRoleResolved(!orgId);
    },
    [queryClient],
  );

  // Resolve the authoritative role from GET /organization/:id →
  // currentUserRole every time an organization is selected. On failure the
  // role drops to null and privileged controls stay hidden; a 403 on a
  // later action demotes the hint as before. Nothing assumes OWNER.
  useEffect(() => {
    let cancelled = false;
    if (!organizationId) return;
    getMyRole(organizationId)
      .then((resolved) => {
        if (cancelled) return;
        setRole(resolved);
        saveRoleHint(organizationId, resolved);
        setRoleResolved(true);
      })
      .catch(() => {
        if (cancelled) return;
        setRole(null); // never assume OWNER on failure
        setRoleResolved(true);
      });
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

  // Session teardown resets the organization context with everything that
  // hangs off it: no selected organization, no role, no role resolution —
  // the next session re-resolves both from the server. AuthContext already
  // flushed the query cache; this drops the remaining in-memory state.
  // Runs when auth flips to false (logout, 401, or a storage-event logout
  // in another tab) and once while the initial state is pending (null).
  useEffect(() => {
    if (isAuthenticated === false) {
      setOrganizationId(null);
      setRole(null);
      setRoleResolved(false);
    }
  }, [isAuthenticated]);

  const value = useMemo(
    () => ({
      organizationId,
      role,
      roleResolved,
      // Management controls appear only after the server confirms the role —
      // a cached ADMIN hint alone must never reveal them (issue: stale
      // localStorage hints flashing privileged UI before the 403 arrives).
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
