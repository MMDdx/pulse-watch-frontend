import { useEffect } from "react";
import { Outlet, useParams } from "react-router-dom";
import { useOrganization } from "@/context/OrganizationContext";

/**
 * Bridges the URL's :organizationId into the organization context so every
 * nested page renders data scoped to the organization in the address bar.
 */
export function RequireOrganization() {
  const { organizationId: urlOrgId } = useParams<{ organizationId: string }>();
  const { organizationId, selectOrganization } = useOrganization();

  useEffect(() => {
    if (urlOrgId && urlOrgId !== organizationId) {
      selectOrganization(urlOrgId);
    }
  }, [urlOrgId, organizationId, selectOrganization]);

  if (!organizationId) return null; // context not populated yet
  return <Outlet />;
}
