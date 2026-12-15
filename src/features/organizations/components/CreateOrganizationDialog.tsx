import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorMessage } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-client";
import { useOrganization } from "@/context/OrganizationContext";
import { createOrganization } from "../api/organizations-api";
import type { Organization } from "@/types/api";
import {
  createOrganizationSchema,
  type CreateOrganizationFormData,
} from "../schemas/organization-schemas";

interface CreateOrganizationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Create organization dialog — shared by the organization switcher (header,
 * always reachable including on the dashboard of a single-organization user)
 * and the organization-selection page. Reuses the same createOrganization()
 * API function and the same Zod rules as the selection page's inline form.
 */
export function CreateOrganizationDialog({ open, onOpenChange }: CreateOrganizationDialogProps) {
  const queryClient = useQueryClient();
  const { selectOrganization } = useOrganization();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateOrganizationFormData>({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: { name: "" },
  });

  useEffect(() => {
    if (open) reset({ name: "" });
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: createOrganization,
    onSuccess: (org) => {
      toast.success(`Organization “${org.name}” created`);
      // The switcher and the selection page both read this list; updating it
      // in place keeps the new org immediately available without a refetch
      // round-trip (a matching invalidate is included for other consumers).
      queryClient.setQueryData<Organization[]>(queryKeys.organizations, (prev) =>
        prev ? [...prev, org] : [org],
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
      selectOrganization(org.id);
      onOpenChange(false);
      navigate(`/app/${org.id}/dashboard`);
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
          <DialogHeader>
            <DialogTitle>Create organization</DialogTitle>
            <DialogDescription>The creator becomes the OWNER of the organization.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="create-organization-name">Organization name</Label>
              <Input
                id="create-organization-name"
                placeholder="Acme Corp"
                maxLength={20}
                {...register("name")}
                aria-invalid={!!errors.name}
              />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
              <p className="text-[11px] text-faint-foreground">3–20 characters.</p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Create organization
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
