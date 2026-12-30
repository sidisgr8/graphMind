import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Loader2, Trash2 } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";
import { formatDate } from "@/utils/helpers";

export function ReportsPage() {
  const qc = useQueryClient();
  const [projectId, setProjectId] = useState("");
  const { data: reports } = useQuery({ queryKey: ["reports"], queryFn: api.reports.list });
  const { data: projectsData } = useQuery({
    queryKey: ["projects", "reports-select"],
    queryFn: () => api.projects.list(),
  });
  const { data: reviews } = useQuery({ queryKey: ["reviews"], queryFn: api.reviews.list });
  const { data: comparisons } = useQuery({
    queryKey: ["comparisons"],
    queryFn: api.comparisons.list,
  });

  const createReport = useMutation({
    mutationFn: (body: Parameters<typeof api.reports.create>[0]) => api.reports.create(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const deleteReport = useMutation({
    mutationFn: (id: string) => api.reports.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Export</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Reports &amp; exports</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Generate and download structured research reports in PDF, Markdown, CSV, or JSON.
          </p>
        </div>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          aria-label="Filter report scope by project"
          className="h-9 w-full rounded-md border border-line bg-surface px-2.5 text-sm text-ink sm:w-[280px]"
          style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
        >
          <option value="">All projects</option>
          {(projectsData?.items || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </div>

      <Card data-tour="reports-generate" className="flex flex-wrap items-center gap-2 p-4">
        <span className="mr-1 text-xs font-medium text-ink-subtle">Generate:</span>
        <Button
          size="sm"
          variant="secondary"
          disabled={createReport.isPending}
          onClick={() =>
            createReport.mutate({
              report_type: "research_gaps",
              project_id: projectId || undefined,
            })
          }
        >
          {createReport.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Research gaps
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={createReport.isPending}
          onClick={() =>
            createReport.mutate({
              report_type: "hypotheses",
              project_id: projectId || undefined,
            })
          }
        >
          Hypotheses
        </Button>
        {reviews && reviews.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            disabled={createReport.isPending}
            onClick={() =>
              createReport.mutate({
                report_type: "literature_review",
                source_id: reviews[0].id,
                title: `Report: ${reviews[0].title}`,
              })
            }
          >
            Latest review
          </Button>
        )}
        {comparisons && comparisons.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            disabled={createReport.isPending}
            onClick={() =>
              createReport.mutate({
                report_type: "comparison",
                source_id: comparisons[0].id,
                title: `Report: ${comparisons[0].title}`,
              })
            }
          >
            Latest comparison
          </Button>
        )}
      </Card>

      {(reports || []).length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <FileText className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No generated reports yet</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {(reports || []).map((r) => (
            <Card
              key={r.id}
              className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center"
            >
              <div>
                <h2 className="text-sm font-semibold text-ink">{r.title}</h2>
                <div className="mt-1 flex items-center gap-2 text-xs text-ink-subtle">
                  <Badge tone="accent">{r.report_type.replaceAll("_", " ")}</Badge>
                  <span>Created {formatDate(r.created_at)}</span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto">
                <div className="inline-flex flex-nowrap overflow-hidden rounded-md border border-line bg-surface">
                  {(["pdf", "markdown", "csv", "json"] as const).map((fmt, idx) => {
                    const ext = fmt === "markdown" ? "md" : fmt;
                    const slug = r.report_type.replaceAll("_", "-");
                    const label = fmt === "markdown" ? "MD" : fmt.toUpperCase();
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            `/api/v1/reports/${r.id}/export?format=${fmt}`,
                            `graphmind-${slug}.${ext}`
                          )
                        }
                        className={`inline-flex h-8 items-center gap-1 px-2.5 text-[11px] font-semibold text-ink-muted transition-colors hover:bg-paper hover:text-ink ${
                          idx > 0 ? "border-l border-line" : ""
                        }`}
                      >
                        <Download className="h-3 w-3" />
                        {label}
                      </button>
                    );
                  })}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => deleteReport.mutate(r.id)}
                  aria-label="Delete report"
                  title="Delete report"
                >
                  <Trash2 className="h-3.5 w-3.5 text-ink-subtle hover:text-red-700" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
