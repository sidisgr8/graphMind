import { Link } from "react-router-dom";
import { ArrowRight, FlaskConical, Lightbulb, SearchCode } from "lucide-react";

const STEPS = [
  { key: "gaps", to: "/gaps", label: "1. Find gaps", icon: SearchCode },
  { key: "hypotheses", to: "/hypotheses", label: "2. Form hypotheses", icon: Lightbulb },
  { key: "experiments", to: "/experiments", label: "3. Plan study", icon: FlaskConical },
] as const;

export function DiscoveryPipelineBar({
  active,
}: {
  active: "gaps" | "hypotheses" | "experiments";
}) {
  return (
    <nav
      aria-label="Research discovery workflow"
      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-paper/70 px-3 py-2 text-xs"
    >
      {STEPS.map((step, idx) => {
        const Icon = step.icon;
        const isCurrent = step.key === active;
        return (
          <div key={step.key} className="inline-flex items-center gap-1.5">
            {idx > 0 && <ArrowRight className="h-3 w-3 text-ink-subtle" />}
            <Link
              to={step.to}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                isCurrent
                  ? "bg-surface text-accent shadow-sm ring-1 ring-line"
                  : "text-ink-muted hover:bg-surface/60 hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {step.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
