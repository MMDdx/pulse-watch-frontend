import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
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
import { useOrganization } from "@/context/OrganizationContext";
import {
  createMonitorSchema,
  updateMonitorSchema,
  type CreateMonitorFormData,
  type CreateMonitorFormInput,
  type UpdateMonitorFormData,
  type UpdateMonitorFormInput,
} from "../schemas/monitor-schemas";
import { createMonitor, updateMonitor } from "../api/monitors-api";
import type { Monitor } from "@/types/api";

interface CreateProps {
  organizationId: string;
  onCreated: (monitor: Monitor) => void;
}

export function CreateMonitorDialog({ organizationId, onCreated }: CreateProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateMonitorFormInput, unknown, CreateMonitorFormData>({
    resolver: zodResolver(createMonitorSchema),
    defaultValues: { name: "", url: "", intervalSeconds: 60, timeoutSeconds: 10 },
  });

  useEffect(() => {
    reset({ name: "", url: "", intervalSeconds: 60, timeoutSeconds: 10 });
  }, [reset]);

  const mutation = useMutation({
    mutationFn: (values: CreateMonitorFormData) => createMonitor(organizationId, values),
    onSuccess: (monitor) => {
      toast.success(`Monitor “${monitor.name}” created (PAUSED — resume to start checking)`);
      onCreated(monitor);
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  return (
    <DialogContent className="max-w-md">
      <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
        <DialogHeader>
          <DialogTitle>Create monitor</DialogTitle>
          <DialogDescription>HTTP monitor performing GET requests against the URL below.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="create-monitor-name">Name</Label>
            <Input id="create-monitor-name" placeholder="Primary API" {...register("name")} aria-invalid={!!errors.name} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="create-monitor-url">URL</Label>
            <Input
              id="create-monitor-url"
              type="url"
              placeholder="https://api.example.com/health"
              {...register("url")}
              aria-invalid={!!errors.url}
            />
            {errors.url && <p className="text-xs text-destructive">{errors.url.message}</p>}
            <p className="text-[11px] text-faint-foreground">Full URL including http(s):// protocol.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="create-monitor-interval">Interval (seconds)</Label>
              <Input
                id="create-monitor-interval"
                type="number"
                min={5}
                {...register("intervalSeconds")}
                aria-invalid={!!errors.intervalSeconds}
              />
              {errors.intervalSeconds && (
                <p className="text-xs text-destructive">{errors.intervalSeconds.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="create-monitor-timeout">Timeout (seconds)</Label>
              <Input
                id="create-monitor-timeout"
                type="number"
                min={1}
                max={600}
                {...register("timeoutSeconds")}
                aria-invalid={!!errors.timeoutSeconds}
              />
              {errors.timeoutSeconds && (
                <p className="text-xs text-destructive">{errors.timeoutSeconds.message}</p>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="submit" loading={mutation.isPending}>
            Create monitor
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

interface EditProps {
  organizationId: string;
  monitor: Monitor | null;
  onUpdated: () => void;
}

export function EditMonitorDialog({ organizationId, monitor, onUpdated }: EditProps) {
  const { demoteRole } = useOrganization();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateMonitorFormInput, unknown, UpdateMonitorFormData>({
    resolver: zodResolver(updateMonitorSchema),
  });

  useEffect(() => {
    if (monitor) {
      reset({
        name: monitor.name,
        intervalSeconds: monitor.intervalSeconds,
        timeoutSeconds: monitor.timeoutSeconds,
      });
    }
  }, [monitor, reset]);

  const mutation = useMutation({
    mutationFn: (values: UpdateMonitorFormData) => updateMonitor(organizationId, monitor!.id, values),
    onSuccess: () => {
      toast.success("Monitor updated");
      onUpdated();
    },
    onError: (error) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) demoteRole();
      toast.error(apiErrorMessage(error));
    },
  });

  // URL is intentionally not editable: UpdateMonitorDto only accepts
  // name/intervalSeconds/timeoutSeconds.
  return (
    <Dialog open={!!monitor} onOpenChange={(open) => !open && onUpdated()}>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
          <DialogHeader>
            <DialogTitle>Edit monitor</DialogTitle>
            <DialogDescription>The URL cannot be changed after creation (backend constraint).</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-monitor-name">Name</Label>
              <Input id="edit-monitor-name" {...register("name")} aria-invalid={!!errors.name} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>URL</Label>
              <Input value={monitor?.url ?? ""} disabled readOnly />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-monitor-interval">Interval (seconds)</Label>
                <Input
                  id="edit-monitor-interval"
                  type="number"
                  min={5}
                  {...register("intervalSeconds")}
                  aria-invalid={!!errors.intervalSeconds}
                />
                {errors.intervalSeconds && (
                  <p className="text-xs text-destructive">{errors.intervalSeconds.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-monitor-timeout">Timeout (seconds)</Label>
                <Input
                  id="edit-monitor-timeout"
                  type="number"
                  min={1}
                  max={600}
                  {...register("timeoutSeconds")}
                  aria-invalid={!!errors.timeoutSeconds}
                />
                {errors.timeoutSeconds && (
                  <p className="text-xs text-destructive">{errors.timeoutSeconds.message}</p>
                )}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onUpdated()}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
