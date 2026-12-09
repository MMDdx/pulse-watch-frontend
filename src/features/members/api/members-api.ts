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
 * endpoint it answers 404 — callers fall back to the local roster.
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

/** Locally tracked roster, used only when the members endpoint is unavailable. */
const ROSTER_PREFIX = "pulsewatch.roster.";

export interface RosterEntry {
  memberId: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
  createdAt: string;
}

export function loadRoster(organizationId: string): Record<string, RosterEntry> {
  try {
    return JSON.parse(
      localStorage.getItem(ROSTER_PREFIX + organizationId) ?? "{}",
    ) as Record<string, RosterEntry>;
  } catch {
    return {};
  }
}

export function saveToRoster(organizationId: string, entry: RosterEntry): void {
  const roster = loadRoster(organizationId);
  roster[entry.memberId] = entry;
  try {
    localStorage.setItem(ROSTER_PREFIX + organizationId, JSON.stringify(roster));
  } catch {
    /* ignore */
  }
}

export function removeFromRoster(organizationId: string, memberId: string): void {
  const roster = loadRoster(organizationId);
  delete roster[memberId];
  try {
    localStorage.setItem(ROSTER_PREFIX + organizationId, JSON.stringify(roster));
  } catch {
    /* ignore */
  }
}
