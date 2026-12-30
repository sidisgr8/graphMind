import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { api } from "@/services/api";
import type { AnalysisItem } from "@/types/api";
import { downloadBibTeX, formatAPA, formatBibTeX, formatIEEE } from "@/utils/citations";
import { formatDate } from "@/utils/helpers";

function AnalysisList({ title, items }: { title: string; items: AnalysisItem[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">{title}</h3>
      <ul className="mt-2 space-y-2">
        {items.map((item, idx) => (
          <li key={idx} className="text-sm leading-relaxed text-ink">
            <span>{item.statement}</span>
            {(item.page_ref || item.section) && (
              <span className="ml-2 font-mono text-[11px] text-ink-subtle">
                [{item.section ? `${item.section}` : ""}
                {item.page_ref ? ` · p.${item.page_ref}` : ""}]
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PaperDetailPage() {
  const { paperId } = useParams<{ paperId: string }>();
  const queryClient = useQueryClient();
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"overview" | "analysis" | "chunks" | "notes">("overview");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [notePage, setNotePage] = useState("");
  const [copiedCite, setCopiedCite] = useState<string | null>(null);

  const uploadPdfMutation = useMutation({
    mutationFn: (files: File[]) => api.library.uploadPdfs(files),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["paper-files", paperId] });
      queryClient.invalidateQueries({ queryKey: ["paper-analysis", paperId] });
      queryClient.invalidateQueries({ queryKey: ["library"] });
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    },
  });

  const handleCopyCite = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCite(label);
      setTimeout(() => setCopiedCite((prev) => (prev === label ? null : prev)), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const { data: paper, isLoading, isError } = useQuery({
    queryKey: ["paper", paperId],
    queryFn: () => api.discovery.getPaper(paperId!),
    enabled: Boolean(paperId),
  });

  const { data: files } = useQuery({
    queryKey: ["paper-files", paperId],
    queryFn: () => api.library.getFiles(paperId!),
    enabled: Boolean(paperId),
    refetchInterval: (query) => {
      const list = query.state.data || [];
      return list.some((f) => !["completed", "failed"].includes(f.processing_status)) ? 1500 : false;
    },
  });

  const { data: analysisData } = useQuery({
    queryKey: ["paper-analysis", paperId],
    queryFn: () => api.library.getAnalysis(paperId!),
    enabled: Boolean(paperId),
    retry: false,
  });

  const { data: chunks } = useQuery({
    queryKey: ["paper-chunks", paperId],
    queryFn: () => api.library.getChunks(paperId!),
    enabled: Boolean(paperId) && tab === "chunks",
  });

  const { data: notes } = useQuery({
    queryKey: ["paper-notes", paperId],
    queryFn: () => api.library.listNotes(paperId!),
    enabled: Boolean(paperId) && tab === "notes",
  });

  const regenMutation = useMutation({
    mutationFn: () => api.library.regenerateAnalysis(paperId!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["paper-analysis", paperId] }),
  });

  const retryMutation = useMutation({
    mutationFn: () => api.library.retryProcessing(paperId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["paper-files", paperId] });
      queryClient.invalidateQueries({ queryKey: ["paper-analysis", paperId] });
    },
  });

  const createNoteMutation = useMutation({
    mutationFn: () =>
      api.library.createNote(paperId!, {
        title: noteTitle.trim(),
        content_md: noteBody.trim(),
        page_ref: notePage ? Number(notePage) : undefined,
      }),
    onSuccess: () => {
      setNoteTitle("");
      setNoteBody("");
      setNotePage("");
      queryClient.invalidateQueries({ queryKey: ["paper-notes", paperId] });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (id: string) => api.library.deleteNote(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["paper-notes", paperId] }),
  });

  if (isLoading) return <p className="text-sm text-ink-muted">Loading paper details…</p>;
  if (isError || !paper) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-ink">Paper not found or access denied.</p>
        <Link to="/library" className="mt-3 inline-block text-xs text-accent hover:underline">
          Back to library
        </Link>
      </Card>
    );
  }

  const latestFile = files && files.length > 0 ? files[0] : null;

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        to="/library"
        className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to library
      </Link>

      <div className="space-y-3 border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-2">
          {paper.publication_year && <Badge tone="neutral">{paper.publication_year}</Badge>}
          {paper.venue && <Badge tone="accent">{paper.venue}</Badge>}
          {paper.citation_count !== null && paper.citation_count !== undefined && (
            <Badge tone="teal">
              {paper.citation_count.toLocaleString()} citations
              {paper.citation_source ? ` · ${paper.citation_source}` : ""}
            </Badge>
          )}
          {paper.is_private_upload && <Badge tone="teal">Private PDF upload</Badge>}
          {latestFile && (
            <Badge
              tone={
                latestFile.processing_status === "completed"
                  ? "teal"
                  : latestFile.processing_status === "failed"
                    ? "red"
                    : "amber"
              }
            >
              Pipeline: {latestFile.processing_status} ({latestFile.processing_progress}%)
            </Badge>
          )}
        </div>

        <h1 className="font-serif text-3xl font-semibold leading-tight text-ink">{paper.title}</h1>
        <p className="text-sm text-ink-muted">
          {paper.authors.length > 0
            ? paper.authors.map((a) => a.author_name).join(", ")
            : "Authors unavailable"}
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          {latestFile && (
            <a href={`/api/v1/library/${paper.id}/file`} target="_blank" rel="noreferrer">
              <Button size="sm">
                <FileDown className="h-4 w-4" />
                Open uploaded PDF
              </Button>
            </a>
          )}
          {latestFile && latestFile.processing_status === "failed" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => retryMutation.mutate()}
              disabled={retryMutation.isPending}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry processing
            </Button>
          )}
          {paper.open_access_pdf_url && (
            <a href={paper.open_access_pdf_url} target="_blank" rel="noreferrer">
              <Button size="sm" variant="secondary">
                <FileDown className="h-4 w-4" />
                Open-access PDF
              </Button>
            </a>
          )}
          {paper.external_url && (
            <a href={paper.external_url} target="_blank" rel="noreferrer">
              <Button size="sm" variant="ghost">
                <ExternalLink className="h-4 w-4" />
                View source
              </Button>
            </a>
          )}
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadPdfMutation.mutate([f]);
            }}
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={uploadPdfMutation.isPending}
            onClick={() => pdfInputRef.current?.click()}
          >
            {uploadPdfMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            Upload PDF
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
            Cite:
          </span>
          {(
            [
              ["APA", formatAPA(paper)],
              ["IEEE", formatIEEE(paper)],
              ["BibTeX", formatBibTeX(paper)],
            ] as const
          ).map(([fmt, text]) => (
            <button
              key={fmt}
              type="button"
              onClick={() => handleCopyCite(fmt, text)}
              className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
            >
              {copiedCite === fmt ? (
                <>
                  <Check className="h-3 w-3 text-teal" />
                  Copied {fmt}
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy {fmt}
                </>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => downloadBibTeX(paper)}
            className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
          >
            <Download className="h-3 w-3" />
            .bib
          </button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-line">
        {(
          [
            ["overview", "Overview"],
            ["analysis", "Structured analysis"],
            ["chunks", "Extracted chunks"],
            ["notes", "Notes"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
              tab === key
                ? "border-accent text-accent"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-4">
          <Card className="p-6">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              Abstract
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink">
              {paper.abstract || "No abstract extracted or supplied by scholarly metadata."}
            </p>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="p-5 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                Identifiers &amp; file info
              </h2>
              <dl className="space-y-1.5 text-xs">
                {paper.doi && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-subtle">DOI</dt>
                    <dd className="font-mono text-ink truncate">{paper.doi}</dd>
                  </div>
                )}
                {paper.arxiv_id && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-subtle">arXiv</dt>
                    <dd className="font-mono text-ink">{paper.arxiv_id}</dd>
                  </div>
                )}
                {latestFile && (
                  <>
                    <div className="flex justify-between gap-4">
                      <dt className="text-ink-subtle">Pages</dt>
                      <dd className="font-mono text-ink">{latestFile.page_count ?? "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-ink-subtle">File size</dt>
                      <dd className="font-mono text-ink">
                        {(latestFile.file_size_bytes / 1024).toFixed(1)} KB
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </Card>
            <Card className="p-5 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                Topics
              </h2>
              {paper.topics.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {paper.topics.map((t) => (
                    <Badge key={t} tone="neutral">
                      {t}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-subtle">No topic labels recorded.</p>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "analysis" && (
        <div className="space-y-4">
          {!analysisData ? (
            <Card className="p-8 text-center text-sm text-ink-muted">
              No structured analysis yet. Upload a PDF for this paper to run extraction and
              10-field analysis.
            </Card>
          ) : (
            <Card className="p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div>
                  <Badge tone="accent">{analysisData.analysis_mode}</Badge>
                  <p className="mt-1.5 text-xs text-ink-subtle">
                    {analysisData.analysis.disclaimer}
                  </p>
                </div>
                {latestFile && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => regenMutation.mutate()}
                    disabled={regenMutation.isPending}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Regenerate
                  </Button>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                  Short summary
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink">
                  {analysisData.analysis.short_summary}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Models / algorithms
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {analysisData.analysis.models_or_algorithms.length > 0 ? (
                      analysisData.analysis.models_or_algorithms.map((m) => (
                        <Badge key={m} tone="neutral">
                          {m}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-ink-subtle">None detected</span>
                    )}
                  </div>
                </div>
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Datasets
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {analysisData.analysis.datasets.length > 0 ? (
                      analysisData.analysis.datasets.map((d) => (
                        <Badge key={d} tone="accent">
                          {d}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-ink-subtle">None detected</span>
                    )}
                  </div>
                </div>
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Metrics
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {analysisData.analysis.evaluation_metrics.length > 0 ? (
                      analysisData.analysis.evaluation_metrics.map((m) => (
                        <Badge key={m} tone="teal">
                          {m}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-ink-subtle">None detected</span>
                    )}
                  </div>
                </div>
              </div>

              <AnalysisList title="Research problem" items={analysisData.analysis.research_problem} />
              <AnalysisList title="Objective" items={analysisData.analysis.research_objective} />
              <AnalysisList
                title="Proposed methodology"
                items={analysisData.analysis.proposed_methodology}
              />
              <AnalysisList title="Key findings" items={analysisData.analysis.key_findings} />
              <AnalysisList title="Limitations" items={analysisData.analysis.limitations} />
              <AnalysisList title="Future work" items={analysisData.analysis.future_work} />
              <AnalysisList
                title="Key contributions"
                items={analysisData.analysis.key_contributions}
              />

              {analysisData.analysis.important_references.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    Extracted references ({analysisData.references_count})
                  </h3>
                  <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                    {analysisData.analysis.important_references.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {tab === "chunks" && (
        <div className="space-y-3">
          {!chunks || chunks.length === 0 ? (
            <Card className="p-8 text-center text-sm text-ink-muted">
              No extracted chunks available yet. Upload a PDF to generate indexed passages.
            </Card>
          ) : (
            chunks.map((c) => (
              <Card key={c.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-ink-subtle">Chunk #{c.chunk_index + 1}</span>
                  <div className="flex items-center gap-1.5">
                    {c.section_heading && <Badge tone="accent">{c.section_heading}</Badge>}
                    <Badge tone="neutral">
                      p. {c.page_start}
                      {c.page_end > c.page_start ? `–${c.page_end}` : ""}
                    </Badge>
                    <Badge tone="teal">{c.token_count} tok</Badge>
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-ink">
                  {c.content}
                </p>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === "notes" && (
        <div className="space-y-4">
          <Card className="p-5 space-y-3">
            <h2 className="font-serif text-lg font-medium text-ink">Add research note</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-3">
                <Label htmlFor="note-title">Title</Label>
                <Input
                  id="note-title"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="e.g., Baseline comparison caveat"
                />
              </div>
              <div>
                <Label htmlFor="note-page">Page (opt.)</Label>
                <Input
                  id="note-page"
                  type="number"
                  min={1}
                  value={notePage}
                  onChange={(e) => setNotePage(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="note-body">Note</Label>
              <Textarea
                id="note-body"
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Write observations, caveats, or quotes with page numbers…"
              />
            </div>
            <div className="flex justify-end">
              <Button
                size="sm"
                disabled={!noteTitle.trim() || !noteBody.trim() || createNoteMutation.isPending}
                onClick={() => createNoteMutation.mutate()}
              >
                Save note
              </Button>
            </div>
          </Card>

          {(notes || []).map((n) => (
            <Card key={n.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    {n.title}
                    {n.page_ref && (
                      <span className="ml-2 font-mono text-[11px] text-ink-subtle">
                        p.{n.page_ref}
                      </span>
                    )}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">
                    {n.content_md}
                  </p>
                  <p className="mt-2 text-[11px] text-ink-subtle">{formatDate(n.updated_at)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteNoteMutation.mutate(n.id)}
                  className="rounded p-1.5 text-ink-muted hover:bg-red-50 hover:text-red-700"
                  aria-label="Delete note"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
