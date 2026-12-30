import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { AuthLayout } from "@/layouts/Layouts";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

const registerSchema = z.object({
  full_name: z.string().min(2, "Enter your full name."),
  email: z.string().email("Enter a valid email address."),
  institution: z.string().max(200).optional(),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

const forgotSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

const resetSchema = z
  .object({
    new_password: z.string().min(8, "Password must be at least 8 characters.").max(128),
    confirm_password: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await api.auth.login(values);
      setSession(res.user, res.csrf_token);
      const target =
        (location.state as { from?: string } | null)?.from ||
        (res.user.preferences?.onboarding_completed ? "/dashboard" : "/onboarding");
      navigate(target, { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to sign in.");
    }
  });

  return (
    <AuthLayout>
      <Card className="w-full max-w-md p-8">
        <h1 className="font-serif text-2xl font-semibold text-ink">Sign in to GraphMind</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Continue to your research projects and library.
        </p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {serverError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {serverError}
            </div>
          )}
          <div>
            <Label htmlFor="login-email">Email</Label>
            <Input id="login-email" type="email" autoComplete="email" {...form.register("email")} />
            {form.formState.errors.email && (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.email.message}</p>
            )}
          </div>
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">Password</Label>
              <Link to="/forgot-password" className="mb-1.5 text-xs text-accent hover:underline">
                Forgot password?
              </Link>
            </div>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              {...form.register("password")}
            />
            {form.formState.errors.password && (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.password.message}</p>
            )}
          </div>
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-ink-muted">
          New to GraphMind?{" "}
          <Link to="/register" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </p>
      </Card>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await api.auth.register({
        full_name: values.full_name,
        email: values.email,
        password: values.password,
        institution: values.institution || undefined,
      });
      setSession(res.user, res.csrf_token);
      navigate("/onboarding", { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to create account.");
    }
  });

  return (
    <AuthLayout>
      <Card className="w-full max-w-md p-8">
        <h1 className="font-serif text-2xl font-semibold text-ink">Create your workspace</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Organize scholarly literature, graphs, and evidence in one private space.
        </p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {serverError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {serverError}
            </div>
          )}
          <div>
            <Label htmlFor="reg-name">Full name</Label>
            <Input id="reg-name" autoComplete="name" {...form.register("full_name")} />
            {form.formState.errors.full_name && (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.full_name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="reg-email">Email</Label>
            <Input id="reg-email" type="email" autoComplete="email" {...form.register("email")} />
            {form.formState.errors.email && (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.email.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="reg-institution">Institution or team (optional)</Label>
            <Input id="reg-institution" {...form.register("institution")} />
          </div>
          <div>
            <Label htmlFor="reg-password">Password</Label>
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              {...form.register("password")}
            />
            {form.formState.errors.password && (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.password.message}</p>
            )}
          </div>
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Creating account…" : "Create account"}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-ink-muted">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema) });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const res = await api.auth.forgotPassword(values.email);
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Request failed.");
    }
  });

  return (
    <AuthLayout>
      <Card className="w-full max-w-md p-8">
        <h1 className="font-serif text-2xl font-semibold text-ink">Reset password</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Enter your account email to receive a reset link.
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {message && (
            <div className="rounded-md border border-teal/30 bg-teal-soft px-3 py-2 text-xs text-teal">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          <div>
            <Label htmlFor="fp-email">Email</Label>
            <Input id="fp-email" type="email" autoComplete="email" {...form.register("email")} />
            {form.formState.errors.email && (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.email.message}</p>
            )}
          </div>
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Sending…" : "Send reset link"}
          </Button>
        </form>
        <p className="mt-6 text-center text-xs text-ink-muted">
          <Link to="/login" className="text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      </Card>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const res = await api.auth.resetPassword(token, values.new_password);
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reset password.");
    }
  });

  return (
    <AuthLayout>
      <Card className="w-full max-w-md p-8">
        <h1 className="font-serif text-2xl font-semibold text-ink">Choose a new password</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Enter a strong password of at least 8 characters. All other sessions will be signed out.
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {!token && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              This reset link is missing its security token.{" "}
              <Link to="/forgot-password" className="font-semibold underline">
                Request a new link
              </Link>
              .
            </div>
          )}
          {message && (
            <div className="rounded-md border border-teal/30 bg-teal-soft px-3 py-2 text-xs text-teal">
              {message}{" "}
              <Link to="/login" className="font-semibold underline">
                Sign in
              </Link>
            </div>
          )}
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          <div>
            <Label htmlFor="rp-pw">New password</Label>
            <Input
              id="rp-pw"
              type="password"
              autoComplete="new-password"
              {...form.register("new_password")}
            />
            {form.formState.errors.new_password && (
              <p className="mt-1 text-xs text-red-600">
                {form.formState.errors.new_password.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="rp-pw-confirm">Confirm new password</Label>
            <Input
              id="rp-pw-confirm"
              type="password"
              autoComplete="new-password"
              {...form.register("confirm_password")}
            />
            {form.formState.errors.confirm_password && (
              <p className="mt-1 text-xs text-red-600">
                {form.formState.errors.confirm_password.message}
              </p>
            )}
          </div>
          <Button type="submit" className="w-full" disabled={!token || form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Updating…" : "Update password"}
          </Button>
        </form>
        <p className="mt-6 text-center text-xs text-ink-muted">
          <Link to="/login" className="text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      </Card>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [status, setStatus] = useState<"idle" | "done" | "error">("idle");
  const [msg, setMsg] = useState<string>("");

  const handleVerify = async () => {
    try {
      const res = await api.auth.verifyEmail(token);
      setStatus("done");
      setMsg(res.message);
    } catch (err) {
      setStatus("error");
      setMsg(err instanceof ApiError ? err.message : "Verification failed.");
    }
  };

  return (
    <AuthLayout>
      <Card className="w-full max-w-md p-8 text-center">
        <h1 className="font-serif text-2xl font-semibold text-ink">Verify your email</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Confirm your address to complete account verification.
        </p>
        {status === "done" && (
          <div className="mt-4 rounded-md border border-teal/30 bg-teal-soft px-3 py-2 text-xs text-teal">
            {msg}
          </div>
        )}
        {status === "error" && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {msg}
          </div>
        )}
        <div className="mt-6">
          {status === "done" ? (
            <Link to="/dashboard">
              <Button className="w-full">Go to dashboard</Button>
            </Link>
          ) : (
            <Button onClick={handleVerify} disabled={!token} className="w-full">
              Confirm email
            </Button>
          )}
        </div>
      </Card>
    </AuthLayout>
  );
}
