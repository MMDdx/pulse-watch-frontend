import { getStoredToken } from "@/lib/api-client";

/**
 * Claims this app's own backend puts in its access tokens
 * (auth.service.ts signs { sub, email }). Reading the claims from the
 * already-stored token needs no extra API call and no new backend
 * contract — the email here is exactly what the backend authenticated.
 */
export interface CurrentUserClaims {
  sub: string;
  email: string;
}

/** Decode the current session's JWT claims; null when signed out or malformed. */
export function decodeCurrentUserClaims(): CurrentUserClaims | null {
  const token = getStoredToken();
  if (!token) return null;
  try {
    const payload = JSON.parse(
      atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { sub?: string; email?: string };
    if (!payload.sub || !payload.email) return null;
    return { sub: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}
