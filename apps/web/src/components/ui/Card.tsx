import type { ReactNode } from "react";
import { cn } from "@/utils/helpers";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("rounded-lg border border-line bg-surface", className)}>{children}</div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
  title,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "teal" | "amber" | "red";
  className?: string;
  title?: string;
}) {
  const tones = {
    neutral: "bg-paper text-ink-muted border-line",
    accent: "bg-accent-soft text-accent border-accent/15",
    teal: "bg-teal-soft text-teal border-teal/20",
    amber: "bg-amber-50 text-amber-800 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
  };
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium tracking-wide",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
