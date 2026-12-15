import { z } from "zod";

/**
 * Shared organization-name validation — mirrors the backend's
 * createOrganizationDto (3–20 characters, required). Used by both the
 * organization-selection page form and the switcher's create dialog so the
 * two never drift apart.
 */
export const createOrganizationSchema = z.object({
  name: z
    .string()
    .min(1, "Organization name is required")
    .min(3, "Name must be at least 3 characters")
    .max(20, "Name must be at most 20 characters"),
});
export type CreateOrganizationFormData = z.infer<typeof createOrganizationSchema>;
