import { z } from "zod";

/**
 * Invitation form validation. The backend trims + lowercases the email
 * (class-transformer @Transform) — the client normalizes the same way so
 * validation and duplicate errors match the server.
 */
export const inviteMemberSchema = z.object({
  email: z
    .string()
    .min(1, "Email is required")
    .transform((value) => value.trim().toLowerCase())
    .pipe(z.string().email("Enter a valid email address")),
  /** MEMBER or ADMIN (OWNER can never be invited). */
  role: z.enum(["MEMBER", "ADMIN"]),
});
export type InviteMemberFormData = z.infer<typeof inviteMemberSchema>;
