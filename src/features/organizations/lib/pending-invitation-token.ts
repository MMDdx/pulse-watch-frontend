/**
 * Secure handling of the raw invitation token on the acceptance page.
 *
 * Rules (from the task contract):
 * - The token is captured from ?token=… once, stored in sessionStorage (NOT
 *   localStorage) under a dedicated key, and immediately removed from the
 *   visible URL with a replace-navigation.
 * - It is never logged, never sent anywhere except POST /invitations/accept,
 *   and never placed in localStorage.
 * - It survives login/registration redirects within the same browser tab
 *   (sessionStorage persists across same-tab navigations).
 * - It is removed after successful acceptance.
 */

export const PENDING_INVITATION_TOKEN_KEY = "pulsewatch.pendingInvitationToken";

export function readPendingInvitationToken(): string | null {
  try {
    return sessionStorage.getItem(PENDING_INVITATION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storePendingInvitationToken(token: string): void {
  try {
    sessionStorage.setItem(PENDING_INVITATION_TOKEN_KEY, token);
  } catch {
    /* storage unavailable — acceptance still possible in-memory this visit */
  }
}

export function clearPendingInvitationToken(): void {
  try {
    sessionStorage.removeItem(PENDING_INVITATION_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}
