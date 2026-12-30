export interface UserPreferences {
  default_llm_provider: string;
  default_retrieval_mode: "adaptive" | "vector" | "hybrid" | "graph";
  citation_style: "apa" | "ieee" | "mla" | "bibtex";
  onboarding_completed: boolean;
  theme: "light" | "dark";
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  institution: string | null;
  avatar_url: string | null;
  role: string;
  is_email_verified: boolean;
  created_at: string;
  preferences: UserPreferences | null;
}

export interface AuthResponse {
  user: User;
  csrf_token: string | null;
  verification_required?: boolean;
  message?: string | null;
  dev_verification_token?: string | null;
}

export interface SessionItem {
  id: string;
  device_info: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface ResearchProject {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  research_question: string | null;
  domain: string | null;
  status: "active" | "archived";
  paper_count: number;
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface DashboardSummary {
  counts: {
    projects: number;
    papers_collected: number;
    investigations: number;
    literature_reviews: number;
    reports: number;
  };
  recent_projects: ResearchProject[];
  platform_phase: number;
}

export interface ApiErrorPayload {
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    request_id?: string | null;
  };
}

export type ProviderName =
  | "openalex"
  | "crossref"
  | "europe_pmc"
  | "semantic_scholar"
  | "arxiv";
export type SortOption = "relevance" | "recency" | "citations";
export type ReadingStatus = "unread" | "reading" | "reviewed";

export interface AuthorInfo {
  name: string;
  orcid?: string | null;
  affiliation?: string | null;
}

export interface RelevanceBreakdown {
  score: number;
  bm25_score: number;
  title_match_ratio: number;
  recency_score: number;
  reasons: string[];
}

export interface DiscoveredPaper {
  temp_id: string;
  title: string;
  abstract?: string | null;
  authors: AuthorInfo[];
  publication_year?: number | null;
  publication_date?: string | null;
  venue?: string | null;
  doi?: string | null;
  openalex_id?: string | null;
  semantic_scholar_id?: string | null;
  arxiv_id?: string | null;
  citation_count?: number | null;
  citation_source?: string | null;
  is_open_access: boolean;
  open_access_pdf_url?: string | null;
  external_url?: string | null;
  topics: string[];
  sources: ProviderName[];
  relevance?: RelevanceBreakdown | null;
}

export interface ProviderStatus {
  provider: ProviderName;
  status: "ok" | "rate_limited" | "timeout" | "error";
  result_count: number;
  latency_ms: number;
  message?: string | null;
}

export interface DiscoverySearchResult {
  query: string;
  total_unique: number;
  total_raw: number;
  cached: boolean;
  elapsed_ms: number;
  provider_statuses: ProviderStatus[];
  results: DiscoveredPaper[];
}

export interface StoredPaper {
  id: string;
  title: string;
  abstract?: string | null;
  authors: Array<{
    author_name: string;
    author_order: number;
    orcid?: string | null;
    affiliation?: string | null;
  }>;
  publication_year?: number | null;
  publication_date?: string | null;
  venue?: string | null;
  doi?: string | null;
  openalex_id?: string | null;
  semantic_scholar_id?: string | null;
  arxiv_id?: string | null;
  citation_count?: number | null;
  citation_source?: string | null;
  is_open_access: boolean;
  open_access_pdf_url?: string | null;
  external_url?: string | null;
  topics: string[];
  is_private_upload: boolean;
  created_at: string;
}

export interface LibraryEntry {
  id: string;
  paper_id: string;
  project_id?: string | null;
  project_title?: string | null;
  import_source: string;
  is_bookmarked: boolean;
  reading_status: ReadingStatus;
  relevance_score?: number | null;
  relevance_reasons: string[];
  added_at: string;
  paper: StoredPaper;
}

export interface DiscoveryImportResponse {
  imported_count: number;
  already_present_count: number;
  items: Array<{
    paper_id: string;
    library_entry_id: string;
    title: string;
    status: "imported" | "already_in_library";
  }>;
}

export interface PaperFileItem {
  id: string;
  paper_id: string;
  original_filename: string;
  file_size_bytes: number;
  sha256_hash: string;
  processing_status: string;
  processing_progress: number;
  processing_error_code?: string | null;
  processing_error_message?: string | null;
  ocr_used: boolean;
  page_count?: number | null;
  retry_count: number;
  indexed_at?: string | null;
  created_at: string;
}

export interface UploadBatchResponse {
  uploaded_count: number;
  duplicate_count: number;
  items: Array<{
    paper_id: string;
    library_entry_id: string;
    file_id: string;
    job_id?: string | null;
    filename: string;
    status: "uploaded" | "duplicate";
  }>;
}

export interface AnalysisItem {
  statement: string;
  page_ref?: number | null;
  section?: string | null;
}

export interface StructuredPaperAnalysis {
  analysis_mode: "extractive_no_llm" | "llm";
  disclaimer: string;
  short_summary: string;
  detailed_summary: string;
  technical_explanation: string;
  research_problem: AnalysisItem[];
  research_objective: AnalysisItem[];
  proposed_methodology: AnalysisItem[];
  models_or_algorithms: string[];
  datasets: string[];
  evaluation_metrics: string[];
  key_findings: AnalysisItem[];
  limitations: AnalysisItem[];
  future_work: AnalysisItem[];
  key_contributions: AnalysisItem[];
  important_references: string[];
}

export interface PaperAnalysisResponse {
  paper_id: string;
  analysis_mode: string;
  page_count?: number | null;
  references_count: number;
  analysis_updated_at?: string | null;
  analysis: StructuredPaperAnalysis;
}

export interface DocumentChunkItem {
  id: string;
  chunk_index: number;
  section_heading?: string | null;
  page_start: number;
  page_end: number;
  char_start: number;
  char_end: number;
  content: string;
  token_count: number;
  embedding_model?: string | null;
}

export interface ChunkSearchHit {
  chunk_id: string;
  paper_id: string;
  paper_title: string;
  section_heading?: string | null;
  page_start: number;
  page_end: number;
  content: string;
  score: number;
  bm25_score: number;
  vector_score: number;
  retrieval_sources: string[];
}

export interface ResearchNote {
  id: string;
  paper_id: string;
  project_id?: string | null;
  title: string;
  content_md: string;
  page_ref?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ResearchTag {
  id: string;
  name: string;
  color: string;
}

export interface CitationRecord {
  label: string;
  chunk_id: string;
  paper_id: string;
  paper_title: string;
  section_heading?: string | null;
  page_start: number;
  page_end: number;
  snippet: string;
  score: number;
}

export interface GraphPathEvidence {
  summary: string;
  source_paper_id: string;
  page_ref?: number | null;
  evidence_snippet?: string | null;
  relation_type: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content_md: string;
  citations: CitationRecord[];
  retrieval_strategy?: string | null;
  strategy_rationale?: string | null;
  escalated?: boolean;
  graph_paths?: GraphPathEvidence[];
  evidence_status?: "sufficient" | "partial" | "insufficient" | null;
  generation_mode?: string | null;
  latency_ms?: number | null;
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  scope_type: "paper" | "selected_papers" | "project" | "library";
  project_id?: string | null;
  paper_ids: string[];
  retrieval_mode_override?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessage[];
}

export interface ChatTurnResponse {
  session: ChatSession;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

export interface ComparisonCell {
  paper_id: string;
  value: string;
  source_type: "pdf_analysis" | "metadata_abstract" | "missing";
  page_refs: number[];
}

export interface ComparisonMatrix {
  papers: Array<{
    id: string;
    title: string;
    year?: number | null;
    venue?: string | null;
    has_pdf_analysis: boolean;
  }>;
  rows: Array<{
    dimension: string;
    label: string;
    cells: ComparisonCell[];
  }>;
  warnings: Array<{
    code: string;
    message: string;
  }>;
}

export interface PaperComparison {
  id: string;
  title: string;
  project_id?: string | null;
  paper_ids: string[];
  matrix: ComparisonMatrix;
  created_at: string;
  updated_at: string;
}

export interface GraphNodeDTO {
  id: string;
  node_type: string;
  canonical_key: string;
  label: string;
  year?: number | null;
  paper_id?: string | null;
  properties: Record<string, unknown>;
}

export interface GraphEdgeDTO {
  id: string;
  source_node_id: string;
  target_node_id: string;
  relation_type: string;
  source_paper_id: string;
  page_ref?: number | null;
  evidence_snippet?: string | null;
  confidence: number;
  extraction_method: string;
}

export interface SubgraphResponse {
  nodes: GraphNodeDTO[];
  edges: GraphEdgeDTO[];
  truncated: boolean;
}

export interface RebuildGraphResponse {
  papers: number;
  nodes: number;
  edges: number;
}

export interface ReviewSection {
  key: string;
  title: string;
  content_md: string;
}

export interface LiteratureReviewItem {
  id: string;
  project_id?: string | null;
  title: string;
  topic: string;
  date_from?: number | null;
  date_to?: number | null;
  depth: string;
  paper_ids: string[];
  sections: ReviewSection[];
  references: string[];
  disclaimer: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ResearchGapItem {
  id: string;
  project_id?: string | null;
  title: string;
  gap_type: string;
  statement: string;
  supporting_paper_ids: string[];
  supporting_evidence: string[];
  contradicting_evidence: string[];
  rationale: string;
  confidence: string;
  limitations_note: string;
  suggested_searches: string[];
  status: "open" | "investigating" | "dismissed" | "converted";
  created_at: string;
}

export interface HypothesisItem {
  id: string;
  project_id?: string | null;
  gap_id?: string | null;
  statement: string;
  motivation: string;
  supporting_papers: string[];
  methodologies: string[];
  suggested_datasets: string[];
  evaluation_metrics: string[];
  feasibility_note: string;
  limitations_note: string;
  novelty_warning: string;
  status: "draft" | "saved" | "archived";
  created_at: string;
}

export interface ExperimentPlanItem {
  id: string;
  project_id?: string | null;
  hypothesis_id?: string | null;
  title: string;
  objective: string;
  independent_vars: string[];
  dependent_vars: string[];
  baselines: string[];
  datasets: string[];
  metrics: string[];
  procedure_md: string;
  expected_challenges: string[];
  reproducibility: string[];
  code_template_py: string;
  results: Array<{
    id: string;
    config: Record<string, unknown>;
    metrics_result: Record<string, unknown>;
    notes_md?: string | null;
    execution_mode: string;
    created_at: string;
  }>;
  created_at: string;
}

export interface ReportItem {
  id: string;
  report_type: string;
  source_id?: string | null;
  title: string;
  status: string;
  created_at: string;
}

export interface AgentInvestigationSummary {
  id: string;
  workflow_type: string;
  query_text: string;
  status: string;
  selected_strategy: string;
  escalated: boolean;
  total_latency_ms: number;
  created_at: string;
}

export interface AgentStepTrace {
  id: string;
  agent_name: string;
  step_order: number;
  status: string;
  latency_ms: number;
  input_summary: Record<string, unknown>;
  output?: Record<string, unknown> | null;
  error_message?: string | null;
  created_at: string;
}

export interface InvestigationTraceResponse {
  investigation: AgentInvestigationSummary;
  steps: AgentStepTrace[];
}
