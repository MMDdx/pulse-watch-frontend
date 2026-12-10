import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { formatDistanceToNowStrict } from "date-fns";
import { Info, Plus, Trash2, UserRound } from "lucide-react";
import { useOrganization } from "@/context/OrganizationContext";
import { addMember, removeMember, listMembers, isNotFound } from "../api/members-api";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage, getStoredToken } from "@/lib/api-client";
import type { OrganizationMemberEntry } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader, RoleBadge, ErrorState, ConfirmDialog } from "@/components/shared";

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const addMemberSchema = z.object({
  memberId: z
    .string()
    .min(1, "User ID is required")
    .regex(uuidRegex, "Enter a valid user UUID (the member's user ID)"),
  role: z.enum(["OWNER", "ADMIN", "MEMBER"]),
});
type AddMemberFormData = z.infer<typeof addMemberSchema>;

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
  const { isAdmin, roleResolved, role: myRole, demoteRole } = useOrganization();
  const queryClient = useQueryClient();
  const [memberToRemove, setMemberToRemove] = useState<string | null>(null);

  const myUserId = decodeSubFromToken();

  // Authoritative member list from the backend. A 404 means this deployment
  // predates GET /organization/:id/members — surfaced as a backend
  // compatibility error, not silently replaced by local data.
  const membersQuery = useQuery({
    queryKey: queryKeys.members(organizationId),
    queryFn: () => listMembers(organizationId),
    enabled: organizationId !== "",
    retry: (failureCount, error) => !isNotFound(error) && failureCount < 2,
  });

  const members: OrganizationMemberEntry[] = membersQuery.data ?? [];

  const invalidateMembers = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.members(organizationId) });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<AddMemberFormData>({
    resolver: zodResolver(addMemberSchema),
    defaultValues: { memberId: "", role: "MEMBER" },
  });
  const selectedRole = watch("role");

  const addMutation = useMutation({
    mutationFn: (values: AddMemberFormData) => addMember(organizationId, values),
    onSuccess: () => {
      toast.success("Member added to the organization");
      reset({ memberId: "", role: "MEMBER" });
      invalidateMembers();
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
    },
  });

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
    removeMutation.mutate(memberToRemove, {
      onSuccess: () => {
        toast.success("Member removed from the organization");
        setMemberToRemove(null);
        invalidateMembers();
      },
    });
  };

  const canAddMembers =
    myRole === "OWNER" || (myRole === "ADMIN" && selectedRole === "MEMBER");

  return (
    <div>
      <PageHeader
        title="Members"
        description="People with access to this organization and their roles."
      />

      {membersQuery.isError && isNotFound(membersQuery.error) && (
        <Card className="mb-6 border-warning/40">
          <CardContent className="flex items-start gap-3 p-5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">Backend update required</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                This deployment does not expose the member list ({" "}
                <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">
                  GET /organization/:id/members
                </code>{" "}
                answers 404). Redeploy the latest backend, then reload this page.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {membersQuery.isError && !isNotFound(membersQuery.error) && (
        <Card className="mb-6">
          <CardContent className="p-5">
            <ErrorState error={membersQuery.error} onRetry={invalidateMembers} />
          </CardContent>
        </Card>
      )}

      {membersQuery.isSuccess && isAdmin && (
        <Card className="mb-6">
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Add member</h2>
            </div>
            <form
              className="flex flex-col gap-3 lg:flex-row lg:items-end"
              onSubmit={handleSubmit((values) => addMutation.mutate(values))}
              noValidate
            >
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="member-id">User ID (UUID)</Label>
                <Input
                  id="member-id"
                  placeholder="e.g. 3f2c…—the user's ID after they register"
                  aria-invalid={!!errors.memberId}
                  {...register("memberId")}
                />
                {errors.memberId && (
                  <p className="text-xs text-destructive">{errors.memberId.message}</p>
                )}
                <p className="text-[11px] text-faint-foreground">
                  The backend adds members by user ID, not email. The user must already have a
                  Pulsewatch account.
                </p>
              </div>
              <div className="w-full space-y-1.5 lg:w-44">
                <Label htmlFor="member-role">Role</Label>
                <Select
                  value={selectedRole}
                  onValueChange={(value) => setValue("role", value as AddMemberFormData["role"])}
                >
                  <SelectTrigger id="member-role" aria-label="Role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MEMBER">MEMBER — view only</SelectItem>
                    <SelectItem value="ADMIN">ADMIN — manage</SelectItem>
                    <SelectItem value="OWNER">OWNER — full control</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-faint-foreground">ADMINs may only add MEMBERs.</p>
              </div>
              <Button type="submit" loading={addMutation.isPending} disabled={!canAddMembers}>
                Add member
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          {membersQuery.isLoading && (
            <div className="space-y-3 p-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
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
                  {isAdmin && member.userId !== myUserId && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10"
                      aria-label={`Remove member ${member.email}`}
                      onClick={() => setMemberToRemove(member.userId)}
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

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/5 px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Role notes: ADMINs can only add or remove MEMBERs; the last OWNER cannot be removed;
          MEMBERs have read-only access (no monitor or member management).{" "}
          {roleResolved
            ? myRole
              ? `Your role in this organization is ${myRole}${isAdmin ? " — management actions are shown" : " — read-only access"}.`
              : "Your role could not be confirmed, so management actions are hidden."
            : "Confirming your role in this organization…"}
        </p>
      </div>

      <ConfirmDialog
        open={memberToRemove !== null}
        onOpenChange={(open) => !open && setMemberToRemove(null)}
        title="Remove member"
        description="Remove this member from the organization? They will lose all access to it."
        confirmLabel="Remove member"
        destructive
        loading={removeMutation.isPending}
        onConfirm={onConfirmRemove}
      />
    </div>
  );
}
