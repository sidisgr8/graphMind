import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ExternalLink,
  FileDown,
  Filter,
  Loader2,
  Search,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { MarkdownText } from "@/components/MarkdownText";
import { api, ApiError } from "@/services/api";
import type {
  DiscoveredPaper,
  DiscoverySearchResult,
  ProviderName,
  SortOption,
} from "@/types/api";

const PROVIDER_LABELS: Record<ProviderName, string> = {
  openalex: "OpenAlex",
  crossref: "Crossref",
  europe_pmc: "Europe PMC",
  semantic_scholar: "Semantic Scholar",
  arxiv: "arXiv",
};

export function DiscoverPage() {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();

  const [query, setQuery] = useState(params.get("q") || "");
  const [showFilters, setShowFilters] = useState(false);
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [author, setAuthor] = useState("");
  const [venue, setVenue] = useState("");
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("relevance");
  const [providers, setProviders] = useState<ProviderName[]>([
    "openalex",
    "crossref",
    "europe_pmc",
    "arxiv",
    "semantic_scholar",
  ]);
  const [maxResults, setMaxResults] = useState(60);
  const [targetProjectId, setTargetProjectId] = useState(params.get("project") || "");

  const [searchResult, setSearchResult] = useState<DiscoverySearchResult | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "active-select"],
    queryFn: () => api.projects.list({ status: "active" }),
  });

  const searchMutation = useMutation({
    mutationFn: () =>
      api.discovery.search({
        query: query.trim(),
        year_from: yearFrom ? Number(yearFrom) : undefined,
        year_to: yearTo ? Number(yearTo) : undefined,
        author: author.trim() || undefined,
        venue: venue.trim() || undefined,
        open_access_only: openAccessOnly,
        sort_by: sortBy,
        providers,
        limit_per_provider: Math.min(35, Math.ceil(maxResults / 2)),
        max_results: maxResults,
      }),
    onSuccess: (data) => {
      setSearchResult(data);
      setSearchError(null);
      setSelected(new Set());
      setImportNotice(null);
    },
    onError: (err) => {
      setSearchError(err instanceof ApiError ? err.message : "Paper search failed.");
    },
  });

  const importMutation = useMutation({
    mutationFn: (papers: DiscoveredPaper[]) =>
      api.discovery.importPapers({
        project_id: targetProjectId || null,
        papers,
      }),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ["library"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setImportedIds((prev) => {
        const next = new Set(prev);
        for (const p of vars) next.add(p.temp_id);
        return next;
      });
      setSelected(new Set());
      setImportNotice(
        `Imported ${res.imported_count} new paper${res.imported_count === 1 ? "" : "s"}${
          res.already_present_count > 0
            ? ` (${res.already_present_count} already in selected scope)`
            : ""
        }.`
      );
    },
    onError: (err) => {
      setSearchError(err instanceof ApiError ? err.message : "Import failed.");
    },
  });

  const toggleProvider = (name: ProviderName) => {
    setProviders((prev) => {
      if (prev.includes(name)) {
        return prev.length > 1 ? prev.filter((p) => p !== name) : prev;
      }
      return [...prev, name];
    });
  };

  const toggleSelect = (tempId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) {
      setSearchError("Enter at least 2 characters describing your research topic.");
      return;
    }
    searchMutation.mutate();
  };

  const handleBatchImport = () => {
    if (!searchResult) return;
    const chosen = searchResult.results.filter((p) => selected.has(p.temp_id));
    if (chosen.length > 0) importMutation.mutate(chosen);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">
          Scholarly Discovery
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Discover papers</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Search OpenAlex, Crossref, Europe PMC, arXiv, and Semantic Scholar in parallel with
          automatic deduplication and relevance ranking.
        </p>
      </div>

      <Card className="p-5">
        <form onSubmit={handleSearch} className="space-y-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g., exoplanet biosignatures, sleep memory, or cool roofs"
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                className="shrink-0"
                onClick={() => setShowFilters((v) => !v)}
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filters
              </Button>
              <Button
                type="submit"
                data-tour="discover-search"
                className="flex-1 sm:flex-none"
                disabled={searchMutation.isPending}
              >
                {searchMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Searching…
                  </>
                ) : (
                  "Search literature"
                )}
              </Button>
            </div>
          </div>

          {showFilters && (
            <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label htmlFor="disc-yfrom">Year from</Label>
                <Input
                  id="disc-yfrom"
                  type="number"
                  placeholder="2020"
                  value={yearFrom}
                  onChange={(e) => setYearFrom(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="disc-yto">Year to</Label>
                <Input
                  id="disc-yto"
                  type="number"
                  placeholder="2026"
                  value={yearTo}
                  onChange={(e) => setYearTo(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="disc-author">Author contains</Label>
                <Input
                  id="disc-author"
                  placeholder="e.g., Meadows, Walker"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="disc-venue">Venue contains</Label>
                <Input
                  id="disc-venue"
                  placeholder="e.g., Nature, Astrophysical Journal"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="disc-sort">Sort by</Label>
                <select
                  id="disc-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="relevance">Relevance score</option>
                  <option value="recency">Most recent</option>
                  <option value="citations">Citation count (provider)</option>
                </select>
              </div>
              <div>
                <Label htmlFor="disc-max">Max results</Label>
                <select
                  id="disc-max"
                  value={maxResults}
                  onChange={(e) => setMaxResults(Number(e.target.value))}
                  className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value={30}>Up to 30 papers</option>
                  <option value={60}>Up to 60 papers</option>
                  <option value={100}>Up to 100 papers</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <Label>Academic providers</Label>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {(
                    [
                      "openalex",
                      "crossref",
                      "europe_pmc",
                      "arxiv",
                      "semantic_scholar",
                    ] as ProviderName[]
                  ).map((p) => {
                    const active = providers.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => toggleProvider(p)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-line bg-surface text-ink-muted hover:text-ink"
                        }`}
                      >
                        {PROVIDER_LABELS[p]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-end pb-1.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={openAccessOnly}
                    onChange={(e) => setOpenAccessOnly(e.target.checked)}
                    className="rounded border-line text-accent focus:ring-accent"
                  />
                  Open-access PDFs only
                </label>
              </div>
            </div>
          )}
        </form>
      </Card>

      {searchError && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{searchError}</span>
        </div>
      )}

      {importNotice && (
        <div className="flex items-center gap-2 rounded-md border border-teal/30 bg-teal-soft px-4 py-3 text-xs text-teal">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{importNotice}</span>
        </div>
      )}

      {searchResult && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 rounded-lg border border-line bg-paper/70 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-medium text-ink">Find more &amp; download PDFs:</span>
              {[
                {
                  name: "Google Scholar",
                  url: `https://scholar.google.com/scholar?q=${encodeURIComponent(query.trim())}`,
                },
                {
                  name: "Semantic Scholar",
                  url: `https://www.semanticscholar.org/search?q=${encodeURIComponent(query.trim())}`,
                },
                {
                  name: "arXiv",
                  url: `https://arxiv.org/search/?query=${encodeURIComponent(query.trim())}&searchtype=all`,
                },
                {
                  name: "PubMed",
                  url: `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(query.trim())}`,
                },
                {
                  name: "CORE (OA PDFs)",
                  url: `https://core.ac.uk/search?q=${encodeURIComponent(query.trim())}`,
                },
                {
                  name: "OpenAlex",
                  url: `https://openalex.org/works?default.search=${encodeURIComponent(query.trim())}`,
                },
                {
                  name: "NASA ADS",
                  url: `https://ui.adsabs.harvard.edu/search/q=${encodeURIComponent(query.trim())}`,
                },
              ].map((site) => (
                <a
                  key={site.name}
                  href={site.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:border-accent/50 hover:text-accent"
                >
                  {site.name}
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              ))}
            </div>
            <Link
              to={targetProjectId ? `/projects/${targetProjectId}` : "/library"}
              className="inline-flex shrink-0 items-center gap-1 font-medium text-accent hover:underline"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload PDFs
            </Link>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-lg border border-line bg-surface p-4 lg:flex-row lg:items-center">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-ink">
                {searchResult.total_unique} unique papers
              </span>
              <span className="text-ink-subtle">
                ({searchResult.total_raw} raw · {searchResult.elapsed_ms} ms
                {searchResult.cached ? " · cached" : ""})
              </span>
              {searchResult.provider_statuses.map((st) => (
                <Badge
                  key={st.provider}
                  title={st.message || `${st.latency_ms} ms`}
                  tone={
                    st.status === "ok"
                      ? "teal"
                      : st.status === "rate_limited"
                        ? "neutral"
                        : "amber"
                  }
                >
                  {PROVIDER_LABELS[st.provider]}:{" "}
                  {st.status === "ok"
                    ? `${st.result_count}`
                    : st.status === "rate_limited"
                      ? "busy (skipped)"
                      : st.status}
                </Badge>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={targetProjectId}
                onChange={(e) => setTargetProjectId(e.target.value)}
                aria-label="Import target project"
                className="h-8 max-w-[240px] rounded-md border border-line bg-paper px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                <option value="">General Library</option>
                {(projectsData?.items || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    Project: {p.title}
                  </option>
                ))}
              </select>
              {selected.size > 0 && (
                <Button
                  size="sm"
                  onClick={handleBatchImport}
                  disabled={importMutation.isPending}
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Import selected ({selected.size})
                </Button>
              )}
            </div>
          </div>

          {searchResult.results.length === 0 ? (
            <Card className="p-10 text-center text-sm text-ink-muted">
              No matching papers found. Try broader keywords or adjust your filters.
            </Card>
          ) : (
            <div className="space-y-3">
              {searchResult.results.map((paper) => {
                const isSelected = selected.has(paper.temp_id);
                const isImported = importedIds.has(paper.temp_id);
                const isExpanded = Boolean(expanded[paper.temp_id]);

                return (
                  <Card
                    key={paper.temp_id}
                    className={`p-5 transition-colors ${
                      isSelected ? "border-accent/60 bg-accent-soft/20" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(paper.temp_id)}
                        aria-label={`Select ${paper.title}`}
                        className="mt-1 rounded border-line text-accent focus:ring-accent"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                          <h2 className="text-[15px] font-semibold leading-snug text-ink">
                            {paper.external_url ? (
                              <a
                                href={paper.external_url}
                                target="_blank"
                                rel="noreferrer"
                                className="hover:text-accent hover:underline"
                              >
                                {paper.title}
                              </a>
                            ) : (
                              paper.title
                            )}
                          </h2>
                          {paper.relevance && (
                            <span
                              className="shrink-0 rounded border border-accent/20 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent"
                              title="Internal BM25/title/recency relevance score (distinct from academic citation counts)"
                            >
                              Relevance {paper.relevance.score.toFixed(0)}/100
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-ink-muted">
                          {paper.authors.length > 0
                            ? paper.authors
                                .slice(0, 6)
                                .map((a) => a.name)
                                .join(", ") +
                              (paper.authors.length > 6
                                ? ` +${paper.authors.length - 6} more`
                                : "")
                            : "Authors unavailable"}
                          {paper.publication_year ? ` · ${paper.publication_year}` : ""}
                          {paper.venue ? ` · ${paper.venue}` : ""}
                        </p>

                        {paper.abstract && (
                          <div>
                            <div
                              className={`text-xs leading-relaxed text-ink-muted ${
                                isExpanded ? "" : "line-clamp-3"
                              }`}
                            >
                              <MarkdownText content={paper.abstract} className="space-y-1" />
                            </div>
                            {paper.abstract.length > 340 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpanded((prev) => ({
                                    ...prev,
                                    [paper.temp_id]: !prev[paper.temp_id],
                                  }))
                                }
                                className="mt-1 text-[11px] font-medium text-accent hover:underline"
                              >
                                {isExpanded ? "Show less" : "Show full abstract"}
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {paper.sources.map((src) => (
                            <Badge key={src} tone="neutral">
                              {PROVIDER_LABELS[src]}
                            </Badge>
                          ))}
                          {paper.citation_count !== null && paper.citation_count !== undefined && (
                            <Badge tone="teal">
                              {paper.citation_count.toLocaleString()} citations
                              {paper.citation_source ? ` (${paper.citation_source})` : ""}
                            </Badge>
                          )}
                          {paper.is_open_access && <Badge tone="accent">Open access</Badge>}
                          {paper.doi && (
                            <span className="font-mono text-[10px] text-ink-subtle">
                              DOI: {paper.doi}
                            </span>
                          )}
                        </div>

                        {paper.relevance && paper.relevance.reasons.length > 0 && (
                          <p className="text-[11px] text-ink-subtle">
                            <span className="font-medium text-ink-muted">Why ranked:</span>{" "}
                            {paper.relevance.reasons.join(" · ")}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-2">
                          <Button
                            size="sm"
                            variant={isImported ? "secondary" : "primary"}
                            disabled={importMutation.isPending || isImported}
                            onClick={() => importMutation.mutate([paper])}
                          >
                            {isImported ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Imported
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3.5 w-3.5" />
                                Import
                              </>
                            )}
                          </Button>
                          {paper.open_access_pdf_url &&
                            paper.open_access_pdf_url !== paper.external_url && (
                              <a
                                href={paper.open_access_pdf_url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Button size="sm" variant="secondary">
                                  <FileDown className="h-3.5 w-3.5" />
                                  Open PDF
                                </Button>
                              </a>
                            )}
                          {paper.external_url && (
                            <a href={paper.external_url} target="_blank" rel="noreferrer">
                              <Button size="sm" variant="ghost">
                                <ExternalLink className="h-3.5 w-3.5" />
                                Source
                              </Button>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!searchResult && !searchMutation.isPending && (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <Filter className="h-8 w-8 text-ink-subtle" />
          <h3 className="mt-3 text-sm font-semibold text-ink">
            Enter a research topic to query real scholarly APIs
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
            Results come directly from OpenAlex, Semantic Scholar, and arXiv. Duplicate records are
            merged by DOI, provider ID, and title similarity.
          </p>
        </Card>
      )}
    </div>
  );
}
