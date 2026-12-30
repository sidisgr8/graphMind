import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Loader2, Network, Play, XCircle } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { formatDate } from "@/utils/helpers";

export function AgentsPage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [workflowType, setWorkflowType] = useState<
    "research_investigation" | "opportunity_discovery"
  >("research_investigation");
  const [projectId, setProjectId] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [expandedStep, setExpandedStep] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "agents-scope"],
    queryFn: () => api.projects.list(),
  });

  const { data: investigations } = useQuery({
    queryKey: ["agents", "investigations"],
    queryFn: api.agents.listInvestigations,
  });

  const selectedId = activeId || (investigations && investigations[0]?.id) || null;

  const { data: trace } = useQuery({
    queryKey: ["agents", "trace", selectedId],
    queryFn: () => api.agents.getTrace(selectedId!),
    enabled: Boolean(selectedId),
  });

  const runMutation = useMutation({
    mutationFn: () =>
      api.agents.investigate({
        query: query.trim(),
        workflow_type: workflowType,
        project_id: projectId || undefined,
      }),
    onSuccess: (res) => {
      setError(null);
      setQuery("");
      setActiveId(res.investigation_id);
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Workflow failed."),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">
          Multi-Agent Orchestration
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Agent trace viewer</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Run coordinated research workflows and inspect each specialist step, evidence audit, and
          timing.
        </p>
      </div>

      <Card className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim().length >= 2) runMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2">
              <Label htmlFor="agent-q">Investigation prompt</Label>
              <Input
                id="agent-q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g., Audit key limitations and open questions across these papers"
              />
            </div>
            <div>
              <Label htmlFor="agent-wf">Workflow</Label>
              <select
                id="agent-wf"
                value={workflowType}
                onChange={(e) => setWorkflowType(e.target.value as typeof workflowType)}
                className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
              >
                <option value="research_investigation">Full Investigation (5 agents)</option>
                <option value="opportunity_discovery">Opportunity Discovery (3 agents)</option>
              </select>
            </div>
            <div>
              <Label htmlFor="agent-proj">Scope</Label>
              <select
                id="agent-proj"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
              >
                <option value="">Entire library</option>
                {(projectsData?.items || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          <div className="flex justify-end">
            <Button type="submit" disabled={runMutation.isPending || query.trim().length < 2}>
              {runMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Run multi-agent workflow
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-1">
          <h2 className="pb-2.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            Past investigations
          </h2>
          <div className="max-h-[520px] space-y-1.5 overflow-y-auto">
            {(investigations || []).length === 0 ? (
              <p className="py-6 text-xs text-ink-subtle">No investigations recorded yet.</p>
            ) : (
              (investigations || []).map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setActiveId(inv.id)}
                  className={`w-full rounded-md border p-3 text-left text-xs transition-colors ${
                    selectedId === inv.id
                      ? "border-accent bg-accent-soft/60 text-ink"
                      : "border-line bg-paper text-ink-muted hover:text-ink"
                  }`}
                >
                  <p className="font-medium line-clamp-2">{inv.query_text}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Badge tone={inv.status === "completed" ? "teal" : "amber"}>
                      {inv.selected_strategy}
                    </Badge>
                    <span className="font-mono text-[10px] text-ink-subtle">
                      {inv.total_latency_ms} ms
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        <Card className="min-w-0 p-5 lg:col-span-2">
          {!trace ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Network className="h-8 w-8 text-ink-subtle" />
              <p className="mt-3 text-sm font-medium text-ink">Select or run an investigation</p>
              <p className="mt-1 max-w-md text-xs text-ink-muted">
                Inspect every step executed by Discovery, Retrieval, Knowledge Graph, Critical
                Review, and Research Idea agents.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-line pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{trace.investigation.workflow_type}</Badge>
                  <Badge tone={trace.investigation.status === "completed" ? "teal" : "red"}>
                    {trace.investigation.status}
                  </Badge>
                  {trace.investigation.escalated && <Badge tone="amber">Escalated</Badge>}
                  <span className="font-mono text-[11px] text-ink-subtle">
                    {trace.investigation.total_latency_ms} ms ·{" "}
                    {formatDate(trace.investigation.created_at)}
                  </span>
                </div>
                <p className="mt-2 font-serif text-lg font-medium text-ink">
                  {trace.investigation.query_text}
                </p>
              </div>

              {trace.steps.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  This record is a single-turn Adaptive GraphRAG chat investigation (strategy:{" "}
                  <span className="font-mono">{trace.investigation.selected_strategy}</span>). Run a
                  multi-agent workflow above to inspect multi-step agent handoffs.
                </p>
              ) : (
                <div className="space-y-3">
                  {trace.steps.map((step, i) => {
                    const isOpen = Boolean(expandedStep[step.id]);
                    return (
                      <div key={step.id} className="rounded-md border border-line bg-paper p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                            {step.status === "completed" ? (
                              <CheckCircle2 className="h-4 w-4 text-teal" />
                            ) : (
                              <XCircle className="h-4 w-4 text-red-700" />
                            )}
                            <span className="font-mono text-xs text-ink-subtle">
                              0{step.step_order}
                            </span>
                            <span>{step.agent_name}</span>
                            {i < trace.steps.length - 1 && (
                              <ArrowRight className="h-3.5 w-3.5 text-ink-subtle" />
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-ink-subtle">
                              {step.latency_ms} ms
                            </span>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setExpandedStep((prev) => ({
                                  ...prev,
                                  [step.id]: !prev[step.id],
                                }))
                              }
                            >
                              {isOpen ? "Hide output" : "Inspect output"}
                            </Button>
                          </div>
                        </div>
                        {step.error_message && (
                          <p className="mt-2 text-xs text-red-700">{step.error_message}</p>
                        )}
                        {isOpen && step.output && (
                          <pre className="mt-3 max-h-72 max-w-full overflow-auto whitespace-pre-wrap break-words rounded border border-line bg-surface p-3 font-mono text-[11px] text-ink">
                            {JSON.stringify(step.output, null, 2)}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
