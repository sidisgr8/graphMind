import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  FileDown,
  Loader2,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import type { ChunkSearchHit, ReadingStatus, StoredPaper } from "@/types/api";
import { formatAPA, formatBibTeX, formatIEEE } from "@/utils/citations";
import { formatDate, safeHttpUrl } from "@/utils/helpers";

export function LibraryPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyCitation = async (paper: StoredPaper) => {
    const style = user?.preferences?.citation_style || "apa";
    const formatted =
      style === "ieee"
        ? formatIEEE(paper)
        : style === "bibtex"
          ? formatBibTeX(paper)
          : formatAPA(paper);
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedId(paper.id);
      setTimeout(() => setCopiedId((prev) => (prev === paper.id ? null : prev)), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("");
  const [readingStatus, setReadingStatus] = useState<string>("");
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [chunkQuery, setChunkQuery] = useState("");
  const [chunkHits, setChunkHits] = useState<ChunkSearchHit[] | null>(null);

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "library-filter"],
    queryFn: () => api.projects.list(),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["library", projectId, search, readingStatus, bookmarkedOnly],
    queryFn: () =>
      api.library.list({
        project_id: projectId || undefined,
        search: search || undefined,
        reading_status: (readingStatus as ReadingStatus) || undefined,
        bookmarked: bookmarkedOnly ? true : undefined,
      }),
  });

  const uploadMutation = useMutation({
    mutationFn: (files: File[]) => api.library.uploadPdfs(files, projectId || undefined),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["library"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setUploadError(null);
      setUploadNotice(
        `Queued ${res.uploaded_count} PDF${res.uploaded_count === 1 ? "" : "s"} for extraction & indexing${
          res.duplicate_count > 0 ? ` (${res.duplicate_count} duplicate skipped)` : ""
        }. Open a paper to inspect live status and extracted analysis.`
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (err) => {
      setUploadNotice(null);
      setUploadError(err instanceof ApiError ? err.message : "PDF upload failed.");
    },
  });

  const chunkSearchMutation = useMutation({
    mutationFn: () =>
      api.library.searchChunks({
        query: chunkQuery.trim(),
        project_id: projectId || undefined,
        mode: "hybrid",
        top_k: 6,
      }),
    onSuccess: (hits) => setChunkHits(hits),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: { is_bookmarked?: boolean; reading_status?: ReadingStatus };
    }) => api.library.update(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["library"] }),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.library.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["library"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length > 0) {
      uploadMutation.mutate(selectedFiles);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div className="min-w-0 max-w-xl">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-serif text-[28px] font-semibold leading-tight tracking-tight text-ink">
              Research Library
            </h1>
            {data && (
              <span className="rounded border border-line bg-surface px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-ink-muted">
                {data.total} paper{data.total === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            Manage imported scholarly metadata, private uploaded PDFs, reading progress, and
            citations.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={handleFilesSelected}
          />
          <Button
            variant="secondary"
            disabled={uploadMutation.isPending}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploadMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <Upload className="h-4 w-4 text-ink-muted" />
                Upload PDFs
              </>
            )}
          </Button>
          <Link to="/discover">
            <Button>
              <Compass className="h-4 w-4" />
              Discover papers
            </Button>
          </Link>
        </div>
      </header>

      {uploadNotice && (
        <div className="flex items-center gap-2 rounded-md border border-teal/30 bg-teal-soft px-4 py-3 text-xs text-teal">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{uploadNotice}</span>
        </div>
      )}
      {uploadError && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      <Card className="p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (chunkQuery.trim().length >= 2) chunkSearchMutation.mutate();
          }}
          className="flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <BookOpen className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-teal" />
            <Input
              value={chunkQuery}
              onChange={(e) => setChunkQuery(e.target.value)}
              placeholder="Search passages across your imported abstracts and uploaded PDFs…"
              className="bg-paper pl-9 focus:bg-surface"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            className="border-accent/25 bg-accent-soft text-accent hover:bg-accent hover:text-surface"
            disabled={chunkSearchMutation.isPending}
          >
            Search passages
          </Button>
          {chunkHits && (
            <Button type="button" variant="ghost" onClick={() => setChunkHits(null)}>
              Clear
            </Button>
          )}
        </form>
        {!chunkHits && (
          <p className="mt-2 font-mono text-[11px] text-ink-subtle">
            Hybrid BM25 + semantic search inside indexed PDFs and abstracts
          </p>
        )}
        {chunkHits && (
          <div className="mt-4 space-y-2.5 border-t border-line pt-4">
            {chunkHits.length === 0 ? (
              <p className="text-xs text-ink-subtle">No matching passages found in your PDFs.</p>
            ) : (
              chunkHits.map((hit) => (
                <div key={hit.chunk_id} className="rounded-md border border-line bg-paper p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <Link
                      to={`/papers/${hit.paper_id}`}
                      className="font-semibold text-accent hover:underline"
                    >
                      {hit.paper_title}
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <Badge tone="neutral">
                        p. {hit.page_start}
                        {hit.page_end > hit.page_start ? `–${hit.page_end}` : ""}
                      </Badge>
                      {hit.section_heading && <Badge tone="accent">{hit.section_heading}</Badge>}
                      <Badge tone="teal">{hit.retrieval_sources.join("+")}</Badge>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted line-clamp-3">
                    {hit.content}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </Card>

      <div className="flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter library by title, abstract, or venue…"
            className="pl-9"
          />
        </div>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          aria-label="Filter by project"
          className="h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
        >
          <option value="">All projects</option>
          {(projectsData?.items || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <select
          value={readingStatus}
          onChange={(e) => setReadingStatus(e.target.value)}
          aria-label="Filter by reading status"
          className="h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="unread">Unread</option>
          <option value="reading">Reading</option>
          <option value="reviewed">Reviewed</option>
        </select>
        <Button
          type="button"
          variant={bookmarkedOnly ? "primary" : "secondary"}
          onClick={() => setBookmarkedOnly((v) => !v)}
        >
          <Bookmark className="h-4 w-4" />
          Bookmarked
        </Button>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-ink-muted">Loading library…</Card>
      ) : data && data.items.length > 0 ? (
        <div className="space-y-3">
          {data.items.map((entry) => {
            const citationLabel = (user?.preferences?.citation_style || "APA").toUpperCase();
            return (
              <article
                key={entry.id}
                className="gm-card-hover rounded-lg border border-line bg-surface p-5 hover:border-accent/35"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.project_title && <Badge tone="accent">{entry.project_title}</Badge>}
                      {entry.paper.is_private_upload ? (
                        <Badge tone="teal">Private PDF</Badge>
                      ) : (
                        <Badge tone="neutral">Metadata</Badge>
                      )}
                      {entry.paper.citation_count !== null &&
                        entry.paper.citation_count !== undefined && (
                          <span className="rounded border border-line bg-paper px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                            {entry.paper.citation_count.toLocaleString()} citations
                          </span>
                        )}
                      <span className="rounded border border-line bg-paper px-2 py-0.5 font-mono text-[11px] text-ink-subtle">
                        {entry.import_source}
                      </span>
                    </div>

                    <h2 className="mt-2.5 font-serif text-[18px] font-semibold leading-snug text-ink">
                      <Link
                        to={`/papers/${entry.paper.id}`}
                        className="hover:text-accent hover:underline"
                      >
                        {entry.paper.title}
                      </Link>
                    </h2>

                    <p className="mt-1 text-[13px] text-ink-muted">
                      {entry.paper.authors.length > 0
                        ? entry.paper.authors
                            .slice(0, 5)
                            .map((a) => a.author_name)
                            .join(", ")
                        : entry.paper.is_private_upload
                          ? "Uploaded PDF"
                          : "Authors unavailable"}
                      {entry.paper.publication_year ? (
                        <>
                          {" · "}
                          <span className="font-medium text-ink">
                            {entry.paper.publication_year}
                          </span>
                        </>
                      ) : null}
                      {entry.paper.venue ? (
                        <>
                          {" · "}
                          <span className="italic">{entry.paper.venue}</span>
                        </>
                      ) : null}
                      {entry.paper.doi ? (
                        <>
                          {" · "}
                          <span className="font-mono text-xs text-ink-subtle">
                            DOI: {entry.paper.doi}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <select
                      value={entry.reading_status}
                      aria-label="Reading status"
                      onChange={(e) =>
                        updateMutation.mutate({
                          id: entry.id,
                          body: { reading_status: e.target.value as ReadingStatus },
                        })
                      }
                      className={`h-8 rounded-md border px-2.5 text-xs font-medium focus:border-accent focus:outline-none ${
                        entry.reading_status === "reviewed"
                          ? "border-teal/30 bg-teal-soft text-teal"
                          : "border-line bg-paper text-ink"
                      }`}
                    >
                      <option value="unread">Unread</option>
                      <option value="reading">Reading</option>
                      <option value="reviewed">Reviewed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        updateMutation.mutate({
                          id: entry.id,
                          body: { is_bookmarked: !entry.is_bookmarked },
                        })
                      }
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                        entry.is_bookmarked
                          ? "border-accent/25 bg-accent-soft text-accent"
                          : "border-line bg-surface text-ink-subtle hover:text-ink"
                      }`}
                      aria-label="Toggle bookmark"
                      title={entry.is_bookmarked ? "Remove bookmark" : "Bookmark paper"}
                    >
                      <Bookmark
                        className={`h-3.5 w-3.5 ${entry.is_bookmarked ? "fill-current" : ""}`}
                      />
                    </button>
                  </div>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyCitation(entry.paper)}
                      className="inline-flex h-7 items-center gap-1.5 rounded border border-line bg-paper px-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface"
                      aria-label="Copy citation"
                    >
                      {copiedId === entry.paper.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-teal" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-ink-muted" />
                          <span>Copy {citationLabel}</span>
                        </>
                      )}
                    </button>
                    {safeHttpUrl(entry.paper.open_access_pdf_url) &&
                      entry.paper.open_access_pdf_url !== entry.paper.external_url && (
                        <a
                          href={safeHttpUrl(entry.paper.open_access_pdf_url)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-7 items-center gap-1.5 rounded border border-line bg-paper px-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface"
                        >
                          <FileDown className="h-3.5 w-3.5 text-teal" />
                          <span>Open PDF</span>
                        </a>
                      )}
                    {safeHttpUrl(entry.paper.external_url) && (
                      <a
                        href={safeHttpUrl(entry.paper.external_url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1.5 rounded border border-line bg-paper px-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-ink-muted" />
                        <span>Open source</span>
                      </a>
                    )}
                    <span className="ml-1 text-[11px] text-ink-subtle">
                      Added {formatDate(entry.added_at)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeMutation.mutate(entry.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-ink-subtle transition-colors hover:text-red-ink"
                    aria-label="Remove from library"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <BookOpen className="h-8 w-8 text-ink-subtle" />
          <h3 className="mt-3 text-sm font-semibold text-ink">Your research library is empty</h3>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
            Upload your own research PDFs or discover papers from OpenAlex, Semantic Scholar, and
            arXiv.
          </p>
          <div className="mt-4 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
              Upload PDF
            </Button>
            <Link to="/discover">
              <Button size="sm">Discover papers</Button>
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
