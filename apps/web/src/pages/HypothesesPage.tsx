import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FlaskConical, Lightbulb, Loader2, Trash2 } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";
import type { HypothesisItem } from "@/types/api";

export function HypothesesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [projectId, setProjectId] = useState(() => searchParams.get("project") || "");

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "hyp-select"],
    queryFn: () => api.projects.list(),
  });
  const { data: hypotheses } = useQuery({
    queryKey: ["hypotheses"],
    queryFn: api.hypotheses.list,
  });

  const genMutation = useMutation({
    mutationFn: () => api.hypotheses.generate({ project_id: projectId || undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hypotheses"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.hypotheses.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hypotheses"] }),
  });

  const convertMutation = useMutation({
    mutationFn: (h: HypothesisItem) =>
      api.experiments.create({
        hypothesis_id: h.id,
        project_id: h.project_id || projectId || undefined,
      }),
    onSuccess: (created) => {
      qc.setQueryData<typeof created[]>(["experiments"], (old) => [
        created,
        ...(old || []).filter((p) => p.id !== created.id),
      ]);
      qc.invalidateQueries({ queryKey: ["experiments"] });
      navigate("/experiments");
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Ideation</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Hypotheses</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Evidence-linked testable research hypotheses derived from your workspace gaps.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label="Project scope"
            className="h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink"
          >
            <option value="">Entire library</option>
            {(projectsData?.items || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <Button onClick={() => genMutation.mutate()} disabled={genMutation.isPending}>
            {genMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Generate hypotheses
          </Button>
        </div>
      </div>

      {(hypotheses || []).length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <Lightbulb className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No hypotheses generated yet</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {(hypotheses || []).map((h) => (
            <Card key={h.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone="amber">{h.status}</Badge>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => convertMutation.mutate(h)}
                    disabled={convertMutation.isPending}
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Convert to experiment plan
                  </Button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(h.id)}
                    className="rounded border border-line p-1.5 text-ink-subtle hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    aria-label="Delete hypothesis"
                    title="Delete hypothesis"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="font-serif text-lg font-medium text-ink">{h.statement}</p>
              <p className="text-xs text-ink-muted">{h.motivation}</p>
              <div className="flex flex-wrap gap-1.5">
                {h.methodologies.map((m) => (
                  <Badge key={`m-${m}`} tone="neutral">
                    Method: {m}
                  </Badge>
                ))}
                {h.suggested_datasets.map((d) => (
                  <Badge key={d} tone="accent">
                    Dataset / Target: {d}
                  </Badge>
                ))}
                {h.evaluation_metrics.map((m) => (
                  <Badge key={m} tone="teal">
                    Metric: {m}
                  </Badge>
                ))}
              </div>
              {h.feasibility_note && (
                <p className="text-xs text-ink-muted">
                  <span className="font-medium text-ink">Feasibility:</span> {h.feasibility_note}
                </p>
              )}
              <p className="rounded border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                {h.novelty_warning}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
