import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format, formatDistanceToNowStrict } from "date-fns";
import { Mail, RotateCw, Trash2, UserPlus } from "lucide-react";
import { createInvitation, listInvitations, revokeInvitation } from "@/features/organizations/api/invitations-api";
import { inviteMemberSchema, type InviteMemberFormData } from "@/features/organizations/schemas/invitation-schemas";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage } from "@/lib/api-client";
import { useOrganization } from "@/context/OrganizationContext";
import type { OrganizationInvitation } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ErrorState,
  InvitationStatusBadge,
  RoleBadge,
  ConfirmDialog,
} from "@/components/shared";

interface InvitationsSectionProps {
  organizationId: string;
}

/** Can the current user see the invitation list at all? (OWNER/ADMIN) */
function canViewInvitations(role: string | null): boolean {
  return role === "OWNER" || role === "ADMIN";
}

/** Roles the current user is allowed to invite. */
function allowedInvitationRoles(role: string | null): Array<"MEMBER" | "ADMIN"> {
  if (role === "OWNER") return ["MEMBER", "ADMIN"];
  if (role === "ADMIN") return ["MEMBER"];
  return [];
}

/** Can the current user revoke this invitation? OWNER: any; ADMIN: MEMBER-role only. */
function canRevoke(role: string | null, invitation: OrganizationInvitation): boolean {
  if (role === "OWNER") return true;
  if (role === "ADMIN") return invitation.role === "MEMBER";
  return false;
}

/** Can the current user reinvite (reissue) this expired/revoked invitation?
 * Same authority as a fresh invite: OWNER any; ADMIN only MEMBER-role
 * invitations — the backend 403s ADMINs re-inviting ADMINs. */
function canReinvite(role: string | null, invitation: OrganizationInvitation): boolean {
  if (role === "OWNER") return true;
  if (role === "ADMIN") return invitation.role === "MEMBER";
  return false;
}

export function InvitationsSection({ organizationId }: InvitationsSectionProps) {
  const { role, roleResolved, demoteRole } = useOrganization();
  const queryClient = useQueryClient();
  const [invitationToRevoke, setInvitationToRevoke] = useState<OrganizationInvitation | null>(null);

  // Until the server confirms the role, the section stays hidden — a cached
  // ADMIN/OWNER hint alone must not reveal management UI (issue 4).
  const canManageInvitations = roleResolved && canViewInvitations(role);

  const invitationsQuery = useQuery({
    queryKey: queryKeys.invitations(organizationId),
    queryFn: () => listInvitations(organizationId),
    enabled: organizationId !== "" && canManageInvitations,
  });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<InviteMemberFormData>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "", role: "MEMBER" },
  });
  const selectedRole = watch("role");

  const invalidateInvitations = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.invitations(organizationId) });

  const inviteMutation = useMutation({
    mutationFn: (values: InviteMemberFormData) =>
      createInvitation(organizationId, {
        email: values.email,
        role: values.role,
      }),
    onSuccess: (invitation) => {
      toast.success(`Invitation sent to ${invitation.email}`);
      reset({ email: "", role: "MEMBER" });
      invalidateInvitations();
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) => revokeInvitation(organizationId, invitationId),
    onSuccess: () => {
      toast.success("Invitation revoked");
      setInvitationToRevoke(null);
      invalidateInvitations();
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
      setInvitationToRevoke(null);
      invalidateInvitations(); // 409: state changed server-side — show it
    },
  });

  /** Reinvite an expired/revoked invitation: the backend reuses the record,
   * issues a fresh token and resets expiry via the same creation endpoint. */
  const reinviteMutation = useMutation({
    mutationFn: (invitation: OrganizationInvitation) =>
      createInvitation(organizationId, { email: invitation.email, role: invitation.role }),
    onSuccess: () => {
      toast.success("Invitation reissued");
      invalidateInvitations();
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
      invalidateInvitations();
    },
  });

  // The whole section is OWNER/ADMIN only — MEMBERs see nothing here, and
  // during role resolution nobody sees it either (no premature fetch).
  if (!canManageInvitations) return null;

  const invitations = invitationsQuery.data ?? [];
  const roleOptions = allowedInvitationRoles(role);

  return (
    <Card id="invitations">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-semibold">Invitations</CardTitle>
        <span className="text-[11px] text-faint-foreground">
          Email invitations expire after 7 days
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Invite form */}
        {roleOptions.length > 0 && (
          <form
            className="flex flex-col gap-3 lg:flex-row lg:items-end"
            onSubmit={handleSubmit((values) => inviteMutation.mutate(values))}
            noValidate
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="invite-email">Invite by email</Label>
              <Input
                id="invite-email"
                type="email"
                autoComplete="email"
                placeholder="teammate@example.com"
                aria-invalid={!!errors.email}
                {...register("email")}
              />
              {errors.email && (
                <p className="text-xs text-destructive" role="alert">
                  {errors.email.message}
                </p>
              )}
            </div>
            <div className="w-full space-y-1.5 lg:w-48">
              <Label htmlFor="invite-role">Role</Label>
              <Select
                value={selectedRole}
                onValueChange={(value) =>
                  setValue("role", value as InviteMemberFormData["role"])
                }
              >
                <SelectTrigger id="invite-role" aria-label="Invitation role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MEMBER">MEMBER — view only</SelectItem>
                  {/* Only OWNERS may invite ADMINs; OWNER is never offered. */}
                  {role === "OWNER" && <SelectItem value="ADMIN">ADMIN — manage</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" loading={inviteMutation.isPending}>
              <UserPlus className="h-4 w-4" /> Send invitation
            </Button>
          </form>
        )}

        {/* Invitation list */}
        {invitationsQuery.isLoading && (
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        )}
        {invitationsQuery.isError && !invitationsQuery.isLoading && (
          <ErrorState error={invitationsQuery.error} onRetry={invalidateInvitations} />
        )}

        {invitationsQuery.isSuccess && invitations.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No invitations yet — invite a teammate by email above.
          </p>
        )}

        {invitations.length > 0 && (
          <div className="divide-y divide-border">
            {invitations.map((invitation) => {
              const revocable = canRevoke(role, invitation) && invitation.status === "PENDING";
              const reinvitable =
                (invitation.status === "EXPIRED" || invitation.status === "REVOKED") &&
                canReinvite(role, invitation);
              return (
                <div key={invitation.id} className="flex flex-wrap items-center gap-3 py-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-3 text-muted-foreground">
                    <Mail className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{invitation.email}</p>
                    <p className="text-[11px] text-faint-foreground">
                      invited{" "}
                      {formatDistanceToNowStrict(new Date(invitation.createdAt), {
                        addSuffix: true,
                      })}
                      {invitation.invitedBy && ` by ${invitation.invitedBy.email}`} · expires{" "}
                      {format(new Date(invitation.expiresAt), "MMM d, yyyy")}
                    </p>
                  </div>
                  <RoleBadge role={invitation.role} />
                  <InvitationStatusBadge status={invitation.status} />
                  {(revocable || reinvitable) && (
                    <div className="flex gap-1">
                      {revocable && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:bg-destructive/10"
                          aria-label={`Revoke invitation for ${invitation.email}`}
                          onClick={() => setInvitationToRevoke(invitation)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                      {reinvitable && (
                        <Button
                          variant="ghost"
                          size="icon"
                          loading={reinviteMutation.isPending && reinviteMutation.variables?.id === invitation.id}
                          aria-label={`Reinvite ${invitation.email}`}
                          title="Send a fresh invitation to this email"
                          onClick={() => reinviteMutation.mutate(invitation)}
                        >
                          <RotateCw className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={invitationToRevoke !== null}
        onOpenChange={(open) => !open && setInvitationToRevoke(null)}
        title="Revoke invitation"
        description={`Are you sure you want to revoke this invitation?${
          invitationToRevoke ? ` It was sent to ${invitationToRevoke.email}.` : ""
        }`}
        confirmLabel="Revoke invitation"
        destructive
        loading={revokeMutation.isPending}
        onConfirm={() => {
          if (invitationToRevoke) revokeMutation.mutate(invitationToRevoke.id);
        }}
      />
    </Card>
  );
}
