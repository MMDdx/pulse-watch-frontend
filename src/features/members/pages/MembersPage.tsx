import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatDistanceToNowStrict } from "date-fns";
import { Info, Trash2, UserRound } from "lucide-react";
import { useOrganization } from "@/context/OrganizationContext";
import { removeMember, listMembers } from "../api/members-api";
import { InvitationsSection } from "@/features/organizations/components/InvitationsSection";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage, getStoredToken } from "@/lib/api-client";
import type { OrganizationMemberEntry } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, RoleBadge, ErrorState, ConfirmDialog } from "@/components/shared";

function decodeSubFromToken(): string | null {
  const token = getStoredToken();
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")));
    return (payload as { sub?: string }).sub ?? null;
  } catch {
    return null;
  }
}

export default function MembersPage() {
  const { organizationId = "" } = useParams<{ organizationId: string }>();
  const { isAdmin, role: myRole, roleResolved, demoteRole } = useOrganization();
  const queryClient = useQueryClient();
  const [memberToRemove, setMemberToRemove] = useState<OrganizationMemberEntry | null>(null);

  const myUserId = decodeSubFromToken();

  // Real member list from GET /organization/:id/members.
  const membersQuery = useQuery({
    queryKey: queryKeys.members(organizationId),
    queryFn: () => listMembers(organizationId),
    enabled: organizationId !== "",
  });

  const members = membersQuery.data ?? [];

  const invalidateMembers = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.members(organizationId) });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) =>
      removeMember(organizationId, memberId).then(() => undefined),
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
      setMemberToRemove(null);
    },
  });

  const onConfirmRemove = () => {
    if (!memberToRemove) return;
    removeMutation.mutate(memberToRemove.userId, {
      onSuccess: () => {
        toast.success("Member removed from the organization");
        setMemberToRemove(null);
        invalidateMembers();
      },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Members"
        description="People with access to this organization, their roles, and pending email invitations."
      />

      {/* Current members */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-semibold">Current members</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {membersQuery.isLoading && (
            <div className="space-y-3 p-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}

          {membersQuery.isError && !membersQuery.isLoading && (
            <div className="p-5">
              <ErrorState error={membersQuery.error} onRetry={invalidateMembers} />
            </div>
          )}

          {membersQuery.isSuccess && members.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <UserRound className="h-8 w-8 text-faint-foreground" />
              <h3 className="text-sm font-semibold">No members</h3>
              <p className="max-w-sm text-sm text-muted-foreground">
                This organization has no members yet.
              </p>
            </div>
          )}

          {members.length > 0 && (
            <div className="divide-y divide-border">
              {members.map((member) => (
                <div key={member.userId} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-3 text-muted-foreground">
                    <UserRound className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{member.email}</p>
                    <p className="text-[11px] text-faint-foreground">
                      {member.userId === myUserId
                        ? "You · current session"
                        : `member since ${formatDistanceToNowStrict(new Date(member.joinedAt), { addSuffix: true })}`}
                    </p>
                  </div>
                  <RoleBadge role={member.role} />
                  {/* Mirrors the backend guard and requires the server-confirmed
                   * role: OWNER may remove anyone (except themselves / the last
                   * owner — server-enforced); ADMIN may only remove regular
                   * MEMBERs. roleResolved gates a stale cached OWNER/ADMIN
                   * localStorage hint from flashing privileged buttons before
                   * the backend confirms the current role. */}
                  {roleResolved &&
                    (myRole === "OWNER" || (myRole === "ADMIN" && member.role === "MEMBER")) &&
                    member.userId !== myUserId && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10"
                      aria-label={`Remove member ${member.email}`}
                      onClick={() => setMemberToRemove(member)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Email invitations — OWNER/ADMIN only (section renders null for MEMBERs). */}
      <InvitationsSection organizationId={organizationId} />

      <div className="flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/5 px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Members are added by email invitation: enter an address, choose a role, and Pulsewatch
          emails a join link that expires after 7 days. OWNERs may invite ADMINs and MEMBERs and
          revoke any invitation; ADMINs may only invite and revoke MEMBERs; MEMBERs cannot send
          invitations.{" "}
          {myRole && roleResolved
            ? `Your role in this organization is ${myRole}${isAdmin ? " — management actions are shown" : " — read-only access"}.`
            : "Your role in this organization is being verified."}
        </p>
      </div>

      <ConfirmDialog
        open={memberToRemove !== null}
        onOpenChange={(open) => !open && setMemberToRemove(null)}
        title="Remove member"
        description={
          memberToRemove
            ? `Remove ${memberToRemove.email} from the organization? They will lose all access to it.`
            : "Remove this member from the organization? They will lose all access to it."
        }
        confirmLabel="Remove member"
        destructive
        loading={removeMutation.isPending}
        onConfirm={onConfirmRemove}
      />
    </div>
  );
}
