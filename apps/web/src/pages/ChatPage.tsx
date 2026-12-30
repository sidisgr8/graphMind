import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Send,
  Trash2,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { MarkdownText } from "@/components/MarkdownText";
import { api, ApiError } from "@/services/api";
import type { ChatMessage } from "@/types/api";

function MessageCard({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === "user";
  const [highlightedCit, setHighlightedCit] = useState<string | null>(null);

  const sortedCitations = [...msg.citations].sort((a, b) => {
    const na = Number.parseInt(a.label.replace(/\D/g, ""), 10) || 999;
    const nb = Number.parseInt(b.label.replace(/\D/g, ""), 10) || 999;
    return na - nb;
  });

  const jumpToCitation = (label: string) => {
    const el = document.getElementById(`cit-${msg.id}-${label}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedCit(label);
      setTimeout(() => setHighlightedCit((prev) => (prev === label ? null : prev)), 2200);
    }
  };

  const friendlyMode = (mode?: string | null) => {
    if (!mode) return "";
    if (mode.startsWith("llm:")) return "AI synthesized";
    if (mode === "extractive_no_llm") return "Verified excerpts";
    if (mode.startsWith("extractive_fallback")) {
      const m = mode.match(/\(([^)]+)\)/);
      return m ? `Excerpts (${m[1]})` : "Excerpts (fallback)";
    }
    return mode;
  };

  const friendlyStrategy = (strat?: string | null) => {
    if (!strat) return "";
    const map: Record<string, string> = {
      adaptive_graphrag: "Multi-hop search",
      graph: "Multi-hop search",
      hybrid: "Hybrid search",
      keyword: "Keyword match",
      vector: "Conceptual search",
    };
    return map[strat] || strat;
  };

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-3xl rounded-lg border p-4 text-sm leading-relaxed ${
          isUser
            ? "border-accent/20 bg-accent text-white"
            : "border-line bg-surface text-ink"
        }`}
      >
        {!isUser && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            {msg.evidence_status && (
              <Badge
                tone={
                  msg.evidence_status === "sufficient"
                    ? "teal"
                    : msg.evidence_status === "partial"
                      ? "amber"
                      : "red"
                }
              >
                Evidence: {msg.evidence_status}
              </Badge>
            )}
            {msg.retrieval_strategy && (
              <Badge tone="neutral" title={msg.retrieval_strategy}>
                {friendlyStrategy(msg.retrieval_strategy)}
              </Badge>
            )}
            {msg.escalated && <Badge tone="amber">Escalated</Badge>}
            {msg.generation_mode && (
              <Badge tone="accent" title={msg.generation_mode}>
                {friendlyMode(msg.generation_mode)}
              </Badge>
            )}
            {msg.latency_ms !== null && msg.latency_ms !== undefined && (
              <span className="font-mono text-[10px] text-ink-subtle">{msg.latency_ms} ms</span>
            )}
          </div>
        )}

        {!isUser && msg.strategy_rationale && (
          <p className="mb-2.5 text-[11px] italic text-ink-subtle">{msg.strategy_rationale}</p>
        )}

        {isUser ? (
          <p className="whitespace-pre-wrap">{msg.content_md}</p>
        ) : (
          <MarkdownText
            content={msg.content_md}
            className="text-sm text-ink"
            onCitationClick={sortedCitations.length > 0 ? jumpToCitation : undefined}
          />
        )}

        {!isUser && msg.graph_paths && msg.graph_paths.length > 0 && (
          <div className="mt-4 space-y-1.5 border-t border-line pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
              Knowledge graph paths ({msg.graph_paths.length})
            </p>
            <div className="space-y-1">
              {msg.graph_paths.slice(0, 6).map((gp, i) => (
                <div
                  key={i}
                  className="rounded border border-line bg-accent-soft/40 px-2.5 py-1.5 font-mono text-[10px] text-accent"
                >
                  {gp.summary}
                </div>
              ))}
            </div>
          </div>
        )}

        {!isUser && sortedCitations.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-line pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
              Verified sources ({sortedCitations.length})
            </p>
            <div className="space-y-1.5">
              {sortedCitations.map((cit) => (
                <div
                  key={cit.chunk_id}
                  id={`cit-${msg.id}-${cit.label}`}
                  className={`rounded border px-3 py-2 text-xs transition-all ${
                    highlightedCit === cit.label
                      ? "border-accent bg-accent-soft/60 ring-2 ring-accent/30"
                      : "border-line bg-paper"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to={`/papers/${cit.paper_id}`}
                      className="font-semibold text-accent hover:underline"
                    >
                      [{cit.label}] {cit.paper_title}
                    </Link>
                    <span className="font-mono text-[10px] text-ink-subtle">
                      p.{cit.page_start}
                      {cit.page_end > cit.page_start ? `–${cit.page_end}` : ""}
                      {cit.section_heading ? ` · ${cit.section_heading}` : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-ink-muted line-clamp-2">{cit.snippet}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ChatPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [projectId, setProjectId] = useState(() => searchParams.get("project") || "");
  const [mode, setMode] = useState<"adaptive" | "hybrid" | "keyword" | "vector" | "graph">(
    "adaptive"
  );
  const [error, setError] = useState<string | null>(null);

  const { data: sessions } = useQuery({
    queryKey: ["chat", "sessions"],
    queryFn: api.chat.listSessions,
  });

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "chat-scope"],
    queryFn: () => api.projects.list(),
  });

  const { data: activeSession } = useQuery({
    queryKey: ["chat", "session", activeSessionId],
    queryFn: () => api.chat.getSession(activeSessionId!),
    enabled: Boolean(activeSessionId),
  });

  const sendMutation = useMutation({
    mutationFn: (q: string) =>
      api.chat.sendMessage({
        session_id: activeSessionId,
        question: q,
        project_id: !activeSessionId && projectId ? projectId : undefined,
        scope_type: !activeSessionId ? (projectId ? "project" : "library") : undefined,
        retrieval_mode: mode,
      }),
    onSuccess: (res) => {
      setError(null);
      setQuestion("");
      setActiveSessionId(res.session.id);
      queryClient.invalidateQueries({ queryKey: ["chat", "sessions"] });
      queryClient.invalidateQueries({ queryKey: ["chat", "session", res.session.id] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Could not process question.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.chat.deleteSession(id),
    onSuccess: (_, id) => {
      if (activeSessionId === id) setActiveSessionId(null);
      queryClient.invalidateQueries({ queryKey: ["chat", "sessions"] });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim().length < 2) return;
    sendMutation.mutate(question.trim());
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">
            Grounded Assistant
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Research chat</h1>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setActiveSessionId(null);
            setError(null);
          }}
        >
          <MessageSquarePlus className="h-4 w-4" />
          New chat
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="p-3 lg:col-span-1">
          <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
            Conversations
          </p>
          <div className="max-h-[190px] space-y-1 overflow-y-auto lg:max-h-[520px]">
            {(sessions || []).length === 0 ? (
              <p className="px-2 py-4 text-xs text-ink-subtle">No conversations yet.</p>
            ) : (
              (sessions || []).map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between rounded-md px-2.5 py-2 text-xs transition-colors ${
                    activeSessionId === s.id
                      ? "bg-accent-soft text-accent font-medium"
                      : "text-ink-muted hover:bg-paper hover:text-ink"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSessionId(s.id)}
                    className="min-w-0 flex-1 truncate text-left"
                  >
                    {s.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(s.id)}
                    className="ml-2 text-ink-subtle hover:text-red-700"
                    aria-label="Delete session"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="flex min-h-[460px] flex-col sm:min-h-[560px] lg:col-span-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-paper/60 px-4 py-2.5 text-xs">
            <div className="inline-flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 text-ink-subtle">Scope:</span>
              {activeSession ? (
                <Badge tone="accent" className="max-w-[260px] truncate">
                  {activeSession.project_id
                    ? projectsData?.items.find((p) => p.id === activeSession.project_id)?.title ||
                      "Project"
                    : "Entire library"}
                </Badge>
              ) : (
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  aria-label="Chat scope"
                  className="h-7 max-w-[240px] rounded border border-line bg-surface px-2 text-xs text-ink"
                >
                  <option value="">Entire research library</option>
                  {(projectsData?.items || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-ink-subtle">Mode:</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
                aria-label="Retrieval mode"
                className="h-7 rounded border border-line bg-surface px-2 text-xs text-ink"
              >
                <option value="adaptive">Smart synthesis (auto)</option>
                <option value="hybrid">Hybrid (keyword + meaning)</option>
                <option value="graph">Multi-hop (connections)</option>
                <option value="keyword">Exact keywords</option>
                <option value="vector">Conceptual similarity</option>
              </select>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {activeSession && activeSession.messages.length > 0 ? (
              activeSession.messages.map((m) => <MessageCard key={m.id} msg={m} />)
            ) : (
              <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                <MessageSquareText className="h-8 w-8 text-ink-subtle" />
                <h2 className="mt-3 text-sm font-semibold text-ink">
                  Ask evidence-backed questions across your papers
                </h2>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
                  Every citation is strictly verified against your imported abstracts and uploaded
                  PDFs. If evidence is missing, GraphMind says so instead of inventing answers.
                </p>
                <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
                  {[
                    "Compare the main methods and findings across these papers",
                    "What limitations or open challenges do these studies highlight?",
                    "Where do these papers agree or disagree?",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setQuestion(prompt)}
                      className="rounded-full border border-line bg-paper px-3 py-1.5 text-[11.5px] text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="mx-4 mb-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} data-tour="chat-ask" className="flex gap-2 border-t border-line p-4">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., What limitations are reported across these papers?"
              disabled={sendMutation.isPending}
            />
            <Button type="submit" disabled={sendMutation.isPending || question.trim().length < 2}>
              {sendMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Ask
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
