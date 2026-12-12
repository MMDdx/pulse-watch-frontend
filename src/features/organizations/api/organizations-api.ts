import { api } from "@/lib/api-client";
import type { Organization, OrganizationRole } from "@/types/api";

export async function getOrganizations(): Promise<Organization[]> {
  return (await api.get<Organization[]>("/organization")).data;
}

export interface CreateOrganizationInput {
  /** 3–20 characters (backend createOrganizationDto). */
  name: string;
}

export async function createOrganization(input: CreateOrganizationInput): Promise<Organization> {
  return (await api.post<Organization>("/organization", input)).data;
}

export async function getOrganization(id: string): Promise<Organization> {
  return (await api.get<Organization>(`/organization/${id}`)).data;
}

/**
 * Resolves the current user's role in an organization from
 * GET /organization/:id → currentUserRole. Rejects when the request fails
 * or the field is absent so callers never fall back to an optimistic role.
 */
export async function getMyRole(organizationId: string): Promise<OrganizationRole> {
  const organization = await getOrganization(organizationId);
  const role = organization.currentUserRole;
  if (!role) {
    throw new Error("Organization response did not include currentUserRole.");
  }
  return role;
}
