import { api } from "@/lib/api-client";
import type { OrganizationMember, OrganizationMemberEntry, OrganizationMembersResponse } from "@/types/api";

export async function removeMember(
  organizationId: string,
  memberId: string,
): Promise<OrganizationMember> {
  return (
    await api.delete<OrganizationMember>(`/organization/${organizationId}/members/${memberId}`)
  ).data;
}

/** Member list from GET /organization/:id/members — the single source for the roster. */
export async function listMembers(
  organizationId: string,
): Promise<OrganizationMemberEntry[]> {
  const response = await api.get<OrganizationMembersResponse>(
    `/organization/${organizationId}/members`,
  );
  return response.data.members ?? [];
}
