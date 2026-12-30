import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Code2, FileDown, FlaskConical, Loader2, Plus, Trash2, X } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { DiscoveryPipelineBar } from "@/components/DiscoveryPipelineBar";
import { api } from "@/services/api";

export function ExperimentsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [projectId, setProjectId] = useState("");
  const [filterProjectId, setFilterProjectId] = useState("");

  const { data: plans, isLoading } = useQuery({
    queryKey: ["experiments"],
    queryFn: api.experiments.list,
  });
  const visiblePlans = (plans || []).filter((p) =>
    filterProjectId ? p.project_id === filterProjectId : true
  );
  const { data: projectsData } = useQuery({
    queryKey: ["projects", "exp-select"],
    queryFn: () => api.projects.list(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.experiments.create({
        title: title.trim() || undefined,
        objective:
          objective.trim() ||
          "Evaluate the proposed methodology against baseline controls under matched conditions.",
        project_id: projectId || undefined,
      }),
    onSuccess: (created) => {
      qc.setQueryData<typeof created[]>(["experiments"], (old) => [
        created,
        ...(old || []).filter((p) => p.id !== created.id),
      ]);
      qc.invalidateQueries({ queryKey: ["experiments"] });
      setTitle("");
      setObjective("");
      setShowForm(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.experiments.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["experiments"] }),
  });

  const exportReportMutation = useMutation({
    mutationFn: (planId: string) =>
      api.reports.create({ report_type: "experiment_plan", source_id: planId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports"] });
      navigate("/reports");
    },
  });

  return (
    <div className="space-y-6">
      <DiscoveryPipelineBar active="experiments" />

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Step 3 of 3</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Study planner</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Turn any hypothesis into a clear, reproducible research protocol — with variables,
            controls, confounds, and checklists.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            aria-label="Filter protocols by project"
            className="h-9 max-w-[240px] rounded-md border border-line bg-surface px-2.5 text-sm text-ink"
            style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
          >
            <option value="">All projects</option>
            {(projectsData?.items || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <Button data-tour="planner-new" onClick={() => setShowForm((v) => !v)}>
            {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showForm ? "Close form" : "New study protocol"}
          </Button>
        </div>
      </div>

      {showForm && (
        <Card className="p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="exp-title">Protocol title</Label>
                <Input
                  id="exp-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Controlled comparison of cool roof albedo treatments"
                />
              </div>
              <div>
                <Label htmlFor="exp-proj">Project (optional)</Label>
                <select
                  id="exp-proj"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                >
                  <option value="">No project</option>
                  {(projectsData?.items || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label htmlFor="exp-obj">Objective / hypothesis</Label>
              <Textarea
                id="exp-obj"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Describe what you want to measure, compare, or falsify."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Create protocol
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-ink-muted">Loading study protocols…</Card>
      ) : visiblePlans.length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <FlaskConical className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No study protocols yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Convert a hypothesis in Step 2 or click &ldquo;New study protocol&rdquo; above.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {visiblePlans.map((p) => (
            <Card key={p.id} className="space-y-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="min-w-0 flex-1 font-serif text-xl font-semibold text-ink">
                  {p.title}
                </h2>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => exportReportMutation.mutate(p.id)}
                    disabled={exportReportMutation.isPending}
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Save to Reports
                  </Button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(p.id)}
                    className="rounded border border-line p-1.5 text-ink-subtle hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    aria-label="Delete study protocol"
                    title="Delete study protocol"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-sm text-ink-muted">{p.objective}</p>

              {(p.datasets.length > 0 || p.metrics.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {p.datasets.map((d) => (
                    <Badge key={`d-${d}`} tone="accent">
                      Target / Dataset: {d}
                    </Badge>
                  ))}
                  {p.metrics.map((m) => (
                    <Badge key={`m-${m}`} tone="teal">
                      Measure: {m}
                    </Badge>
                  ))}
                </div>
              )}

              <div className="grid gap-4 text-xs sm:grid-cols-2">
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Baselines &amp; controls
                  </h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-muted">
                    {p.baselines.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Independent variables
                  </h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-muted">
                    {p.independent_vars.map((v) => (
                      <li key={v}>{v}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Expected confounds &amp; limits
                  </h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-muted">
                    {p.expected_challenges.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Reproducibility checklist
                  </h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-muted">
                    {p.reproducibility.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                  Protocol steps
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-ink">
                  {p.procedure_md}
                </p>
              </div>

              {/* Keep code template collapsed by default so non-coders aren't overwhelmed */}
              <details className="rounded-md border border-line bg-paper/60 p-3 text-xs">
                <summary className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink-muted hover:text-ink">
                  <Code2 className="h-3.5 w-3.5" />
                  Optional Python config template
                </summary>
                <pre className="mt-2.5 overflow-x-auto rounded border border-line bg-surface p-3 font-mono text-[11px] text-ink">
                  {p.code_template_py}
                </pre>
              </details>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
