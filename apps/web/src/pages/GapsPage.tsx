import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Compass, Lightbulb, Loader2, SearchCode, Trash2 } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { DiscoveryPipelineBar } from "@/components/DiscoveryPipelineBar";
import { api } from "@/services/api";

export function GapsPage() {
  const qc = useQueryClient();
  const [projectId, setProjectId] = useState("");

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "gaps-select"],
    queryFn: () => api.projects.list(),
  });
  const { data: gaps } = useQuery({
    queryKey: ["gaps", projectId],
    queryFn: () => api.gaps.list(projectId || undefined),
  });

  const analyzeMutation = useMutation({
    mutationFn: () => api.gaps.analyze(projectId || undefined),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gaps"] }),
  });

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "open" | "investigating" | "dismissed" | "converted";
    }) => api.gaps.updateStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gaps"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.gaps.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gaps"] }),
  });

  return (
    <div className="space-y-6">
      <DiscoveryPipelineBar active="gaps" />
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Discovery</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Research gaps</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Open questions and synthesis opportunities derived from repeated caveats, abstracts,
            and shared concepts across your papers.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label="Project scope"
            className="h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-2.5 text-sm text-ink sm:w-[260px] sm:flex-none"
            style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
          >
            <option value="">Entire library</option>
            {(projectsData?.items || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <Button data-tour="gaps-analyze" onClick={() => analyzeMutation.mutate()} disabled={analyzeMutation.isPending}>
            {analyzeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Analyze for gaps
          </Button>
        </div>
      </div>

      {(gaps || []).length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <SearchCode className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No gaps analyzed yet</p>
          <p className="mt-1 max-w-md text-xs text-ink-muted">
            Select a project (or entire library) and click &ldquo;Analyze for gaps&rdquo; to
            surface repeated limitations and coverage opportunities.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {(gaps || []).map((g) => (
            <Card key={g.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{g.gap_type.replaceAll("_", " ")}</Badge>
                  <Badge
                    tone={
                      g.confidence === "high"
                        ? "teal"
                        : g.confidence === "medium"
                          ? "amber"
                          : "neutral"
                    }
                  >
                    {g.confidence} confidence
                  </Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={g.status}
                    onChange={(e) =>
                      statusMutation.mutate({
                        id: g.id,
                        status: e.target.value as typeof g.status,
                      })
                    }
                    className="h-7 rounded border border-line bg-paper px-2 text-xs text-ink"
                  >
                    <option value="open">Open</option>
                    <option value="investigating">Investigating</option>
                    <option value="converted">Converted</option>
                    <option value="dismissed">Dismissed</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(g.id)}
                    className="rounded border border-line p-1 text-ink-subtle hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    aria-label="Delete gap"
                    title="Delete gap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <h2 className="font-serif text-lg font-medium text-ink">{g.title}</h2>
              <p className="text-sm text-ink-muted">{g.statement}</p>
              {g.supporting_evidence.length > 0 && (
                <ul className="list-disc space-y-1 rounded border border-line bg-paper py-3 pl-7 pr-3 text-xs text-ink-muted">
                  {g.supporting_evidence.map((ev, i) => (
                    <li key={i} className="leading-relaxed">
                      {ev.replace(/^[•·]\s*/, "")}
                    </li>
                  ))}
                </ul>
              )}
              {g.rationale && (
                <p className="text-xs text-ink-muted">
                  <span className="font-medium text-ink">Why flagged:</span> {g.rationale}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  {g.suggested_searches.map((q) => (
                    <Link
                      key={q}
                      to={`/discover?q=${encodeURIComponent(q)}${
                        g.project_id ? `&project=${g.project_id}` : ""
                      }`}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] text-ink-muted transition-colors hover:border-accent/50 hover:text-accent"
                    >
                      <Compass className="h-3 w-3" />
                      {q}
                    </Link>
                  ))}
                </div>
                <Link
                  to={`/hypotheses${g.project_id ? `?project=${g.project_id}` : ""}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  Turn into hypothesis
                </Link>
              </div>
              <p className="text-[11px] italic text-ink-subtle">{g.limitations_note}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
