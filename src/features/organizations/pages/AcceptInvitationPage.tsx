import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LogIn, MailCheck, UserPlus } from "lucide-react";
import { acceptInvitation } from "@/features/organizations/api/invitations-api";
import {
  readPendingInvitationToken,
  storePendingInvitationToken,
  clearPendingInvitationToken,
} from "@/features/organizations/lib/pending-invitation-token";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import type { AcceptInvitationResponse } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** Map a backend error status to a user-facing outcome kind. */
function classifyAcceptanceError(error: unknown): {
  kind: "invalid" | "unavailable" | "mismatch" | "conflict" | "rate" | "server";
  message: string;
} {
  const status = (error as { response?: { status?: number } })?.response?.status;
  const message = apiErrorMessage(error);
  switch (status) {
    case 400:
      return { kind: "invalid", message: "This invitation link is invalid." };
    case 401:
      // Handled by the auth layer; shown if it leaks here.
      return { kind: "mismatch", message: "Please sign in to accept this invitation." };
    case 403:
      return {
        kind: "mismatch",
        message:
          message ||
          "This invitation was sent to a different email address than the one you are signed in with.",
      };
    case 404:
      return { kind: "unavailable", message: message || "This invitation is no longer available." };
    case 429:
      return {
        kind: "rate",
        message: "Too many attempts — please wait a moment and try again.",
      };
    default:
      if (status && status >= 500) {
        return {
          kind: "server",
          message: "Pulsewatch couldn't process the invitation. Please try again shortly.",
        };
      }
      // 409 and anything else with a backend message (expired / revoked /
      // already accepted / already a member) — show the backend's wording.
      return { kind: "conflict", message };
  }
}

export default function AcceptInvitationPage() {
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // Token capture state machine:
  // - "capturing" while reading ?token=… and clearing the URL
  // - "missing" when no token is present (invalid link)
  // - "ready" once the token is safely stored in sessionStorage
  const [captureState, setCaptureState] = useState<"capturing" | "missing" | "ready">("capturing");
  const tokenCapturedRef = useRef(false);

  // One-time capture: read ?token=, store it in sessionStorage, strip it
  // from the URL with a replace navigation. Never logged.
  useEffect(() => {
    if (tokenCapturedRef.current) return;
    tokenCapturedRef.current = true;
    const token = searchParams.get("token");
    if (token && token.trim() !== "") {
      storePendingInvitationToken(token.trim());
      setCaptureState("ready");
      // Remove the token from the visible URL (replace, not push).
      setSearchParams({}, { replace: true });
    } else {
      // A reload mid-flow: recover the token from sessionStorage.
      if (readPendingInvitationToken()) {
        setCaptureState("ready");
      } else {
        setCaptureState("missing");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const acceptMutation = useMutation({
    mutationFn: (token: string) => acceptInvitation(token),
    onSuccess: (result: AcceptInvitationResponse) => {
      clearPendingInvitationToken();
      toast.success("Invitation accepted — welcome to the organization");
      // Refresh everything org-related: list, current org, members.
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
      void queryClient.invalidateQueries({ queryKey: queryKeys.organization(result.organization.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.members(result.organization.id) });
      navigate(`/app/${result.organization.id}/dashboard`, { replace: true });
    },
  });

  // ------------------------- render -------------------------

  const shell = (children: React.ReactNode) => (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 px-6 py-12">
      <div className="text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Pulsewatch</p>
        <p className="mt-1 text-xs text-muted-foreground">Know when your APIs stop beating.</p>
      </div>
      <Card className="w-full">
        <CardContent className="p-6">{children}</CardContent>
      </Card>
    </div>
  );

  if (captureState === "capturing") {
    return shell(
      <p className="text-center text-sm text-muted-foreground">Checking your invitation…</p>,
    );
  }

  if (captureState === "missing") {
    return shell(
      <div className="space-y-3 text-center">
        <h1 className="text-base font-bold">Invalid invitation link</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          This invitation link is missing its token. Ask your organization owner to send you a
          fresh invitation email.
        </p>
        <Link to="/">
          <Button variant="outline" size="sm">Back to Pulsewatch</Button>
        </Link>
      </div>,
    );
  }

  // Unauthenticated: the backend requires a signed-in user to accept. The
  // token stays in sessionStorage through login/registration.
  if (isAuthenticated === false) {
    return shell(
      <div className="space-y-4 text-center">
        <h1 className="text-base font-bold">You're invited to join Pulsewatch.</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Sign in or create an account using the invited email address to accept. Your invitation
          will be waiting after you log in.
        </p>
        <div className="flex flex-col gap-2">
          <Link to="/login">
            <Button>
              <LogIn className="h-4 w-4" /> Sign in
            </Button>
          </Link>
          <Link to="/register">
            <Button variant="outline">
              <UserPlus className="h-4 w-4" /> Create account
            </Button>
          </Link>
        </div>
      </div>,
    );
  }

  // isAuthenticated === null (first token check) — brief loading.
  if (isAuthenticated === null) {
    return shell(
      <p className="text-center text-sm text-muted-foreground">Checking your invitation…</p>,
    );
  }

  // Authenticated: offer the acceptance action.
  const error = acceptMutation.error
    ? classifyAcceptanceError(acceptMutation.error)
    : null;

  const mismatchOrSpecial =
    error && (error.kind === "mismatch" || error.kind === "unavailable" || error.kind === "invalid");

  if (mismatchOrSpecial) {
    return shell(
      <div className="space-y-4 text-center">
        <h1 className="text-base font-bold">
          {error.kind === "mismatch" ? "Wrong account" : "Invitation unavailable"}
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{error.message}</p>
        {error.kind === "mismatch" && (
          <p className="text-xs text-faint-foreground">
            Sign out and sign in with the email address the invitation was sent to, then open the
            invitation link again.
          </p>
        )}
        <div className="flex flex-col gap-2">
          {error.kind === "mismatch" && (
            // The visitor is still authenticated, so /login is wrapped by
            // RedirectIfAuthed and would bounce them to /app. Log out first,
            // then navigate — the pending token lives in sessionStorage and
            // survives, so login can route them back to finish acceptance.
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                logout();
                navigate("/login");
              }}
            >
              Use a different account
            </Button>
          )}
          <Link to="/">
            <Button variant="outline" size="sm">Back to Pulsewatch</Button>
          </Link>
        </div>
      </div>,
    );
  }

  return shell(
    <div className="space-y-4 text-center">
      <h1 className="text-base font-bold">You're about to join an organization.</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Accepting will add your account to the organization that invited you. You'll be taken
        straight to its dashboard.
      </p>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error.message}
        </p>
      )}

      <Button
        onClick={() => {
          const token = readPendingInvitationToken();
          if (token) acceptMutation.mutate(token);
        }}
        loading={acceptMutation.isPending}
        disabled={!readPendingInvitationToken()}
      >
        <MailCheck className="h-4 w-4" /> Accept Invitation
      </Button>
      <p className="text-[11px] text-faint-foreground">
        The accepting account's email must match the invited email address.
      </p>
    </div>,
  );
}
