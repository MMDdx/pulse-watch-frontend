import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AuthLayout } from "../components/AuthLayout";
import { PasswordInput } from "../components/PasswordInput";
import { loginSchema, type LoginFormData } from "../schemas/auth-schemas";
import { login } from "../api/auth-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorMessage } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import { readPendingInvitationToken } from "@/features/organizations/lib/pending-invitation-token";

export default function LoginPage() {
  const { login: onLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Redirect target: the page the user was trying to reach, or the
  // invitation acceptance page when an invitation token is pending.
  const from =
    (location.state as { from?: string } | null)?.from ??
    (readPendingInvitationToken() ? "/accept-invitation" : "/app");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (data) => {
      onLogin(data.accessToken);
      toast.success("Welcome back to Pulsewatch");
      navigate(from, { replace: true });
    },
    onError: (error) => {
      toast.error(apiErrorMessage(error));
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
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            aria-invalid={!!errors.email}
            {...register("email")}
          />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-password">Password</Label>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="••••••••"
            hasError={!!errors.password}
            {...register("password")}
          />
          {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
        </div>

        <Button type="submit" className="w-full" loading={isSubmitting || mutation.isPending}>
          Sign in
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          No account yet?{" "}
          <Link to="/register" className="font-medium text-primary hover:underline">
            Create one
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
