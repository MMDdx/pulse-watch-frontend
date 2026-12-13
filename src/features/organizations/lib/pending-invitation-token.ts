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
 *
 * Storage-unavailable environments (blocked sessionStorage, Safari private
 * mode edge cases): the token falls back to an in-memory variable so the
 * acceptance flow still works for the duration of the visit. The fallback is
 * per-tab by nature — a reload loses it, which the acceptance page surfaces
 * as an "invalid link" state rather than a silent failure.
 */

export const PENDING_INVITATION_TOKEN_KEY = "pulsewatch.pendingInvitationToken";

/** In-memory fallback when sessionStorage is unavailable (rare). Scope:
 * module-level — persists for the whole visit, same as a same-tab session. */
let memoryToken: string | null = null;

export function readPendingInvitationToken(): string | null {
  try {
    const stored = sessionStorage.getItem(PENDING_INVITATION_TOKEN_KEY);
    if (stored !== null) return stored;
  } catch {
    /* fall through to the in-memory copy */
  }
  return memoryToken;
}

export function storePendingInvitationToken(token: string): void {
  memoryToken = token; // always kept in memory as a read-through fallback
  try {
    sessionStorage.setItem(PENDING_INVITATION_TOKEN_KEY, token);
  } catch {
    /* storage unavailable — the in-memory copy above carries the token */
  }
}

export function clearPendingInvitationToken(): void {
  memoryToken = null;
  try {
    sessionStorage.removeItem(PENDING_INVITATION_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}
