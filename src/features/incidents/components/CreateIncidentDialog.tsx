import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { apiErrorMessage } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-client";
import { getMonitors } from "@/features/monitors/api/monitors-api";
import { createIncident } from "../api/incidents-api";
import { createIncidentSchema, type CreateIncidentFormData } from "../schemas/incident-schemas";

interface CreateIncidentDialogProps {
  organizationId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Manual incident creation (POST /incident/:organizationId — admin-only on
 * the backend). The monitoring worker opens incidents automatically after
 * repeated failures; this dialog exists for operators to record an incident
 * the worker cannot observe (e.g. a provider-side outage reported by email).
 * Visibility of the trigger is gated by the page on the server-resolved
 * admin role; the backend remains the authority on submission.
 */
export function CreateIncidentDialog({
  organizationId,
  open,
  onOpenChange,
}: CreateIncidentDialogProps) {
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<CreateIncidentFormData>({
    resolver: zodResolver(createIncidentSchema),
    defaultValues: { title: "", monitorId: "" },
  });

  // Monitor options: the organization's own monitors (the backend rejects a
  // monitorId from another organization with 404). Fetch while the dialog is
  // open so an empty org is described accurately instead of guessing.
  const [loadedOnce, setLoadedOnce] = useState(false);
  useEffect(() => {
    if (open) setLoadedOnce(true);
  }, [open]);
  const monitorsQuery = useQuery({
    queryKey: queryKeys.monitors(organizationId),
    queryFn: () => getMonitors(organizationId),
    enabled: loadedOnce && organizationId !== "",
  });

  useEffect(() => {
    if (open) reset({ title: "", monitorId: "" });
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: CreateIncidentFormData) =>
      createIncident(organizationId, { title: values.title, monitorId: values.monitorId }),
    onSuccess: (incident) => {
      toast.success(`Incident “${incident.title}” created (OPEN)`);
      // The list and the dashboard counters both derive from incidents.
      void queryClient.invalidateQueries({ queryKey: queryKeys.incidents(organizationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(organizationId) });
      onOpenChange(false);
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
          <DialogHeader>
            <DialogTitle>Create incident</DialogTitle>
            <DialogDescription>
              Record a manual incident against one of this organization's monitors. It is
              created as OPEN with the current time as start.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="create-incident-title">Title</Label>
              <Input
                id="create-incident-title"
                placeholder="Provider outage reported by vendor"
                {...register("title")}
                aria-invalid={!!errors.title}
              />
              {errors.title && (
                <p className="text-xs text-destructive">{errors.title.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="create-incident-monitor">Monitor</Label>
              {monitorsQuery.isLoading && <Skeleton className="h-9 w-full" />}
              {monitorsQuery.isError && (
                <p className="text-xs text-destructive">
                  Failed to load monitors: {apiErrorMessage(monitorsQuery.error)}
                </p>
              )}
              {monitorsQuery.data && (
                <>
                  <Controller
                    control={control}
                    name="monitorId"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="create-incident-monitor" className="w-full" aria-invalid={!!errors.monitorId}>
                          <SelectValue placeholder={monitorsQuery.data.length === 0 ? "No monitors yet" : "Select a monitor"} />
                        </SelectTrigger>
                        <SelectContent>
                          {monitorsQuery.data.map((monitor) => (
                            <SelectItem key={monitor.id} value={monitor.id}>
                              {monitor.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {monitorsQuery.data.length === 0 && (
                    <p className="text-[11px] text-faint-foreground">
                      Create a monitor first — an incident must be associated with one of the
                      organization's monitors.
                    </p>
                  )}
                  {monitorsQuery.data.length > 0 && errors.monitorId && (
                    <p className="text-xs text-destructive">{errors.monitorId.message}</p>
                  )}
                </>
              )}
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
            <Button
              type="submit"
              loading={mutation.isPending}
              disabled={monitorsQuery.data?.length === 0}
            >
              <AlertTriangle className="h-4 w-4" /> Create incident
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
