import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Building2, Plus, Activity, ArrowRight } from "lucide-react";
import { getOrganizations, createOrganization } from "../api/organizations-api";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage } from "@/lib/api-client";
import type { Organization } from "@/types/api";
import { useOrganization } from "@/context/OrganizationContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingState, ErrorState, EmptyState, PageHeader } from "@/components/shared";

const createOrgSchema = z.object({
  name: z
    .string()
    .min(1, "Organization name is required")
    .min(3, "Name must be at least 3 characters")
    .max(20, "Name must be at most 20 characters"),
});
type CreateOrgFormData = z.infer<typeof createOrgSchema>;

export default function OrganizationSelectPage() {
  const { data: organizations, isLoading, error, refetch } = useQuery<Organization[]>({
    queryKey: queryKeys.organizations,
    queryFn: getOrganizations,
  });

  const navigate = useNavigate();
  const { selectOrganization } = useOrganization();

  // Single organization? Jump straight into its dashboard.
  useEffect(() => {
    if (organizations && organizations.length === 1) {
      const only = organizations[0];
      if (only) {
        selectOrganization(only.id);
        navigate(`/app/${only.id}/dashboard`, { replace: true });
      }
    }
  }, [organizations, navigate, selectOrganization]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateOrgFormData>({
    resolver: zodResolver(createOrgSchema),
    defaultValues: { name: "" },
  });

  const createMutation = useMutation({
    mutationFn: createOrganization,
    onSuccess: (org) => {
      toast.success(`Organization “${org.name}” created`);
      reset();
      void refetch();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10">
      <div className="mb-8 flex flex-col items-center gap-1.5 text-center md:hidden">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/15 text-primary">
          <Activity className="h-5 w-5" />
        </span>
        <h1 className="text-xl font-bold">Pulsewatch</h1>
      </div>

      <PageHeader
        title="Your organizations"
        description="Select an organization to open its dashboard, or create a new one."
      />

      {isLoading && <LoadingState rows={3} />}
      {error && !isLoading && <ErrorState error={error} onRetry={() => refetch()} />}

      {organizations && organizations.length === 0 && (
        <EmptyState
          icon={Building2}
          title="No organizations yet"
          description="Create your first organization with the form below. You'll become its OWNER."
        />
      )}

      {organizations && organizations.length > 1 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {organizations.map((org) => (
            <Card key={org.id} className="group transition-colors hover:border-primary/50">
              <CardContent className="p-5">
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={() => {
                    selectOrganization(org.id);
                    navigate(`/app/${org.id}/dashboard`);
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/12 text-sm font-bold text-primary">
                        {org.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold" title={org.name}>
                          {org.name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground" title={org.slug}>
                          {org.slug}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-faint-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                </button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {(organizations?.length ?? 0) > 1 && (
        <div className="my-8 flex items-center gap-3" aria-hidden="true">
          <div className="h-px flex-1 bg-border" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-faint-foreground">
            or create a new one
          </span>
          <div className="h-px flex-1 bg-border" />
        </div>
      )}

      <Card>
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <Plus className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">
              {organizations && organizations.length > 0 ? "Create another organization" : "Create your first organization"}
            </h2>
          </div>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={handleSubmit((values) => createMutation.mutate(values))}
            noValidate
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="org-name">Organization name</Label>
              <Input
                id="org-name"
                placeholder="Acme Corp"
                maxLength={20}
                aria-invalid={!!errors.name}
                {...register("name")}
              />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
              <p className="text-[11px] text-faint-foreground">
                3–20 characters. You become the OWNER.
              </p>
            </div>
            <Button type="submit" loading={createMutation.isPending}>
              Create organization
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
