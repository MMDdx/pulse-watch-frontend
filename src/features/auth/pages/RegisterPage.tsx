import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AuthLayout } from "../components/AuthLayout";
import { PasswordInput } from "../components/PasswordInput";
import { registerSchema, type RegisterFormData } from "../schemas/auth-schemas";
import { register as registerUser, login } from "../api/auth-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorMessage } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import { readPendingInvitationToken } from "@/features/organizations/lib/pending-invitation-token";

export default function RegisterPage() {
  const { login: onLogin } = useAuth();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });

  const mutation = useMutation({
    mutationFn: registerUser,
    onSuccess: async (_data, variables) => {
      toast.success("Account created — signing you in…");
      // Auto sign-in right after successful registration.
      try {
        const loginResponse = await login({
          email: variables.email,
          password: variables.password,
        });
        onLogin(loginResponse.accessToken);
        // A pending invitation token survives registration — go straight
        // back to the acceptance page to complete the flow.
        navigate(readPendingInvitationToken() ? "/accept-invitation" : "/app", { replace: true });
      } catch (error) {
        toast.error(apiErrorMessage(error));
        navigate("/login", { replace: true });
      }
    },
    onError: (error) => {
      toast.error(apiErrorMessage(error));
      setError("root", { message: apiErrorMessage(error) });
    },
  });

  return (
    <AuthLayout>
      <form
        className="space-y-4 rounded-xl border border-border bg-surface p-6 shadow-lg"
        onSubmit={handleSubmit((values) => mutation.mutate(values))}
        noValidate
      >
        <div className="space-y-1.5">
          <Label htmlFor="register-email">Email</Label>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            aria-invalid={!!errors.email}
            {...register("email")}
          />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-password">Password</Label>
          <PasswordInput
            id="register-password"
            autoComplete="new-password"
            placeholder="Choose a strong password"
            hasError={!!errors.password}
            {...register("password")}
          />
          {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-confirm">Confirm password</Label>
          <PasswordInput
            id="register-confirm"
            autoComplete="new-password"
            placeholder="Repeat your password"
            hasError={!!errors.confirmPassword}
            {...register("confirmPassword")}
          />
          {errors.confirmPassword && (
            <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
          )}
        </div>

        {errors.root && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errors.root.message}
          </p>
        )}

        <Button type="submit" className="w-full" loading={isSubmitting || mutation.isPending}>
          Create account
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          Already registered?{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in instead
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
