import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { MailCheck } from "lucide-react";
import { z } from "zod";
import { AuthLayout } from "@/layouts/Layouts";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label, PasswordInput, PasswordStrengthChecklist } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";

const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be 128 characters or fewer.")
  .regex(/[A-Z]/, "Include at least one uppercase letter (A-Z).")
  .regex(/[a-z]/, "Include at least one lowercase letter (a-z).")
  .regex(/[0-9]/, "Include at least one number (0-9).")
  .regex(/[^A-Za-z0-9\s]/, "Include at least one special character (e.g. !@#$%).");

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

const registerSchema = z.object({
  full_name: z.string().min(2, "Enter your full name."),
  email: z.string().email("Enter a valid email address."),
  institution: z.string().max(200).optional(),
  password: strongPasswordSchema,
});

const forgotSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

const resetSchema = z
  .object({
    new_password: strongPasswordSchema,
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
  const [needsVerification, setNeedsVerification] = useState<string | null>(null);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    setResendNotice(null);
    setNeedsVerification(null);
    try {
      const res = await api.auth.login(values);
      if (res.csrf_token) {
        setSession(res.user, res.csrf_token);
      }
      const target =
        (location.state as { from?: string } | null)?.from ||
        (res.user.preferences?.onboarding_completed ? "/dashboard" : "/onboarding");
      navigate(target, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_NOT_VERIFIED") {
        setNeedsVerification(values.email);
      }
      setServerError(err instanceof ApiError ? err.message : "Unable to sign in.");
    }
  });

  const handleResend = async () => {
    if (!needsVerification) return;
    setResending(true);
    setResendNotice(null);
    try {
      const res = await api.auth.resendVerification(needsVerification);
      setResendNotice(res.message);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Could not resend email.");
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout>
      <Card className="w-full max-w-md p-8">
        <h1 className="font-serif text-2xl font-semibold text-ink">Sign in to GraphMind</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Continue to your research projects and library.
        </p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {serverError && (
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                needsVerification
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              <p>{serverError}</p>
              {needsVerification && (
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resending}
                  className="mt-1.5 font-semibold underline hover:opacity-80 disabled:opacity-50"
                >
                  {resending ? "Sending link…" : "Resend verification email"}
                </button>
              )}
            </div>
          )}
          {resendNotice && (
            <div className="rounded-md border border-teal/30 bg-teal-soft px-3 py-2 text-xs text-teal">
              {resendNotice}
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
            <PasswordInput
              id="login-password"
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
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [pendingMsg, setPendingMsg] = useState<string | null>(null);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    mode: "onChange",
  });
  const passwordValue = form.watch("password") || "";

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await api.auth.register({
        full_name: values.full_name,
        email: values.email,
        password: values.password,
        institution: values.institution || undefined,
      });
      if (res.verification_required || !res.csrf_token) {
        setPendingEmail(values.email);
        setPendingMsg(
          res.message ||
            `We sent a verification link to ${values.email}. Confirm it from your inbox to sign in.`
        );
        return;
      }
      setSession(res.user, res.csrf_token);
      navigate("/onboarding", { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to create account.");
    }
  });

  const handleResend = async () => {
    if (!pendingEmail) return;
    setResending(true);
    setResendMsg(null);
    try {
      const res = await api.auth.resendVerification(pendingEmail);
      setResendMsg(res.message);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Could not resend email.");
    } finally {
      setResending(false);
    }
  };

  if (pendingEmail) {
    return (
      <AuthLayout>
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-teal-soft text-teal">
            <MailCheck className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-semibold text-ink">Check your inbox</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{pendingMsg}</p>
          {resendMsg && (
            <div className="mt-4 rounded-md border border-teal/30 bg-teal-soft px-3 py-2 text-xs text-teal">
              {resendMsg}
            </div>
          )}
          {serverError && (
            <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {serverError}
            </div>
          )}
          <div className="mt-6 flex flex-col gap-2">
            <Button variant="secondary" onClick={handleResend} disabled={resending}>
              {resending ? "Sending…" : "Resend verification email"}
            </Button>
            <Link to="/login">
              <Button className="w-full">Back to sign in</Button>
            </Link>
          </div>
        </Card>
      </AuthLayout>
    );
  }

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
            <PasswordInput
              id="reg-password"
              autoComplete="new-password"
              {...form.register("password")}
            />
            <PasswordStrengthChecklist password={passwordValue} />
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
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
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
  const form = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    mode: "onChange",
  });
  const newPasswordValue = form.watch("new_password") || "";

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
          Use a strong password. All other active sessions will be signed out.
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
            <PasswordInput
              id="rp-pw"
              autoComplete="new-password"
              {...form.register("new_password")}
            />
            <PasswordStrengthChecklist password={newPasswordValue} />
            {form.formState.errors.new_password && (
              <p className="mt-1 text-xs text-red-600">
                {form.formState.errors.new_password.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="rp-pw-confirm">Confirm new password</Label>
            <PasswordInput
              id="rp-pw-confirm"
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
          Confirm your address to activate your GraphMind account.
        </p>
        {!token && (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            This verification link is missing its token.
          </div>
        )}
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
            <Link to="/login">
              <Button className="w-full">Sign in to workspace</Button>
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
