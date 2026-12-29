import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GitFork, RefreshCw, Search, X } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { api } from "@/services/api";
import type { GraphEdgeDTO, GraphNodeDTO, SubgraphResponse } from "@/types/api";

const ALL_NODE_TYPES = [
  "Paper",
  "Author",
  "Model",
  "Dataset",
  "Metric",
  "Topic",
  "Finding",
  "Limitation",
];

const NODE_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  Paper: { bg: "#1C3D5A", border: "#153048", text: "#FFFFFF" },
  Author: { bg: "#EDF2F7", border: "#B7C6D6", text: "#1C3D5A" },
  Model: { bg: "#EBF4F4", border: "#7FB5B5", text: "#144949" },
  Dataset: { bg: "#FEF6E7", border: "#E3B86A", text: "#704900" },
  Metric: { bg: "#F4EFFA", border: "#BFA6DE", text: "#43256B" },
  Topic: { bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" },
  Finding: { bg: "#ECFDF5", border: "#6EE7B7", text: "#065F46" },
  Limitation: { bg: "#FEF2F2", border: "#FCA5A5", text: "#991B1B" },
};

function layoutGraph(subgraph: SubgraphResponse): { nodes: Node[]; edges: Edge[] } {
  const byType: Record<string, GraphNodeDTO[]> = {};
  for (const n of subgraph.nodes) {
    (byType[n.node_type] ||= []).push(n);
  }
  const orderedTypes = ALL_NODE_TYPES.filter((t) => byType[t]?.length);
  const rfNodes: Node[] = [];

  orderedTypes.forEach((type, rowIdx) => {
    const group = byType[type];
    const spacingX = type === "Paper" ? 260 : 210;
    const totalWidth = (group.length - 1) * spacingX;
    const startX = -totalWidth / 2;
    const y = rowIdx * 135;

    group.forEach((n, colIdx) => {
      const style = NODE_COLORS[n.node_type] || NODE_COLORS.Topic;
      rfNodes.push({
        id: n.id,
        position: { x: startX + colIdx * spacingX, y },
        data: { label: `${n.node_type}: ${n.label.slice(0, 48)}` },
        style: {
          background: style.bg,
          border: `1px solid ${style.border}`,
          color: style.text,
          borderRadius: 6,
          padding: "8px 10px",
          fontSize: 11,
          fontWeight: n.node_type === "Paper" ? 600 : 500,
          width: type === "Paper" ? 220 : 185,
          lineHeight: 1.3,
        },
      });
    });
  });

  const rfEdges: Edge[] = subgraph.edges.map((e) => ({
    id: e.id,
    source: e.source_node_id,
    target: e.target_node_id,
    label: e.relation_type.replaceAll("_", " ").toLowerCase(),
    labelStyle: { fontSize: 9, fill: "#525D6E" },
    style: { stroke: "#94A3B8", strokeWidth: 1.2 },
  }));

  return { nodes: rfNodes, edges: rfEdges };
}

export function GraphPage() {
  const queryClient = useQueryClient();
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [projectId, setProjectId] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedNode, setSelectedNode] = useState<GraphNodeDTO | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<GraphEdgeDTO | null>(null);
  const [focusedSubgraph, setFocusedSubgraph] = useState<SubgraphResponse | null>(null);

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "graph-filter"],
    queryFn: () => api.projects.list(),
  });

  const { data: subgraph, isLoading } = useQuery({
    queryKey: ["graph", projectId, selectedTypes.join(",")],
    queryFn: () =>
      api.graph.getSubgraph({
        project_id: projectId || undefined,
        node_types: selectedTypes.length > 0 ? selectedTypes : undefined,
        max_nodes: 90,
      }),
  });

  const rebuildMutation = useMutation({
    mutationFn: api.graph.rebuild,
    onSuccess: () => {
      setFocusedSubgraph(null);
      setSelectedNode(null);
      setSelectedEdge(null);
      queryClient.invalidateQueries({ queryKey: ["graph"] });
    },
  });

  const expandMutation = useMutation({
    mutationFn: (nodeId: string) => api.graph.neighbours(nodeId, 1),
    onSuccess: (res) => setFocusedSubgraph(res),
  });

  const activeData = focusedSubgraph || subgraph || { nodes: [], edges: [], truncated: false };
  const { nodes: rfNodes, edges: rfEdges } = useMemo(
    () => layoutGraph(activeData),
    [activeData]
  );

  const nodeById = useMemo(
    () => new Map(activeData.nodes.map((n) => [n.id, n])),
    [activeData.nodes]
  );
  const edgeById = useMemo(
    () => new Map(activeData.edges.map((e) => [e.id, e])),
    [activeData.edges]
  );

  const toggleType = (t: string) => {
    setFocusedSubgraph(null);
    setSelectedTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    const matches = await api.graph.search(searchTerm.trim());
    if (matches.length > 0) {
      setSelectedNode(matches[0]);
      setSelectedEdge(null);
      const nb = await api.graph.neighbours(matches[0].id, 1);
      setFocusedSubgraph(nb);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">
            Entity &amp; Relationship Explorer
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Knowledge graph</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {focusedSubgraph && (
            <Button size="sm" variant="secondary" onClick={() => setFocusedSubgraph(null)}>
              Reset view
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => rebuildMutation.mutate()}
            disabled={rebuildMutation.isPending}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rebuildMutation.isPending ? "animate-spin" : ""}`} />
            Rebuild from library
          </Button>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-col gap-2.5 md:flex-row">
          <form onSubmit={handleSearch} className="relative flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search concept, model, dataset, author, or paper…"
                className="pl-9"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              Focus
            </Button>
          </form>
          <select
            value={projectId}
            onChange={(e) => {
              setFocusedSubgraph(null);
              setProjectId(e.target.value);
            }}
            aria-label="Filter graph by project"
            className="h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink"
          >
            <option value="">Entire library graph</option>
            {(projectsData?.items || []).map((p) => (
              <option key={p.id} value={p.id}>
                Project: {p.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ALL_NODE_TYPES.map((type) => {
            const active = selectedTypes.includes(type);
            return (
              <button
                key={type}
                type="button"
                onClick={() => toggleType(type)}
                className={`rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-line bg-paper text-ink-muted hover:text-ink"
                }`}
              >
                {type}
              </button>
            );
          })}
          <span className="ml-auto font-mono text-[11px] text-ink-subtle">
            {activeData.nodes.length} nodes · {activeData.edges.length} edges
            {activeData.truncated ? " (capped)" : ""}
          </span>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="h-[540px] overflow-hidden lg:col-span-3">
          {isLoading ? (
            <div className="flex h-full items-center justify-center text-sm text-ink-muted">
              Loading research graph…
            </div>
          ) : rfNodes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <GitFork className="h-8 w-8 text-ink-subtle" />
              <h2 className="mt-3 text-sm font-semibold text-ink">No graph entities yet</h2>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
                Import papers via Discover or upload PDFs in your Library, then click &ldquo;Rebuild
                from library&rdquo; to extract connected entities and relationships.
              </p>
              <Button
                size="sm"
                className="mt-4"
                onClick={() => rebuildMutation.mutate()}
                disabled={rebuildMutation.isPending}
              >
                Rebuild graph
              </Button>
            </div>
          ) : (
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              fitView
              onNodeClick={(_, node) => {
                setSelectedNode(nodeById.get(node.id) || null);
                setSelectedEdge(null);
              }}
              onEdgeClick={(_, edge) => {
                setSelectedEdge(edgeById.get(edge.id) || null);
                setSelectedNode(null);
              }}
            >
              <Background color="#E4E2DC" gap={20} />
              <Controls
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E4E2DC",
                  borderRadius: 6,
                  color: "#131820",
                }}
              />
              <MiniMap pannable zoomable />
            </ReactFlow>
          )}
        </Card>

        <Card className="p-4 lg:col-span-1">
          <div className="flex items-center justify-between border-b border-line pb-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              Provenance inspector
            </h2>
            {(selectedNode || selectedEdge) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedNode(null);
                  setSelectedEdge(null);
                }}
                className="text-ink-subtle hover:text-ink"
                aria-label="Clear selection"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {selectedNode ? (
            <div className="mt-3 space-y-3 text-xs">
              <Badge tone="accent">{selectedNode.node_type}</Badge>
              <p className="font-semibold leading-snug text-ink">{selectedNode.label}</p>
              {selectedNode.year && (
                <p className="text-ink-subtle">Year: {selectedNode.year}</p>
              )}
              <div className="flex flex-col gap-2 pt-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => expandMutation.mutate(selectedNode.id)}
                  disabled={expandMutation.isPending}
                >
                  Expand neighbors
                </Button>
                {selectedNode.paper_id && (
                  <Link to={`/papers/${selectedNode.paper_id}`}>
                    <Button size="sm" className="w-full">
                      Open source paper
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          ) : selectedEdge ? (
            <div className="mt-3 space-y-3 text-xs">
              <Badge tone="teal">{selectedEdge.relation_type}</Badge>
              <p className="text-ink-muted">
                Confidence:{" "}
                <span className="font-mono text-ink">
                  {Math.round(selectedEdge.confidence * 100)}%
                </span>
              </p>
              <p className="text-ink-muted">
                Method: <span className="font-mono text-ink">{selectedEdge.extraction_method}</span>
              </p>
              {selectedEdge.page_ref && (
                <p className="text-ink-muted">
                  Page: <span className="font-mono text-ink">p.{selectedEdge.page_ref}</span>
                </p>
              )}
              {selectedEdge.evidence_snippet && (
                <div className="rounded border border-line bg-paper p-2.5 text-[11px] leading-relaxed text-ink">
                  {selectedEdge.evidence_snippet}
                </div>
              )}
              <Link to={`/papers/${selectedEdge.source_paper_id}`}>
                <Button size="sm" className="w-full">
                  Open source paper
                </Button>
              </Link>
            </div>
          ) : (
            <p className="mt-4 text-xs leading-relaxed text-ink-subtle">
              Click any node to inspect its details and expand neighbors, or click an edge to
              verify the exact source paper, page number, and supporting snippet.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
