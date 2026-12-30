import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Compass,
  GitFork,
  Lightbulb,
  Loader2,
  Play,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import type { AgentStepTrace } from "@/types/api";
import { formatDate } from "@/utils/helpers";

function findStep(steps: AgentStepTrace[], name: string): Record<string, unknown> | null {
  const s = steps.find((x) => x.agent_name === name);
  return s?.output && typeof s.output === "object" ? (s.output as Record<string, unknown>) : null;
}

export function AgentsPage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [workflowType, setWorkflowType] = useState<
    "research_investigation" | "opportunity_discovery"
  >("research_investigation");
  const [projectId, setProjectId] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "agents-scope"],
    queryFn: () => api.projects.list(),
  });

  const { data: investigations } = useQuery({
    queryKey: ["agents", "investigations"],
    queryFn: api.agents.listInvestigations,
  });

  // Hide casual single-turn chat logs so Deep Audit only lists real multi-step audits!
  const auditRuns = (investigations || []).filter((inv) => inv.workflow_type !== "adaptive_qa");
  const selectedId = activeId || auditRuns[0]?.id || null;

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
    onError: (err) => setError(err instanceof ApiError ? err.message : "Deep audit failed."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.agents.remove(id),
    onSuccess: (_, id) => {
      if (activeId === id) setActiveId(null);
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
  });

  const steps = trace?.steps || [];
  const discovery = findStep(steps, "ResearchDiscoveryAgent");
  const retrieval = findStep(steps, "RetrievalAgent");
  const graph = findStep(steps, "KnowledgeGraphAgent");
  const review = findStep(steps, "CriticalReviewAgent");
  const ideas = findStep(steps, "ResearchIdeaAgent");

  const reliability = String(review?.overall_reliability || "").toLowerCase();
  const warnings = Array.isArray(review?.missing_evidence_warnings)
    ? (review.missing_evidence_warnings as string[])
    : [];
  const contradictions = Array.isArray(review?.contradictions)
    ? (review.contradictions as Array<{ topic?: string; description?: string }>)
    : [];
  const passages = Array.isArray(retrieval?.passages)
    ? (retrieval.passages as Array<{
        paper_id?: string;
        paper_title?: string;
        snippet?: string;
        score?: number;
      }>)
    : [];
  const suggestedQueries = Array.isArray(discovery?.suggested_queries)
    ? (discovery.suggested_queries as string[])
    : [];
  const sharedConcepts = [
    ...(Array.isArray(graph?.shared_models) ? (graph.shared_models as string[]) : []),
    ...(Array.isArray(graph?.shared_datasets) ? (graph.shared_datasets as string[]) : []),
  ];
  const foundGaps = Array.isArray(ideas?.gaps)
    ? (ideas.gaps as Array<{ title?: string; statement?: string; confidence?: string }>)
    : [];

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">
          Automated Research Brief
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Deep Audit</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Run one structured check across your papers to audit evidence reliability, find shared
          concepts, flag missing coverage, and surface follow-up searches.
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
              <Label htmlFor="agent-q">Research question to audit</Label>
              <Input
                id="agent-q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g., How reliable is the evidence across these papers?"
              />
            </div>
            <div>
              <Label htmlFor="agent-wf">Audit depth</Label>
              <select
                id="agent-wf"
                value={workflowType}
                onChange={(e) => setWorkflowType(e.target.value as typeof workflowType)}
                className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
              >
                <option value="research_investigation">Full brief (evidence + gaps)</option>
                <option value="opportunity_discovery">Quick gap scan</option>
              </select>
            </div>
            <div>
              <Label htmlFor="agent-proj">Project scope</Label>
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
            <Button type="submit" data-tour="audit-run" disabled={runMutation.isPending || query.trim().length < 2}>
              {runMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Run deep audit
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-1">
          <h2 className="pb-2.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            Past audits ({auditRuns.length})
          </h2>
          <div className="max-h-[560px] space-y-1.5 overflow-y-auto">
            {auditRuns.length === 0 ? (
              <p className="py-6 text-xs text-ink-subtle">
                No deep audits yet. Enter a research question above to generate your first brief.
              </p>
            ) : (
              auditRuns.map((inv) => (
                <div
                  key={inv.id}
                  className={`flex items-start justify-between gap-2 rounded-md border p-3 text-left text-xs transition-colors ${
                    selectedId === inv.id
                      ? "border-accent bg-accent-soft/60 text-ink"
                      : "border-line bg-paper text-ink-muted hover:text-ink"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(inv.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="line-clamp-2 font-medium">{inv.query_text}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone={inv.status === "completed" ? "teal" : "amber"}>
                        {inv.workflow_type === "opportunity_discovery"
                          ? "Gap scan"
                          : "Full brief"}
                      </Badge>
                      <span className="font-mono text-[10px] text-ink-subtle">
                        {formatDate(inv.created_at)}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(inv.id)}
                    className="shrink-0 rounded p-1 text-ink-subtle hover:bg-red-50 hover:text-red-700"
                    aria-label="Delete audit"
                    title="Delete audit"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="min-w-0 p-5 lg:col-span-2">
          {!trace ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <ShieldCheck className="h-8 w-8 text-ink-subtle" />
              <p className="mt-3 text-sm font-medium text-ink">Run or select a Deep Audit</p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
                You&apos;ll get a single readable brief covering evidence strength, warnings,
                supporting passages, shared concepts across papers, and suggested follow-up
                searches.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Header */}
              <div className="border-b border-line pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={trace.investigation.status === "completed" ? "teal" : "red"}>
                    {trace.investigation.status === "completed" ? "Completed" : "Failed"}
                  </Badge>
                  {reliability && (
                    <Badge
                      tone={
                        reliability === "high"
                          ? "teal"
                          : reliability === "moderate"
                            ? "amber"
                            : "red"
                      }
                    >
                      Evidence reliability: {reliability}
                    </Badge>
                  )}
                  <span className="font-mono text-[11px] text-ink-subtle">
                    {(trace.investigation.total_latency_ms / 1000).toFixed(1)}s ·{" "}
                    {formatDate(trace.investigation.created_at)}
                  </span>
                </div>
                <h2 className="mt-2 font-serif text-xl font-semibold text-ink">
                  {trace.investigation.query_text}
                </h2>
              </div>

              {/* 1. Reliability & Caveats */}
              {(warnings.length > 0 || contradictions.length > 0) && (
                <section className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Evidence cautions &amp; gaps in coverage
                  </h3>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-amber-950">
                    {warnings.map((w, i) => (
                      <li key={`w-${i}`}>{w}</li>
                    ))}
                    {contradictions.map((c, i) => (
                      <li key={`c-${i}`}>
                        <strong>{c.topic}:</strong> {c.description}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* 2. Shared concepts & graph snapshot */}
              {graph && (
                <section className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    <GitFork className="h-3.5 w-3.5" />
                    Cross-paper connections
                  </h3>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-md border border-line bg-paper p-2.5">
                      <p className="font-serif text-xl font-semibold text-ink">
                        {String(graph.papers_scanned ?? 0)}
                      </p>
                      <p className="text-[11px] text-ink-subtle">Papers scanned</p>
                    </div>
                    <div className="rounded-md border border-line bg-paper p-2.5">
                      <p className="font-serif text-xl font-semibold text-ink">
                        {String(graph.unique_entities ?? 0)}
                      </p>
                      <p className="text-[11px] text-ink-subtle">Concepts found</p>
                    </div>
                    <div className="rounded-md border border-line bg-paper p-2.5">
                      <p className="font-serif text-xl font-semibold text-ink">
                        {String(graph.relationships ?? 0)}
                      </p>
                      <p className="text-[11px] text-ink-subtle">Links mapped</p>
                    </div>
                  </div>
                  {sharedConcepts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-ink-subtle">Shared across papers:</span>
                      {sharedConcepts.map((c) => (
                        <Badge key={c} tone="accent">
                          {c}
                        </Badge>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 3. Key evidence passages */}
              {passages.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    <BookOpen className="h-3.5 w-3.5" />
                    Top supporting passages ({passages.length})
                  </h3>
                  <div className="space-y-2">
                    {passages.slice(0, 5).map((p, i) => (
                      <div key={i} className="rounded-md border border-line bg-paper p-3 text-xs">
                        {p.paper_id ? (
                          <Link
                            to={`/papers/${p.paper_id}`}
                            className="font-semibold text-accent hover:underline"
                          >
                            {p.paper_title || "Source paper"}
                          </Link>
                        ) : (
                          <p className="font-semibold text-ink">{p.paper_title}</p>
                        )}
                        {p.snippet && (
                          <p className="mt-1 line-clamp-3 leading-relaxed text-ink-muted">
                            {p.snippet}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 4. Open gaps & ideas */}
              {foundGaps.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                      <Lightbulb className="h-3.5 w-3.5" />
                      Gaps flagged ({foundGaps.length})
                    </h3>
                    <Link to="/gaps" className="text-[11px] font-medium text-accent hover:underline">
                      Open Research Gaps →
                    </Link>
                  </div>
                  <div className="space-y-2">
                    {foundGaps.slice(0, 4).map((g, i) => (
                      <div key={i} className="rounded-md border border-line bg-surface p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-ink">{g.title}</p>
                          {g.confidence && <Badge tone="neutral">{g.confidence}</Badge>}
                        </div>
                        {g.statement && (
                          <p className="mt-1 leading-relaxed text-ink-muted">{g.statement}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 5. Suggested follow-up searches */}
              {suggestedQueries.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    <Compass className="h-3.5 w-3.5" />
                    Suggested follow-up searches
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestedQueries.map((sq) => (
                      <Link
                        key={sq}
                        to={`/discover?q=${encodeURIComponent(sq)}`}
                        className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-3 py-1 text-xs text-ink-muted transition-colors hover:border-accent/50 hover:text-accent"
                      >
                        <Compass className="h-3 w-3" />
                        {sq}
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* Collapsible developer trace log for interviews/debugging */}
              {steps.length > 0 && (
                <details className="rounded-md border border-line bg-paper/50 p-3 text-xs">
                  <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
                    Technical trace log ({steps.length} automated steps)
                  </summary>
                  <div className="mt-3 space-y-2.5">
                    {steps.map((step) => (
                      <div key={step.id} className="rounded border border-line bg-surface p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-ink">
                            <CheckCircle2 className="h-3.5 w-3.5 text-teal" />
                            0{step.step_order} · {step.agent_name}
                          </span>
                          <span className="font-mono text-[10px] text-ink-subtle">
                            {step.latency_ms} ms
                          </span>
                        </div>
                        {step.output && (
                          <pre className="mt-2 max-h-56 max-w-full overflow-auto whitespace-pre-wrap break-words rounded border border-line bg-paper p-2 font-mono text-[10.5px] text-ink-muted">
                            {JSON.stringify(step.output, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
