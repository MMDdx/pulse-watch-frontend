import { api } from "@/lib/api-client";
import type {
  AcceptInvitationResponse,
  CreateInvitationInput,
  CreateInvitationResponse,
  OrganizationInvitation,
  OrganizationInvitationsResponse,
  RevokeInvitationResponse,
} from "@/types/api";

/**
 * Create (or reissue) an email invitation:
 * POST /organization/:id/invitations.
 *
 * The backend trims/lowercases the email, generates a secure raw token,
 * stores only its SHA-256 hash and emails the raw token in a link — the raw
 * token never appears in this response. Reissuing reuses the invitation
 * record for the same organization + email with a fresh token and expiry.
 *
 * Errors: 403 (MEMBER, or ADMIN inviting a non-MEMBER role), 400 (OWNER
 * role), 409 (already a member / active invitation exists), 503 (email
 * delivery failed).
 */
export async function createInvitation(
  organizationId: string,
  input: CreateInvitationInput,
): Promise<CreateInvitationResponse> {
  return (
    await api.post<CreateInvitationResponse>(`/organization/${organizationId}/invitations`, input)
  ).data;
}

/** List invitations: GET /organization/:id/invitations (OWNER/ADMIN only, 403 for MEMBER). */
export async function listInvitations(
  organizationId: string,
): Promise<OrganizationInvitation[]> {
  const response = await api.get<OrganizationInvitationsResponse>(
    `/organization/${organizationId}/invitations`,
  );
  return response.data.invitations ?? [];
}

/**
 * Revoke a PENDING invitation: DELETE /organization/:id/invitations/:invitationId.
 * Repeat revocation of an already-REVOKED invitation is idempotent (200).
 * Errors: 403 (MEMBER, or ADMIN revoking a non-MEMBER invitation), 409
 * (already accepted / expired / no longer pending).
 */
export async function revokeInvitation(
  organizationId: string,
  invitationId: string,
): Promise<RevokeInvitationResponse> {
  return (
    await api.delete<RevokeInvitationResponse>(
      `/organization/${organizationId}/invitations/${invitationId}`,
    )
  ).data;
}

/**
 * Accept an invitation: POST /invitations/accept (authenticated).
 * The account email must match the invited email (403 otherwise). The raw
 * token is sent once and never stored server-side beyond its hash.
 * Errors: 404 (invalid token), 409 (already accepted / revoked / expired /
 * already a member), 403 (email mismatch), 400 (missing token).
 */
export async function acceptInvitation(token: string): Promise<AcceptInvitationResponse> {
  return (
    await api.post<AcceptInvitationResponse>("/invitations/accept", { token })
  ).data;
}
