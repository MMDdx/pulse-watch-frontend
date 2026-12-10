import { api } from "@/lib/api-client";
import type { OrganizationMember, OrganizationMemberEntry, OrganizationMembersResponse } from "@/types/api";

export interface AddMemberInput {
  memberId: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
}

export async function addMember(
  organizationId: string,
  input: AddMemberInput,
): Promise<OrganizationMember> {
  return (await api.post<OrganizationMember>(`/organization/${organizationId}/members`, input)).data;
}

export async function removeMember(
  organizationId: string,
  memberId: string,
): Promise<OrganizationMember> {
  return (
    await api.delete<OrganizationMember>(`/organization/${organizationId}/members/${memberId}`)
  ).data;
}

/**
 * Real member list from GET /organization/:id/members (backend commit
 * "preparing the app for a front end"). On deployments that predate the
 * endpoint it answers 404 — callers surface a backend-compatibility error.
 */
export async function listMembers(
  organizationId: string,
): Promise<OrganizationMemberEntry[]> {
  const response = await api.get<OrganizationMembersResponse>(
    `/organization/${organizationId}/members`,
  );
  return response.data.members ?? [];
}

/** Is this error a 404 from the members endpoint? (old deployment fallback.) */
export function isNotFound(error: unknown): boolean {
  return (error as { response?: { status?: number } })?.response?.status === 404;
}
