import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, SearchCode } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";

export function GapsPage() {
  const qc = useQueryClient();
  const { data: gaps } = useQuery({ queryKey: ["gaps"], queryFn: () => api.gaps.list() });

  const analyzeMutation = useMutation({
    mutationFn: () => api.gaps.analyze(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gaps"] }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "open" | "investigating" | "dismissed" | "converted" }) =>
      api.gaps.updateStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gaps"] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Discovery</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Research gaps</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Potential opportunities derived from repeated limitations and sparse Model × Dataset cells.
          </p>
        </div>
        <Button onClick={() => analyzeMutation.mutate()} disabled={analyzeMutation.isPending}>
          {analyzeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Analyze library for gaps
        </Button>
      </div>

      {(gaps || []).length === 0 ? (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <SearchCode className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No gaps analyzed yet</p>
          <p className="mt-1 max-w-md text-xs text-ink-muted">
            Upload and analyze PDFs in your library, then run gap analysis to surface repeated
            limitations and under-explored combinations.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {(gaps || []).map((g) => (
            <Card key={g.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{g.gap_type.replaceAll("_", " ")}</Badge>
                  <Badge tone={g.confidence === "high" ? "teal" : g.confidence === "medium" ? "amber" : "neutral"}>
                    {g.confidence} confidence
                  </Badge>
                </div>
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
              </div>
              <h2 className="font-serif text-lg font-medium text-ink">{g.title}</h2>
              <p className="text-sm text-ink-muted">{g.statement}</p>
              {g.supporting_evidence.length > 0 && (
                <ul className="space-y-1 rounded border border-line bg-paper p-3 text-xs text-ink-muted">
                  {g.supporting_evidence.map((ev, i) => (
                    <li key={i}>• {ev}</li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] italic text-ink-subtle">{g.limitations_note}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
