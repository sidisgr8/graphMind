import { forwardRef, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Check, Eye, EyeOff, X } from "lucide-react";
import { cn } from "@/utils/helpers";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-subtle transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export const PasswordInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "type">
>(({ className, ...props }, ref) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        ref={ref}
        type={visible ? "text" : "password"}
        className={cn(
          "flex h-9 w-full rounded-md border border-line bg-surface px-3 py-1.5 pr-10 text-sm text-ink placeholder:text-ink-subtle transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent disabled:opacity-50",
          className
        )}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        tabIndex={-1}
        aria-label={visible ? "Hide password" : "Show password"}
        title={visible ? "Hide password" : "Show password"}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-subtle transition-colors hover:bg-paper hover:text-ink"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
});
PasswordInput.displayName = "PasswordInput";

export const PASSWORD_RULES = [
  { id: "len", label: "At least 8 characters", test: (v: string) => v.length >= 8 },
  { id: "upper", label: "Uppercase letter (A–Z)", test: (v: string) => /[A-Z]/.test(v) },
  { id: "lower", label: "Lowercase letter (a–z)", test: (v: string) => /[a-z]/.test(v) },
  { id: "digit", label: "Number (0–9)", test: (v: string) => /[0-9]/.test(v) },
  {
    id: "special",
    label: "Special character (!@#$%)",
    test: (v: string) => /[^A-Za-z0-9\s]/.test(v),
  },
];

export function PasswordStrengthChecklist({ password }: { password: string }) {
  const passed = PASSWORD_RULES.filter((rule) => rule.test(password)).length;
  // Only show requirements while the user is typing and hasn't met them all yet
  if (!password || passed === PASSWORD_RULES.length) {
    return null;
  }
  const labels = ["", "Weak", "Fair", "Good", "Almost there", "Strong"];
  const barColors = [
    "bg-line",
    "bg-red-500",
    "bg-amber-500",
    "bg-amber-500",
    "bg-teal/70",
    "bg-teal",
  ];

  return (
    <div className="mt-2 space-y-2 rounded-md border border-line bg-paper p-2.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-ink-muted">Password requirements</span>
        {password.length > 0 && (
          <span
            className={cn(
              "font-mono font-medium",
              passed === 5 ? "text-teal" : passed >= 3 ? "text-amber-ink" : "text-red-ink"
            )}
          >
            {labels[passed]}
          </span>
        )}
      </div>
      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className={cn(
              "h-1 rounded-full transition-colors duration-200",
              passed >= i ? barColors[passed] : "bg-line"
            )}
          />
        ))}
      </div>
      <ul className="grid gap-1 text-[11px] sm:grid-cols-2">
        {PASSWORD_RULES.map((rule) => {
          const ok = rule.test(password);
          return (
            <li
              key={rule.id}
              className={cn(
                "flex items-center gap-1.5 transition-colors",
                ok ? "text-teal" : "text-ink-subtle"
              )}
            >
              {ok ? <Check className="h-3 w-3 shrink-0" /> : <X className="h-3 w-3 shrink-0" />}
              <span>{rule.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-[84px] w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-subtle transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export function Label({
  className,
  htmlFor,
  children,
}: {
  className?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className={cn("block text-xs font-medium text-ink mb-1.5", className)}>
      {children}
    </label>
  );
}
