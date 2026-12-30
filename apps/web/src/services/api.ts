import { getCookie } from "@/utils/helpers";
import type {
  AgentInvestigationSummary,
  ApiErrorPayload,
  AuthResponse,
  ChatSession,
  ChatSessionDetail,
  ChatTurnResponse,
  ChunkSearchHit,
  DashboardSummary,
  DiscoveredPaper,
  DiscoveryImportResponse,
  DiscoverySearchResult,
  DocumentChunkItem,
  ExperimentPlanItem,
  GraphEdgeDTO,
  GraphNodeDTO,
  HypothesisItem,
  InvestigationTraceResponse,
  LibraryEntry,
  LiteratureReviewItem,
  PaginatedResponse,
  PaperAnalysisResponse,
  PaperComparison,
  PaperFileItem,
  ProviderName,
  ReadingStatus,
  RebuildGraphResponse,
  ReportItem,
  ResearchGapItem,
  ResearchNote,
  ResearchProject,
  ResearchTag,
  SessionItem,
  SortOption,
  StoredPaper,
  SubgraphResponse,
  UploadBatchResponse,
  User,
} from "@/types/api";

const API_BASE = "/api/v1";
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export class ApiError extends Error {
  code: string;
  status: number;
  requestId?: string | null;

  constructor(message: string, status: number, code = "API_ERROR", requestId?: string | null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

let memoryCsrfToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setCsrfToken(token: string | null): void {
  memoryCsrfToken = token;
}

function getCsrfToken(): string | null {
  return memoryCsrfToken || getCookie("gm_csrf");
}

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          credentials: "include",
        });
        if (!res.ok) return false;
        const data = (await res.json()) as { csrf_token: string };
        setCsrfToken(data.csrf_token);
        return true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  allowRefresh = true
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (MUTATING.has(method)) {
    const csrf = getCsrfToken();
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  if (
    res.status === 401 &&
    allowRefresh &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/refresh")
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return request<T>(path, options, false);
    }
  }

  if (!res.ok) {
    let payload: ApiErrorPayload = {};
    try {
      payload = (await res.json()) as ApiErrorPayload;
    } catch {
      // Fallback for non-JSON responses
    }
    throw new ApiError(
      payload.error?.message || `Request failed (${res.status})`,
      res.status,
      payload.error?.code || "API_ERROR",
      payload.error?.request_id
    );
  }

  return (await res.json()) as T;
}

export const api = {
  auth: {
    register: (body: {
      email: string;
      password: string;
      full_name: string;
      institution?: string;
    }) => request<AuthResponse>("/auth/register", { method: "POST", body: JSON.stringify(body) }),
    login: (body: { email: string; password: string }) =>
      request<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(body) }),
    logout: () => request<{ message: string }>("/auth/logout", { method: "POST" }),
    forgotPassword: (email: string) =>
      request<{ message: string }>("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),
    resetPassword: (token: string, new_password: string) =>
      request<{ message: string }>("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, new_password }),
      }),
    verifyEmail: (token: string) =>
      request<{ message: string }>("/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ token }),
      }),
    resendVerification: (email: string) =>
      request<{ message: string }>("/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),
    oauthProviders: () =>
      request<{ google: boolean; microsoft: boolean }>("/auth/oauth/providers"),
    listSessions: () => request<SessionItem[]>("/auth/sessions"),
    revokeSession: (sessionId: string) =>
      request<{ message: string }>(`/auth/sessions/${sessionId}`, { method: "DELETE" }),
  },
  users: {
    me: () => request<User>("/users/me"),
    updateMe: (body: Record<string, unknown>) =>
      request<User>("/users/me", { method: "PATCH", body: JSON.stringify(body) }),
    deleteMe: () => request<{ message: string }>("/users/me", { method: "DELETE" }),
  },
  dashboard: {
    summary: () => request<DashboardSummary>("/dashboard/summary"),
  },
  projects: {
    list: (params?: { status?: string; search?: string; page?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set("status", params.status);
      if (params?.search) qs.set("search", params.search);
      if (params?.page) qs.set("page", String(params.page));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return request<PaginatedResponse<ResearchProject>>(`/projects${suffix}`);
    },
    get: (id: string) => request<ResearchProject>(`/projects/${id}`),
    create: (body: {
      title: string;
      description?: string;
      research_question?: string;
      domain?: string;
    }) => request<ResearchProject>("/projects", { method: "POST", body: JSON.stringify(body) }),
    update: (
      id: string,
      body: {
        title?: string;
        description?: string;
        research_question?: string;
        domain?: string;
        status?: "active" | "archived";
      }
    ) => request<ResearchProject>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    remove: (id: string) => request<{ message: string }>(`/projects/${id}`, { method: "DELETE" }),
  },
  discovery: {
    search: (body: {
      query: string;
      research_question?: string;
      year_from?: number;
      year_to?: number;
      author?: string;
      venue?: string;
      open_access_only?: boolean;
      sort_by?: SortOption;
      providers?: ProviderName[];
      limit_per_provider?: number;
      max_results?: number;
    }) =>
      request<DiscoverySearchResult>("/discovery/search", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getPaper: (paperId: string) => request<StoredPaper>(`/discovery/paper/${paperId}`),
    importPapers: (body: { project_id?: string | null; papers: DiscoveredPaper[] }) =>
      request<DiscoveryImportResponse>("/discovery/import", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  },
  library: {
    list: (params?: {
      project_id?: string;
      search?: string;
      year_from?: number;
      year_to?: number;
      bookmarked?: boolean;
      reading_status?: ReadingStatus;
      page?: number;
      page_size?: number;
    }) => {
      const qs = new URLSearchParams();
      if (params?.project_id) qs.set("project_id", params.project_id);
      if (params?.search) qs.set("search", params.search);
      if (params?.year_from) qs.set("year_from", String(params.year_from));
      if (params?.year_to) qs.set("year_to", String(params.year_to));
      if (params?.bookmarked !== undefined) qs.set("bookmarked", String(params.bookmarked));
      if (params?.reading_status) qs.set("reading_status", params.reading_status);
      if (params?.page) qs.set("page", String(params.page));
      if (params?.page_size) qs.set("page_size", String(params.page_size));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return request<PaginatedResponse<LibraryEntry>>(`/library${suffix}`);
    },
    update: (
      entryId: string,
      body: { is_bookmarked?: boolean; reading_status?: ReadingStatus; project_id?: string }
    ) =>
      request<LibraryEntry>(`/library/${entryId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    remove: (entryId: string) =>
      request<{ message: string }>(`/library/${entryId}`, { method: "DELETE" }),
    uploadPdfs: async (files: File[], projectId?: string): Promise<UploadBatchResponse> => {
      const formData = new FormData();
      for (const file of files) formData.append("files", file);
      if (projectId) formData.append("project_id", projectId);
      const headers = new Headers();
      const csrf = getCsrfToken();
      if (csrf) headers.set("X-CSRF-Token", csrf);
      const res = await fetch(`${API_BASE}/library/upload`, {
        method: "POST",
        body: formData,
        headers,
        credentials: "include",
      });
      if (!res.ok) {
        let payload: ApiErrorPayload = {};
        try {
          payload = (await res.json()) as ApiErrorPayload;
        } catch {
          // ignore
        }
        throw new ApiError(
          payload.error?.message || `Upload failed (${res.status})`,
          res.status,
          payload.error?.code || "UPLOAD_ERROR"
        );
      }
      return (await res.json()) as UploadBatchResponse;
    },
    getFiles: (paperId: string) => request<PaperFileItem[]>(`/library/${paperId}/files`),
    retryProcessing: (paperId: string) =>
      request<{ id: string; status: string }>(`/library/${paperId}/retry`, { method: "POST" }),
    getAnalysis: (paperId: string) => request<PaperAnalysisResponse>(`/library/${paperId}/analysis`),
    regenerateAnalysis: (paperId: string) =>
      request<PaperAnalysisResponse>(`/library/${paperId}/analysis/regenerate`, {
        method: "POST",
      }),
    getChunks: (paperId: string) => request<DocumentChunkItem[]>(`/library/${paperId}/chunks`),
    searchChunks: (body: {
      query: string;
      project_id?: string;
      mode?: "keyword" | "vector" | "hybrid";
      top_k?: number;
    }) =>
      request<ChunkSearchHit[]>("/library/search", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listNotes: (paperId: string) => request<ResearchNote[]>(`/library/${paperId}/notes`),
    createNote: (paperId: string, body: { title: string; content_md: string; page_ref?: number }) =>
      request<ResearchNote>(`/library/${paperId}/notes`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    deleteNote: (noteId: string) =>
      request<{ message: string }>(`/library/notes/${noteId}`, { method: "DELETE" }),
  },
  tags: {
    list: () => request<ResearchTag[]>("/tags"),
    create: (body: { name: string; color?: string }) =>
      request<ResearchTag>("/tags", { method: "POST", body: JSON.stringify(body) }),
    remove: (id: string) => request<{ message: string }>(`/tags/${id}`, { method: "DELETE" }),
  },
  chat: {
    listSessions: () => request<ChatSession[]>("/chat/sessions"),
    getSession: (id: string) => request<ChatSessionDetail>(`/chat/sessions/${id}`),
    deleteSession: (id: string) =>
      request<{ message: string }>(`/chat/sessions/${id}`, { method: "DELETE" }),
    sendMessage: (body: {
      session_id?: string | null;
      question: string;
      scope_type?: "paper" | "selected_papers" | "project" | "library";
      project_id?: string | null;
      paper_ids?: string[];
      retrieval_mode?: "adaptive" | "keyword" | "vector" | "hybrid" | "graph";
    }) =>
      request<ChatTurnResponse>("/chat/message", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  },
  comparisons: {
    list: () => request<PaperComparison[]>("/comparisons"),
    create: (body: { title?: string; project_id?: string; paper_ids: string[] }) =>
      request<PaperComparison>("/comparisons", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    remove: (id: string) =>
      request<{ message: string }>(`/comparisons/${id}`, { method: "DELETE" }),
  },
  graph: {
    rebuild: () => request<RebuildGraphResponse>("/graph/rebuild", { method: "POST" }),
    getSubgraph: (params?: {
      project_id?: string;
      node_types?: string[];
      relation_types?: string[];
      year_from?: number;
      year_to?: number;
      max_nodes?: number;
    }) => {
      const qs = new URLSearchParams();
      if (params?.project_id) qs.set("project_id", params.project_id);
      if (params?.node_types?.length) qs.set("node_types", params.node_types.join(","));
      if (params?.relation_types?.length) qs.set("relation_types", params.relation_types.join(","));
      if (params?.year_from) qs.set("year_from", String(params.year_from));
      if (params?.year_to) qs.set("year_to", String(params.year_to));
      if (params?.max_nodes) qs.set("max_nodes", String(params.max_nodes));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return request<SubgraphResponse>(`/graph${suffix}`);
    },
    search: (q: string) => request<GraphNodeDTO[]>(`/graph/search?q=${encodeURIComponent(q)}`),
    neighbours: (nodeId: string, depth = 1) =>
      request<SubgraphResponse>(
        `/graph/neighbours?node_id=${encodeURIComponent(nodeId)}&depth=${depth}`
      ),
    edgeDetail: (edgeId: string) => request<GraphEdgeDTO>(`/graph/edges/${edgeId}`),
    createNode: (body: {
      label: string;
      node_type: string;
      year?: number | null;
      note?: string | null;
      project_id?: string | null;
      paper_id?: string | null;
      x?: number;
      y?: number;
    }) =>
      request<GraphNodeDTO>("/graph/nodes", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updateNode: (
      nodeId: string,
      body: {
        label?: string;
        node_type?: string;
        year?: number | null;
        clear_year?: boolean;
        note?: string | null;
        x?: number;
        y?: number;
        w?: number;
      }
    ) =>
      request<GraphNodeDTO>(`/graph/nodes/${nodeId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteNode: (nodeId: string) =>
      request<{ message: string }>(`/graph/nodes/${nodeId}`, { method: "DELETE" }),
    savePositions: (positions: Array<{ id: string; x: number; y: number }>) =>
      request<{ updated: number }>("/graph/nodes/positions", {
        method: "POST",
        body: JSON.stringify({ positions }),
      }),
    resetPositions: (project_id?: string | null) =>
      request<{ updated: number }>("/graph/positions/reset", {
        method: "POST",
        body: JSON.stringify({ project_id: project_id || null }),
      }),
    createEdge: (body: {
      source_node_id: string;
      target_node_id: string;
      relation_type: string;
      source_paper_id?: string | null;
      page_ref?: number | null;
      evidence_snippet?: string | null;
      confidence?: number;
    }) =>
      request<GraphEdgeDTO>("/graph/edges", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updateEdge: (
      edgeId: string,
      body: {
        relation_type?: string;
        page_ref?: number | null;
        clear_page_ref?: boolean;
        evidence_snippet?: string | null;
        confidence?: number;
      }
    ) =>
      request<GraphEdgeDTO>(`/graph/edges/${edgeId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    deleteEdge: (edgeId: string) =>
      request<{ message: string }>(`/graph/edges/${edgeId}`, { method: "DELETE" }),
  },
  reviews: {
    list: () => request<LiteratureReviewItem[]>("/reviews"),
    create: (body: { topic: string; project_id?: string; depth?: "concise" | "standard" | "deep" }) =>
      request<LiteratureReviewItem>("/reviews", { method: "POST", body: JSON.stringify(body) }),
    update: (id: string, body: { title?: string; sections?: { key: string; title: string; content_md: string }[] }) =>
      request<LiteratureReviewItem>(`/reviews/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    remove: (id: string) => request<{ message: string }>(`/reviews/${id}`, { method: "DELETE" }),
  },
  gaps: {
    list: (project_id?: string) =>
      request<ResearchGapItem[]>(`/research-gaps${project_id ? `?project_id=${project_id}` : ""}`),
    analyze: (project_id?: string) =>
      request<ResearchGapItem[]>("/research-gaps/analyze", {
        method: "POST",
        body: JSON.stringify({ project_id: project_id || null }),
      }),
    updateStatus: (id: string, status: ResearchGapItem["status"]) =>
      request<ResearchGapItem>(`/research-gaps/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    remove: (id: string) =>
      request<{ message: string }>(`/research-gaps/${id}`, { method: "DELETE" }),
  },
  hypotheses: {
    list: () => request<HypothesisItem[]>("/hypotheses"),
    generate: (body: { project_id?: string; gap_id?: string }) =>
      request<HypothesisItem[]>("/hypotheses/generate", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    update: (id: string, body: { statement?: string; status?: HypothesisItem["status"] }) =>
      request<HypothesisItem>(`/hypotheses/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    remove: (id: string) =>
      request<{ message: string }>(`/hypotheses/${id}`, { method: "DELETE" }),
  },
  experiments: {
    list: () => request<ExperimentPlanItem[]>("/experiments"),
    create: (body: {
      title?: string;
      project_id?: string;
      hypothesis_id?: string;
      objective?: string;
    }) =>
      request<ExperimentPlanItem>("/experiments", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    remove: (id: string) =>
      request<{ message: string }>(`/experiments/${id}`, { method: "DELETE" }),
  },
  reports: {
    list: () => request<ReportItem[]>("/reports"),
    create: (body: {
      report_type: string;
      source_id?: string;
      project_id?: string;
      title?: string;
    }) =>
      request<ReportItem>("/reports", { method: "POST", body: JSON.stringify(body) }),
    remove: (id: string) =>
      request<{ message: string }>(`/reports/${id}`, { method: "DELETE" }),
  },
  agents: {
    listInvestigations: () => request<AgentInvestigationSummary[]>("/agents/investigations"),
    getTrace: (id: string) =>
      request<InvestigationTraceResponse>(`/agents/investigations/${id}/trace`),
    investigate: (body: {
      query: string;
      workflow_type: "research_investigation" | "opportunity_discovery";
      project_id?: string;
    }) =>
      request<{ investigation_id: string; status: string; steps_executed: string[] }>(
        "/agents/investigate",
        { method: "POST", body: JSON.stringify(body) }
      ),
    remove: (id: string) =>
      request<{ message: string }>(`/agents/investigations/${id}`, { method: "DELETE" }),
  },
};
