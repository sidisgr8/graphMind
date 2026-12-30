import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Loader2, Plus, X } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { api } from "@/services/api";

export function ExperimentsPage() {
  const qc = useQueryClient();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Validation</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Experiment planner</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Structured study protocols and reproducible Python templates (no code is executed on
            the server).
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
          <Button onClick={() => setShowForm((v) => !v)}>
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
          <p className="mt-3 text-sm font-medium text-ink">No experiment plans yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Convert a hypothesis or click &ldquo;New study protocol&rdquo; above.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {visiblePlans.map((p) => (
            <Card key={p.id} className="space-y-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-semibold text-ink">{p.title}</h2>
                <Badge tone="neutral">Reproducible protocol</Badge>
              </div>
              <p className="text-sm text-ink-muted">{p.objective}</p>

              {(p.datasets.length > 0 || p.metrics.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {p.datasets.map((d) => (
                    <Badge key={`d-${d}`} tone="accent">
                      Dataset / Target: {d}
                    </Badge>
                  ))}
                  {p.metrics.map((m) => (
                    <Badge key={`m-${m}`} tone="teal">
                      Metric: {m}
                    </Badge>
                  ))}
                </div>
              )}

              <div className="grid gap-4 text-xs sm:grid-cols-2">
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Baselines / Controls
                  </h3>
                  <ul className="mt-1.5 space-y-1 text-ink-muted">
                    {p.baselines.map((b) => (
                      <li key={b}>• {b}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Independent variables
                  </h3>
                  <ul className="mt-1.5 space-y-1 text-ink-muted">
                    {p.independent_vars.map((v) => (
                      <li key={v}>• {v}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold uppercase tracking-wide text-ink-subtle">
                    Expected challenges &amp; confounds
                  </h3>
                  <ul className="mt-1.5 space-y-1 text-ink-muted">
                    {p.expected_challenges.map((c) => (
                      <li key={c}>• {c}</li>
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
