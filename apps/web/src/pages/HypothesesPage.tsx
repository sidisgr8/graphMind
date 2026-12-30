import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, FlaskConical, Lightbulb, Loader2, Pencil, Trash2, X } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { DiscoveryPipelineBar } from "@/components/DiscoveryPipelineBar";
import { api } from "@/services/api";
import type { HypothesisItem } from "@/types/api";

export function HypothesesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [projectId, setProjectId] = useState(() => searchParams.get("project") || "");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftStatement, setDraftStatement] = useState("");

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "hyp-select"],
    queryFn: () => api.projects.list(),
  });
  const { data: hypotheses } = useQuery({
    queryKey: ["hypotheses"],
    queryFn: api.hypotheses.list,
  });

  const visibleHypotheses = (hypotheses || []).filter((h) =>
    projectId ? h.project_id === projectId : true
  );

  const genMutation = useMutation({
    mutationFn: () => api.hypotheses.generate({ project_id: projectId || undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hypotheses"] }),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: { statement?: string; status?: HypothesisItem["status"] };
    }) => api.hypotheses.update(id, body),
    onSuccess: () => {
      setEditingId(null);
      qc.invalidateQueries({ queryKey: ["hypotheses"] });
    },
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
      <DiscoveryPipelineBar active="hypotheses" />

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Step 2 of 3</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Hypotheses</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Falsifiable, evidence-linked research questions you can edit and turn into study plans.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label="Project scope"
            className="h-9 max-w-[260px] rounded-md border border-line bg-surface px-2.5 text-sm text-ink"
            style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
          >
            <option value="">All projects</option>
            {(projectsData?.items || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <Button data-tour="hypotheses-generate" onClick={() => genMutation.mutate()} disabled={genMutation.isPending}>
            {genMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Generate hypotheses
          </Button>
        </div>
      </div>

      {visibleHypotheses.length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <Lightbulb className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No hypotheses yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Select a project above and click &ldquo;Generate hypotheses&rdquo; to turn literature
            gaps into testable statements.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleHypotheses.map((h) => {
            const isEditing = editingId === h.id;
            return (
              <Card key={h.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={h.status}
                    onChange={(e) =>
                      updateMutation.mutate({
                        id: h.id,
                        body: { status: e.target.value as HypothesisItem["status"] },
                      })
                    }
                    className="h-7 rounded border border-line bg-paper px-2 text-xs text-ink"
                  >
                    <option value="draft">Draft</option>
                    <option value="saved">Saved</option>
                    <option value="archived">Archived</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingId(h.id);
                        setDraftStatement(h.statement);
                      }}
                      title="Edit hypothesis statement"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => convertMutation.mutate(h)}
                      disabled={convertMutation.isPending}
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      Plan study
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

                {isEditing ? (
                  <div className="space-y-2">
                    <Textarea
                      value={draftStatement}
                      onChange={(e) => setDraftStatement(e.target.value)}
                      rows={3}
                    />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setEditingId(null)}>
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        disabled={draftStatement.trim().length < 5 || updateMutation.isPending}
                        onClick={() =>
                          updateMutation.mutate({
                            id: h.id,
                            body: { statement: draftStatement.trim() },
                          })
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="font-serif text-lg font-medium text-ink">{h.statement}</p>
                )}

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
            );
          })}
        </div>
      )}
    </div>
  );
}
