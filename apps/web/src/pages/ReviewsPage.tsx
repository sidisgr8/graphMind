import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Check, Copy, FileDown, FileText, Loader2, Trash2 } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { MarkdownText } from "@/components/MarkdownText";
import { api, ApiError } from "@/services/api";

export function ReviewsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [topic, setTopic] = useState("");
  const [projectId, setProjectId] = useState("");
  const [depth, setDepth] = useState<"concise" | "standard" | "deep">("standard");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportReportMutation = useMutation({
    mutationFn: (reviewId: string) =>
      api.reports.create({ report_type: "literature_review", source_id: reviewId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reports"] });
      navigate("/reports");
    },
  });

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "reviews-select"],
    queryFn: () => api.projects.list(),
  });
  const { data: reviews } = useQuery({ queryKey: ["reviews"], queryFn: api.reviews.list });

  const createMutation = useMutation({
    mutationFn: () =>
      api.reviews.create({
        topic: topic.trim(),
        project_id: projectId || undefined,
        depth,
      }),
    onSuccess: (created) => {
      setError(null);
      setTopic("");
      setActiveId(created.id);
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Generation failed."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.reviews.remove(id),
    onSuccess: (_, id) => {
      if (activeId === id) setActiveId(null);
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const active = (reviews || []).find((r) => r.id === activeId) || (reviews || [])[0] || null;

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Synthesis</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Literature reviews</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Generate structured, citation-backed reviews from your collected papers.
        </p>
      </div>

      <Card className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (topic.trim().length >= 2) createMutation.mutate();
          }}
          className="grid gap-3 md:grid-cols-12 md:items-end"
        >
          <div className="md:col-span-5">
            <Label htmlFor="rev-topic">Review topic</Label>
            <Input
              id="rev-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Exoplanet Biosignatures, Sleep Consolidation, or Cool Roofs"
            />
          </div>
          <div className="md:col-span-3">
            <Label htmlFor="rev-proj">Project scope</Label>
            <select
              id="rev-proj"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="">Entire library</option>
              {(projectsData?.items || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="rev-depth">Depth</Label>
            <select
              id="rev-depth"
              value={depth}
              onChange={(e) => setDepth(e.target.value as typeof depth)}
              className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="concise">Concise</option>
              <option value="standard">Standard</option>
              <option value="deep">Deep</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <Button
              type="submit"
              className="w-full"
              disabled={createMutation.isPending || topic.trim().length < 2}
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Generate
            </Button>
          </div>
        </form>
        {error && (
          <p className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}
      </Card>

      {(reviews || []).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(reviews || []).map((r) => (
            <div
              key={r.id}
              className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs ${
                active?.id === r.id
                  ? "border-accent bg-accent-soft font-medium text-accent"
                  : "border-line bg-surface text-ink-muted"
              }`}
            >
              <button type="button" onClick={() => setActiveId(r.id)}>
                {r.title}
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(r.id)}
                className="text-ink-subtle hover:text-red-700"
                aria-label="Delete review"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {active ? (
        <Card className="space-y-6 p-6">
          <div className="space-y-2 border-b border-line pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">Draft synthesis</Badge>
                <span className="text-xs text-ink-subtle">
                  {active.paper_ids.length} paper{active.paper_ids.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const md = [
                      `# ${active.title}`,
                      ...active.sections.map((s) => `## ${s.title}\n\n${s.content_md}`),
                      `## References\n\n${active.references.map((r) => `- ${r}`).join("\n")}`,
                    ].join("\n\n");
                    await navigator.clipboard.writeText(md);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-teal" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Markdown
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={exportReportMutation.isPending}
                  onClick={() => exportReportMutation.mutate(active.id)}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Save to Reports
                </Button>
              </div>
            </div>
            <h2 className="font-serif text-2xl font-semibold text-ink">{active.title}</h2>
            <p className="text-xs text-ink-subtle">
              Generated from papers in your workspace — verify key claims against the cited
              sources below.
            </p>
          </div>
          {active.sections.map((sec) => (
            <section key={sec.key} className="space-y-2">
              <h3 className="font-serif text-lg font-medium text-ink">{sec.title}</h3>
              <MarkdownText content={sec.content_md} className="text-sm text-ink-muted" />
            </section>
          ))}
          <section className="border-t border-line pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              References ({active.references.length})
            </h3>
            <ul className="mt-2 space-y-1 text-xs text-ink-muted">
              {active.references.map((ref, i) => (
                <li key={i}>{ref}</li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] italic text-ink-subtle">{active.disclaimer}</p>
          </section>
        </Card>
      ) : (
        <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <FileText className="h-8 w-8 text-ink-subtle" />
          <p className="mt-3 text-sm font-medium text-ink">No literature reviews yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Select a project (or entire library) and enter a topic above to generate a review.
          </p>
        </Card>
      )}
    </div>
  );
}
