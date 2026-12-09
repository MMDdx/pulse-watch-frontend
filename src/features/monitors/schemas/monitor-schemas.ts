import { z } from "zod";

const urlField = z
  .string()
  .min(1, "URL is required")
  .regex(/^https?:\/\/.+/i, "Enter a full http(s) URL including protocol");

const intervalField = z.coerce
  .number({ message: "Interval must be a number" })
  .int("Interval must be a whole number of seconds")
  .min(5, "Interval must be at least 5 seconds")
  .max(86_400, "Interval is unreasonably large");

const timeoutField = z.coerce
  .number({ message: "Timeout must be a number" })
  .int("Timeout must be a whole number of seconds")
  .min(1, "Timeout must be at least 1 second")
  .max(600, "Timeout must be at most 600 seconds");

export const createMonitorSchema = z.object({
  name: z.string().min(1, "Monitor name is required").max(100, "Name is too long"),
  url: urlField,
  intervalSeconds: intervalField,
  timeoutSeconds: timeoutField,
});
export type CreateMonitorFormData = z.output<typeof createMonitorSchema>;
/** Raw form input (values from <input> are strings before coercion). */
export type CreateMonitorFormInput = z.input<typeof createMonitorSchema>;

export const updateMonitorSchema = z.object({
  name: z.string().min(1, "Monitor name is required").max(100, "Name is too long"),
  intervalSeconds: intervalField,
  timeoutSeconds: timeoutField,
});
export type UpdateMonitorFormData = z.output<typeof updateMonitorSchema>;
export type UpdateMonitorFormInput = z.input<typeof updateMonitorSchema>;
