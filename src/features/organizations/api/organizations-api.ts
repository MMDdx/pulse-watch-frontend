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
 * Resolves the current user's role in an organization from
 * GET /organization/:id → currentUserRole. The role is authoritative:
 * when the request fails or the field is missing it resolves to null and
 * administrative controls stay hidden — never an optimistic OWNER.
 */
export async function getMyRole(
  organizationId: string,
): Promise<"OWNER" | "ADMIN" | "MEMBER" | null> {
  try {
    const org = await getOrganization(organizationId);
    return org.currentUserRole ?? null;
  } catch {
    return null;
  }
}
