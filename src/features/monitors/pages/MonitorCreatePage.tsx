import { Link, useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { createMonitor } from "../api/monitors-api";
import {
  createMonitorSchema,
  type CreateMonitorFormData,
  type CreateMonitorFormInput,
} from "../schemas/monitor-schemas";
import { queryKeys } from "@/lib/query-client";
import { apiErrorMessage } from "@/lib/api-client";
import { useOrganization } from "@/context/OrganizationContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared";

export default function MonitorCreatePage() {
  const { organizationId = "" } = useParams<{ organizationId: string }>();
  const { isAdmin, demoteRole } = useOrganization();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<CreateMonitorFormInput, unknown, CreateMonitorFormData>({
    resolver: zodResolver(createMonitorSchema),
    defaultValues: { name: "", url: "", intervalSeconds: 60, timeoutSeconds: 10 },
  });

  const mutation = useMutation({
    mutationFn: (values: CreateMonitorFormData) => createMonitor(organizationId, values),
    onSuccess: (monitor) => {
      toast.success(
        `Monitor “${monitor.name}” created — it starts PAUSED. Resume it to begin scheduled checks.`,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.monitors(organizationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(organizationId) });
      navigate(`/app/${organizationId}/monitors/${monitor.id}`);
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
      // Also surface the failure inline so it survives even if toasts are
      // missed — a stuck spinner with no message was a reported bug.
      setError("root", { message: apiErrorMessage(error) });
    },
  });

  return (
    <div>
      <PageHeader
        title="New monitor"
        description="Create an HTTP monitor for this organization."
        actions={
          <Link to={`/app/${organizationId}/monitors`}>
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to monitors
            </Button>
          </Link>
        }
      />

      {!isAdmin && (
        <div className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          Your role appears to be MEMBER — the backend only allows OWNER/ADMIN to create monitors.
          This form will be rejected with 403 unless your role is higher.
        </div>
      )}

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>HTTP monitor</CardTitle>
          <CardDescription>
            Pulsewatch performs GET requests against the URL on the given interval and records
            status, response time and errors.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={handleSubmit((values) => mutation.mutate(values))}
            noValidate
          >
            <div className="space-y-1.5">
              <Label htmlFor="monitor-name">Monitor name</Label>
              <Input
                id="monitor-name"
                placeholder="Primary API"
                aria-invalid={!!errors.name}
                {...register("name")}
              />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="monitor-url">Endpoint URL</Label>
              <Input
                id="monitor-url"
                type="url"
                placeholder="https://api.example.com/health"
                aria-invalid={!!errors.url}
                {...register("url")}
              />
              {errors.url && <p className="text-xs text-destructive">{errors.url.message}</p>}
              <p className="text-[11px] text-faint-foreground">
                Full URL including protocol. The URL cannot be changed after creation.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="monitor-interval">Interval (seconds)</Label>
                <Input
                  id="monitor-interval"
                  type="number"
                  min={5}
                  aria-invalid={!!errors.intervalSeconds}
                  {...register("intervalSeconds")}
                />
                {errors.intervalSeconds && (
                  <p className="text-xs text-destructive">{errors.intervalSeconds.message}</p>
                )}
                <p className="text-[11px] text-faint-foreground">Minimum 5 seconds.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="monitor-timeout">Timeout (seconds)</Label>
                <Input
                  id="monitor-timeout"
                  type="number"
                  min={1}
                  max={600}
                  aria-invalid={!!errors.timeoutSeconds}
                  {...register("timeoutSeconds")}
                />
                {errors.timeoutSeconds && (
                  <p className="text-xs text-destructive">{errors.timeoutSeconds.message}</p>
                )}
                <p className="text-[11px] text-faint-foreground">Maximum 600 seconds.</p>
              </div>
            </div>

            <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
              New monitors start <strong>PAUSED</strong> (backend default). After creating, resume
              the monitor to schedule recurring checks.
            </p>

            {errors.root && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {errors.root.message}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  clearErrors();
                  navigate(`/app/${organizationId}/monitors`);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" loading={mutation.isPending}>
                Create monitor
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
