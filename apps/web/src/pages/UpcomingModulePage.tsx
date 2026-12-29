import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

interface UpcomingModulePageProps {
  title: string;
  phase: number;
  description: string;
  capabilities: string[];
}

export function UpcomingModulePage({
  title,
  phase,
  description,
  capabilities,
}: UpcomingModulePageProps) {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Badge tone="accent">Scheduled · Phase {phase}</Badge>
        <h1 className="mt-3 font-serif text-3xl font-semibold text-ink">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{description}</p>
      </div>

      <Card className="p-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
          Planned capabilities
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-ink-muted">
          {capabilities.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <p className="mt-5 border-t border-line pt-4 text-xs text-ink-subtle">
          This route intentionally displays no mock papers, fake citations, or simulated AI outputs.
          It will activate once Phase {phase} backend services are implemented and tested.
        </p>
      </Card>

      <Link to="/dashboard">
        <Button variant="secondary" size="sm">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to dashboard
        </Button>
      </Link>
    </div>
  );
}
