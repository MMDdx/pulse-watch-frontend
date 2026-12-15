import { z } from "zod";

/**
 * Manual incident creation — mirrors the backend CreateIncidentDto
 * (POST /incident/:organizationId, admin-only):
 *   { title: string, monitorId: UUID }
 * The service validates the monitor belongs to the organization and
 * creates the incident with status OPEN and startedAt = now.
 */
export const createIncidentSchema = z.object({
  title: z
    .string()
    .min(1, "Incident title is required")
    .max(200, "Title is too long (max 200 characters)"),
  monitorId: z.string().min(1, "Select a monitor"),
});
export type CreateIncidentFormData = z.output<typeof createIncidentSchema>;
