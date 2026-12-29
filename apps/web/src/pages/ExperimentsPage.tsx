import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Plus } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";

export function ExperimentsPage() {
  const qc = useQueryClient();
  const { data: plans } = useQuery({ queryKey: ["experiments"], queryFn: api.experiments.list });

  const createMutation = useMutation({
    mutationFn: () =>
      api.experiments.create({
        title: "Adaptive GraphRAG vs. Fixed Retrieval Ablation",
        objective:
          "Measure whether Adaptive GraphRAG reduces unsupported claims and latency compared to fixed RAG baselines.",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["experiments"] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Validation</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Experiment planner</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Structured protocols and Python templates for reproducible evaluation (no code is
            executed on the application server).
          </p>
        </div>
        <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
          <Plus className="h-4 w-4" />
          New ablation template
        </Button>
      </div>

      {(plans || []).length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <FlaskConical className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No experiment plans yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Convert a hypothesis or create a new ablation protocol template above.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {(plans || []).map((p) => (
            <Card key={p.id} className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-semibold text-ink">{p.title}</h2>
                <Badge tone="neutral">Reproducible protocol</Badge>
              </div>
              <p className="text-sm text-ink-muted">{p.objective}</p>
              <div className="grid gap-4 sm:grid-cols-2 text-xs">
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Baselines
                  </h3>
                  <ul className="mt-1.5 space-y-1 text-ink-muted">
                    {p.baselines.map((b) => (
                      <li key={b}>• {b}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Reproducibility checklist
                  </h3>
                  <ul className="mt-1.5 space-y-1 text-ink-muted">
                    {p.reproducibility.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                  Procedure
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-ink">
                  {p.procedure_md}
                </p>
              </div>
              <pre className="overflow-x-auto rounded-md border border-line bg-paper p-3 font-mono text-[11px] text-ink">
                {p.code_template_py}
              </pre>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
