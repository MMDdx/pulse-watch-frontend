import { api } from "@/lib/api-client";
import type { Organization } from "@/types/api";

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
 * Resolves the current user's role in an organization. Uses
 * GET /organization/:id → currentUserRole when the backend provides it
 * (commit "preparing the app for a front end"); falls back to the optimistic
 * OWNER hint on older deployments where the field is absent.
 */
export async function getMyRole(
  organizationId: string,
  fallback: "OWNER" | "MEMBER",
): Promise<"OWNER" | "ADMIN" | "MEMBER"> {
  try {
    const org = await getOrganization(organizationId);
    return org.currentUserRole ?? fallback;
  } catch {
    return fallback;
  }
}
