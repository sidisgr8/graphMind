import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, Scale, Trash2 } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api, ApiError } from "@/services/api";
import { formatDate } from "@/utils/helpers";

export function ComparePage() {
  const queryClient = useQueryClient();
  const [selectedPaperIds, setSelectedPaperIds] = useState<string[]>([]);
  const [projectId, setProjectId] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "compare-filter"],
    queryFn: () => api.projects.list(),
  });

  const { data: libraryData } = useQuery({
    queryKey: ["library", "compare-picker", projectId],
    queryFn: () =>
      api.library.list({
        project_id: projectId || undefined,
        page_size: 100,
      }),
  });

  const { data: comparisons } = useQuery({
    queryKey: ["comparisons"],
    queryFn: api.comparisons.list,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.comparisons.create({
        paper_ids: selectedPaperIds,
        project_id: projectId || undefined,
      }),
    onSuccess: (created) => {
      setError(null);
      queryClient.setQueryData<typeof comparisons>(["comparisons"], (old) => [
        created,
        ...(old || []).filter((c) => c.id !== created.id),
      ]);
      setActiveId(created.id);
      setSelectedPaperIds([]);
      queryClient.invalidateQueries({ queryKey: ["comparisons"] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Could not generate comparison.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.comparisons.remove(id),
    onSuccess: (_, id) => {
      if (activeId === id) setActiveId(null);
      queryClient.invalidateQueries({ queryKey: ["comparisons"] });
    },
  });

  const togglePaper = (paperId: string) => {
    setSelectedPaperIds((prev) =>
      prev.includes(paperId)
        ? prev.filter((id) => id !== paperId)
        : prev.length < 6
          ? [...prev, paperId]
          : prev
    );
  };

  // Deduplicate library entries by paper_id for picker
  const uniquePapers = Array.from(
    new Map((libraryData?.items || []).map((e) => [e.paper.id, e.paper])).values()
  );

  const activeComparison =
    (comparisons || []).find((c) => c.id === activeId) || (comparisons || [])[0] || null;

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Synthesis</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Paper comparison</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Compare two or more papers side by side across objectives, methods, datasets, metrics,
          findings, and limitations.
        </p>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">
            Select papers to compare ({selectedPaperIds.length} selected, min 2 / max 6)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setSelectedPaperIds([]);
              }}
              aria-label="Filter papers by project"
              className="h-8 rounded-md border border-line bg-surface px-2.5 text-xs text-ink"
            >
              <option value="">All projects</option>
              {(projectsData?.items || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={selectedPaperIds.length < 2 || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              <Scale className="h-4 w-4" />
              Generate matrix
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {uniquePapers.length < 2 ? (
          <p className="text-xs text-ink-muted">
            Import or upload at least two papers in your{" "}
            <Link to="/library" className="text-accent underline">
              Research Library
            </Link>{" "}
            to generate a comparison matrix.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {uniquePapers.map((p) => {
              const checked = selectedPaperIds.includes(p.id);
              return (
                <label
                  key={p.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs transition-colors ${
                    checked
                      ? "border-accent bg-accent-soft/50 text-ink"
                      : "border-line bg-paper text-ink-muted hover:text-ink"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePaper(p.id)}
                    className="mt-0.5 rounded border-line text-accent"
                  />
                  <span className="line-clamp-2 font-medium">{p.title}</span>
                </label>
              );
            })}
          </div>
        )}
      </Card>

      {(comparisons || []).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(comparisons || []).map((c) => (
            <div
              key={c.id}
              className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs ${
                activeComparison?.id === c.id
                  ? "border-accent bg-accent-soft text-accent font-medium"
                  : "border-line bg-surface text-ink-muted"
              }`}
            >
              <button type="button" onClick={() => setActiveId(c.id)}>
                {c.title}
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(c.id)}
                className="text-ink-subtle hover:text-red-700"
                aria-label="Delete comparison"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {activeComparison && (
        <div className="space-y-4">
          {activeComparison.matrix.warnings.map((w) => (
            <div
              key={w.code}
              className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <span className="font-semibold">
                  {w.code === "PARTIAL_METADATA"
                    ? "Abstract-based comparison"
                    : w.code === "DIFFERENT_DATASETS"
                      ? "Different datasets"
                      : w.code === "DIFFERENT_METRICS"
                        ? "Different metrics"
                        : w.code}
                  :
                </span>{" "}
                {w.message}
              </div>
            </div>
          ))}

          <p className="font-mono text-[10.5px] text-ink-subtle sm:hidden">
            Swipe sideways to compare all papers →
          </p>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-paper">
                  <th className="sticky left-0 z-10 w-44 bg-paper px-4 py-3 font-semibold text-ink-subtle shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)]">
                    Dimension
                  </th>
                  {activeComparison.matrix.papers.map((p) => (
                    <th key={p.id} className="px-4 py-3 font-semibold text-ink">
                      <Link to={`/papers/${p.id}`} className="hover:text-accent hover:underline">
                        {p.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap gap-1 font-normal">
                        {p.year && <Badge tone="neutral">{p.year}</Badge>}
                        <Badge tone={p.has_pdf_analysis ? "teal" : "amber"}>
                          {p.has_pdf_analysis ? "PDF analyzed" : "Metadata only"}
                        </Badge>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {activeComparison.matrix.rows.map((row) => (
                  <tr key={row.dimension} className="align-top">
                    <td className="sticky left-0 z-10 bg-white px-4 py-3 font-medium text-ink shadow-[4px_0_8px_-4px_rgba(15,23,42,0.08)]">
                      {row.label}
                    </td>
                    {row.cells.map((cell) => (
                      <td
                        key={cell.paper_id}
                        className={`px-4 py-3 leading-relaxed ${
                          cell.source_type === "missing"
                            ? "italic text-ink-subtle"
                            : "text-ink-muted"
                        }`}
                      >
                        <p className={cell.source_type === "missing" ? "" : "text-ink/90"}>
                          {cell.value}
                        </p>
                        {cell.page_refs.length > 0 ? (
                          <span className="mt-1 inline-block font-mono text-[10px] text-ink-subtle">
                            PDF · p.{cell.page_refs.join(", ")}
                          </span>
                        ) : cell.source_type === "metadata_abstract" ? (
                          <span className="mt-1 inline-block font-mono text-[10px] text-ink-subtle">
                            From abstract
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-line bg-paper/40 px-4 py-2 text-[11px] text-ink-subtle">
              Saved {formatDate(activeComparison.updated_at)}
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
