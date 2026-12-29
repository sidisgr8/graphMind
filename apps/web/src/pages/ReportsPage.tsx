import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";
import { formatDate } from "@/utils/helpers";

export function ReportsPage() {
  const qc = useQueryClient();
  const { data: reports } = useQuery({ queryKey: ["reports"], queryFn: api.reports.list });

  const createGapReport = useMutation({
    mutationFn: () => api.reports.create({ report_type: "research_gaps" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const createHypReport = useMutation({
    mutationFn: () => api.reports.create({ report_type: "hypotheses" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Export</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Reports &amp; exports</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Download structured research outputs in PDF, Markdown, CSV, or JSON.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => createGapReport.mutate()}>
            Generate gap report
          </Button>
          <Button onClick={() => createHypReport.mutate()}>Generate hypothesis report</Button>
        </div>
      </div>

      {(reports || []).length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <FileText className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No generated reports yet</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {(reports || []).map((r) => (
            <Card key={r.id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-semibold text-ink">{r.title}</h2>
                <div className="mt-1 flex items-center gap-2 text-xs text-ink-subtle">
                  <Badge tone="accent">{r.report_type.replaceAll("_", " ")}</Badge>
                  <span>Created {formatDate(r.created_at)}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["pdf", "markdown", "csv", "json"] as const).map((fmt) => (
                  <a
                    key={fmt}
                    href={`/api/v1/reports/${r.id}/export?format=${fmt}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm" variant="secondary">
                      <Download className="h-3.5 w-3.5" />
                      {fmt.toUpperCase()}
                    </Button>
                  </a>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
