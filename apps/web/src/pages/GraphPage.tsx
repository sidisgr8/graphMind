import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GitFork, RefreshCw, Search, Users, X } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import {
  GraphEntityNode,
  NODE_PALETTE,
  type GraphEntityFlowNode,
} from "@/components/graph/GraphEntityNode";
import { api } from "@/services/api";
import type { GraphEdgeDTO, GraphNodeDTO, SubgraphResponse } from "@/types/api";

const ALL_NODE_TYPES = [
  "Paper",
  "Model",
  "Dataset",
  "Metric",
  "Topic",
  "Finding",
  "Limitation",
  "Author",
];

const CONCEPT_ORDER: Record<string, number> = {
  Model: 0,
  Dataset: 1,
  Metric: 2,
  Topic: 3,
  Finding: 4,
  Limitation: 5,
  Author: 6,
};

const RELATION_LABELS: Record<string, string> = {
  AUTHORED_BY: "Authored by",
  USES_METHOD: "Uses method",
  EVALUATED_ON: "Evaluated on",
  INVESTIGATES: "Investigates",
  REPORTS_FINDING: "Reports finding",
  IDENTIFIES_LIMITATION: "Identifies limitation",
  CITES: "Cites",
  EXTENDS: "Extends",
};

const nodeTypes = { entity: GraphEntityNode };

function formatRelation(rel: string): string {
  return RELATION_LABELS[rel] || rel.replaceAll("_", " ").toLowerCase();
}

function estimateNodeHeight(n: GraphNodeDTO): number {
  if (n.node_type === "Paper") return 98;
  if (n.node_type === "Finding" || n.node_type === "Limitation") return 94;
  return n.label.length > 28 ? 72 : 58;
}

function layoutGraph(
  subgraph: SubgraphResponse,
  selectedNodeId: string | null,
  selectedEdgeId: string | null,
  hoveredNodeId: string | null,
  hoveredEdgeId: string | null
): { nodes: GraphEntityFlowNode[]; edges: Edge[] } {
  const nodeMap = new Map(subgraph.nodes.map((n) => [n.id, n]));
  const papers = subgraph.nodes
    .filter((n) => n.node_type === "Paper")
    .sort((a, b) => (b.year || 0) - (a.year || 0) || a.label.localeCompare(b.label));
  const paperIds = new Set(papers.map((p) => p.id));

  // Degree & incident paper map for every node
  const neighbors = new Map<string, Set<string>>();
  const connectedPapers = new Map<string, Set<string>>();
  for (const n of subgraph.nodes) {
    neighbors.set(n.id, new Set());
    connectedPapers.set(n.id, new Set());
  }
  for (const e of subgraph.edges) {
    if (!nodeMap.has(e.source_node_id) || !nodeMap.has(e.target_node_id)) continue;
    neighbors.get(e.source_node_id)?.add(e.target_node_id);
    neighbors.get(e.target_node_id)?.add(e.source_node_id);
    if (paperIds.has(e.source_node_id) && !paperIds.has(e.target_node_id)) {
      connectedPapers.get(e.target_node_id)?.add(e.source_node_id);
    }
    if (paperIds.has(e.target_node_id) && !paperIds.has(e.source_node_id)) {
      connectedPapers.get(e.source_node_id)?.add(e.target_node_id);
    }
  }

  // Classify non-paper nodes:
  // 1. Shared bridges (>= 2 papers) -> crisp centered grid ABOVE papers
  // 2. Single-paper entities -> tidy 2-column or 1-column stack DIRECTLY UNDER their paper
  // 3. Orphans -> compact bottom row
  const sharedBridges: GraphNodeDTO[] = [];
  const childrenByPaper = new Map<string, GraphNodeDTO[]>();
  const orphans: GraphNodeDTO[] = [];
  for (const p of papers) childrenByPaper.set(p.id, []);

  for (const n of subgraph.nodes) {
    if (n.node_type === "Paper") continue;
    const pset = connectedPapers.get(n.id) || new Set();
    if (pset.size >= 2) {
      sharedBridges.push(n);
    } else if (pset.size === 1) {
      const pid = Array.from(pset)[0];
      childrenByPaper.get(pid)?.push(n);
    } else {
      orphans.push(n);
    }
  }

  const sortConcepts = (a: GraphNodeDTO, b: GraphNodeDTO) =>
    (CONCEPT_ORDER[a.node_type] ?? 9) - (CONCEPT_ORDER[b.node_type] ?? 9) ||
    a.label.localeCompare(b.label);
  sharedBridges.sort(sortConcepts);
  for (const list of childrenByPaper.values()) list.sort(sortConcepts);
  orphans.sort(sortConcepts);

  const positions = new Map<string, { x: number; y: number }>();

  // Tier 1: Shared bridge concepts (wrapped rows of max 4)
  const bridgeCols = Math.min(4, Math.max(1, sharedBridges.length));
  const bridgeGapX = 236;
  const bridgeGapY = 92;
  const bridgeRows = Math.ceil(sharedBridges.length / bridgeCols);
  sharedBridges.forEach((n, idx) => {
    const row = Math.floor(idx / bridgeCols);
    const col = idx % bridgeCols;
    const rowCount =
      row === bridgeRows - 1 ? sharedBridges.length - row * bridgeCols : bridgeCols;
    const rowWidth = (rowCount - 1) * bridgeGapX + 196;
    positions.set(n.id, {
      x: -rowWidth / 2 + col * bridgeGapX,
      y: row * bridgeGapY,
    });
  });

  // Tier 2 & 3: Papers anchored in columns (up to 3 per row) with their own entities stacked below
  const paperBaseY = sharedBridges.length > 0 ? bridgeRows * bridgeGapY + 90 : 0;
  const paperPerRow = Math.min(3, Math.max(1, papers.length));
  const columnWidth = 450;
  const paperCardWidth = 260;
  const numPaperRows = Math.ceil(papers.length / paperPerRow);

  let currentRowY = paperBaseY;
  for (let pr = 0; pr < numPaperRows; pr++) {
    const rowPapers = papers.slice(pr * paperPerRow, (pr + 1) * paperPerRow);
    const totalRowW = (rowPapers.length - 1) * columnWidth + paperCardWidth;
    const startX = -totalRowW / 2;
    let maxChildBottom = currentRowY + 130;

    rowPapers.forEach((paper, colIdx) => {
      const px = startX + colIdx * columnWidth;
      positions.set(paper.id, { x: px, y: currentRowY });

      const children = childrenByPaper.get(paper.id) || [];
      const compactChildren = children.filter(
        (c) => c.node_type !== "Finding" && c.node_type !== "Limitation"
      );
      const wideChildren = children.filter(
        (c) => c.node_type === "Finding" || c.node_type === "Limitation"
      );

      let cy = currentRowY + 148;
      // Place compact entities in a tidy 2-column sub-grid centered under the paper
      const subGapX = 212;
      const center = px + paperCardWidth / 2;
      for (let i = 0; i < compactChildren.length; i += 2) {
        const pair = compactChildren.slice(i, i + 2);
        if (pair.length === 1) {
          positions.set(pair[0].id, { x: center - 98, y: cy });
          cy += estimateNodeHeight(pair[0]) + 18;
        } else {
          positions.set(pair[0].id, { x: center - subGapX / 2 - 98, y: cy });
          positions.set(pair[1].id, { x: center + subGapX / 2 - 98, y: cy });
          cy += Math.max(estimateNodeHeight(pair[0]), estimateNodeHeight(pair[1])) + 18;
        }
      }
      // Place Findings/Limitations centered cleanly below
      for (const wc of wideChildren) {
        positions.set(wc.id, { x: center - 120, y: cy });
        cy += estimateNodeHeight(wc) + 18;
      }

      if (cy > maxChildBottom) maxChildBottom = cy;
    });

    currentRowY = maxChildBottom + 70;
  }

  // Orphans / fallback grid when user filters to a single entity type (e.g. only "Topic")
  if (orphans.length > 0) {
    const oCols = Math.min(4, Math.max(1, orphans.length));
    const oGapX = 236;
    const oRows = Math.ceil(orphans.length / oCols);
    orphans.forEach((n, idx) => {
      const row = Math.floor(idx / oCols);
      const col = idx % oCols;
      const rowCount = row === oRows - 1 ? orphans.length - row * oCols : oCols;
      const rowWidth = (rowCount - 1) * oGapX + 196;
      positions.set(n.id, {
        x: -rowWidth / 2 + col * oGapX,
        y: currentRowY + row * 94,
      });
    });
  }

  // Compute ego-network highlight set from selection/hover
  const focusNodeId = selectedNodeId || hoveredNodeId;
  const activeNodeSet = new Set<string>();
  const activeEdgeSet = new Set<string>();
  if (focusNodeId && nodeMap.has(focusNodeId)) {
    activeNodeSet.add(focusNodeId);
    for (const e of subgraph.edges) {
      if (e.source_node_id === focusNodeId || e.target_node_id === focusNodeId) {
        activeNodeSet.add(e.source_node_id);
        activeNodeSet.add(e.target_node_id);
        activeEdgeSet.add(e.id);
      }
    }
  } else if (selectedEdgeId || hoveredEdgeId) {
    const eid = selectedEdgeId || hoveredEdgeId;
    const edge = subgraph.edges.find((x) => x.id === eid);
    if (edge) {
      activeEdgeSet.add(edge.id);
      activeNodeSet.add(edge.source_node_id);
      activeNodeSet.add(edge.target_node_id);
    }
  }
  const hasFocus = activeNodeSet.size > 0;

  const rfNodes: GraphEntityFlowNode[] = subgraph.nodes.map((n) => {
    const isBridge = n.node_type !== "Paper" && (connectedPapers.get(n.id)?.size || 0) >= 2;
    const deg = neighbors.get(n.id)?.size || 0;
    return {
      id: n.id,
      type: "entity",
      position: positions.get(n.id) || { x: 0, y: 0 },
      data: {
        label: n.label,
        nodeType: n.node_type,
        year: n.year,
        degree: isBridge ? connectedPapers.get(n.id)?.size || deg : deg,
        isSharedBridge: isBridge,
        selected: n.id === selectedNodeId,
        dimmed: hasFocus && !activeNodeSet.has(n.id),
      },
    };
  });

  const rfEdges: Edge[] = subgraph.edges
    .filter((e) => nodeMap.has(e.source_node_id) && nodeMap.has(e.target_node_id))
    .map((e) => {
      const targetNode = nodeMap.get(e.target_node_id);
      const sourceNode = nodeMap.get(e.source_node_id);
      const isBridgeEdge =
        sourceNode?.node_type === "Paper" &&
        targetNode?.node_type !== "Paper" &&
        (connectedPapers.get(targetNode!.id)?.size || 0) >= 2;
      const accent =
        NODE_PALETTE[targetNode?.node_type || "Topic"]?.edge || "#64748B";
      const isHighlighted = activeEdgeSet.has(e.id);
      const dimmed = hasFocus && !isHighlighted;

      // Flip direction visually for bridge edges so they cleanly flow Bridge(bottom) -> Paper(top)
      const source = isBridgeEdge ? e.target_node_id : e.source_node_id;
      const target = isBridgeEdge ? e.source_node_id : e.target_node_id;

      return {
        id: e.id,
        source,
        target,
        type: "default",
        animated: isHighlighted && !dimmed,
        label: isHighlighted ? formatRelation(e.relation_type) : undefined,
        labelStyle: {
          fontSize: 10,
          fontWeight: 600,
          fill: "#1E293B",
        },
        labelBgStyle: {
          fill: "#FFFFFF",
          fillOpacity: 0.94,
        },
        labelBgPadding: [4, 2] as [number, number],
        labelBgBorderRadius: 4,
        style: {
          stroke: accent,
          strokeWidth: isHighlighted ? 2.4 : isBridgeEdge ? 1.8 : 1.3,
          opacity: dimmed ? 0.12 : isHighlighted ? 1 : 0.52,
        },
      };
    });

  return { nodes: rfNodes, edges: rfEdges };
}

export function GraphPage() {
  const queryClient = useQueryClient();
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [includeAuthors, setIncludeAuthors] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedNode, setSelectedNode] = useState<GraphNodeDTO | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<GraphEdgeDTO | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [focusedSubgraph, setFocusedSubgraph] = useState<SubgraphResponse | null>(null);

  const effectiveNodeTypes = useMemo(() => {
    if (selectedTypes.length > 0) return selectedTypes;
    return includeAuthors
      ? undefined
      : ALL_NODE_TYPES.filter((t) => t !== "Author");
  }, [selectedTypes, includeAuthors]);

  const { data: projectsData } = useQuery({
    queryKey: ["projects", "graph-filter"],
    queryFn: () => api.projects.list(),
  });

  const { data: subgraph, isLoading } = useQuery({
    queryKey: ["graph", projectId, (effectiveNodeTypes || ["ALL"]).join(",")],
    queryFn: () =>
      api.graph.getSubgraph({
        project_id: projectId || undefined,
        node_types: effectiveNodeTypes,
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
    () =>
      layoutGraph(
        activeData,
        selectedNode?.id || null,
        selectedEdge?.id || null,
        hoveredNodeId,
        hoveredEdgeId
      ),
    [activeData, selectedNode?.id, selectedEdge?.id, hoveredNodeId, hoveredEdgeId]
  );

  const nodeById = useMemo(
    () => new Map(activeData.nodes.map((n) => [n.id, n])),
    [activeData.nodes]
  );
  const edgeById = useMemo(
    () => new Map(activeData.edges.map((e) => [e.id, e])),
    [activeData.edges]
  );

  const selectedNodeConnections = useMemo(() => {
    if (!selectedNode) return [];
    const list: { node: GraphNodeDTO; relation: string; edge: GraphEdgeDTO }[] = [];
    for (const e of activeData.edges) {
      if (e.source_node_id === selectedNode.id) {
        const other = nodeById.get(e.target_node_id);
        if (other) list.push({ node: other, relation: formatRelation(e.relation_type), edge: e });
      } else if (e.target_node_id === selectedNode.id) {
        const other = nodeById.get(e.source_node_id);
        if (other) list.push({ node: other, relation: formatRelation(e.relation_type), edge: e });
      }
    }
    return list;
  }, [selectedNode, activeData.edges, nodeById]);

  const sharedBridgeCount = useMemo(
    () => rfNodes.filter((n) => n.data.isSharedBridge).length,
    [rfNodes]
  );

  const toggleType = (t: string) => {
    setFocusedSubgraph(null);
    setSelectedNode(null);
    setSelectedEdge(null);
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

  const flowKey = `${projectId}-${(effectiveNodeTypes || ["ALL"]).join(",")}-${
    focusedSubgraph ? "focus" : "full"
  }-${activeData.nodes.length}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">
            Entity &amp; Relationship Explorer
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Knowledge graph</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Shared concepts sit above papers as bridges; paper-specific methods, findings, and
            limitations cluster directly below each source.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={includeAuthors ? "primary" : "secondary"}
            onClick={() => {
              setSelectedTypes([]);
              setFocusedSubgraph(null);
              setIncludeAuthors((v) => !v);
            }}
          >
            <Users className="h-3.5 w-3.5" />
            {includeAuthors ? "Showing authors" : "Include authors"}
          </Button>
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
            <RefreshCw
              className={`h-3.5 w-3.5 ${rebuildMutation.isPending ? "animate-spin" : ""}`}
            />
            Rebuild from library
          </Button>
        </div>
      </div>

      <Card className="space-y-3 p-4">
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
              setSelectedNode(null);
              setSelectedEdge(null);
              setProjectId(e.target.value);
            }}
            aria-label="Filter graph by project"
            className="h-9 max-w-full rounded-md border border-line bg-surface px-2.5 text-sm text-ink md:max-w-[260px]"
          >
            <option value="">Entire library graph</option>
            {(projectsData?.items || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ALL_NODE_TYPES.map((type) => {
            const palette = NODE_PALETTE[type] || NODE_PALETTE.Topic;
            const active = selectedTypes.includes(type);
            const muted = selectedTypes.length === 0 && type === "Author" && !includeAuthors;
            return (
              <button
                key={type}
                type="button"
                onClick={() => toggleType(type)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent-soft text-accent"
                    : muted
                      ? "border-line bg-paper text-ink-subtle hover:text-ink"
                      : "border-line bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: palette.accent, opacity: muted ? 0.35 : 1 }}
                />
                {type}
              </button>
            );
          })}
          <span className="ml-auto font-mono text-[11px] text-ink-subtle">
            {activeData.nodes.length} nodes · {activeData.edges.length} edges
            {sharedBridgeCount > 0 ? ` · ${sharedBridgeCount} shared` : ""}
            {activeData.truncated ? " (capped)" : ""}
          </span>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="relative h-[580px] overflow-hidden border-line bg-[#FAF9F6] lg:col-span-3">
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
              key={flowKey}
              className="light"
              style={{ colorScheme: "light", backgroundColor: "#FAF9F6" }}
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              fitView
              fitViewOptions={{ padding: 0.16, maxZoom: 1 }}
              minZoom={0.2}
              maxZoom={1.8}
              onPaneClick={() => {
                setSelectedNode(null);
                setSelectedEdge(null);
              }}
              onNodeClick={(_, node) => {
                setSelectedNode(nodeById.get(node.id) || null);
                setSelectedEdge(null);
              }}
              onEdgeClick={(_, edge) => {
                setSelectedEdge(edgeById.get(edge.id) || null);
                setSelectedNode(null);
              }}
              onNodeMouseEnter={(_, node) => setHoveredNodeId(node.id)}
              onNodeMouseLeave={() => setHoveredNodeId(null)}
              onEdgeMouseEnter={(_, edge) => setHoveredEdgeId(edge.id)}
              onEdgeMouseLeave={() => setHoveredEdgeId(null)}
            >
              <Background
                variant={BackgroundVariant.Dots}
                color="#D6D3CB"
                gap={20}
                size={1.2}
              />
              <Controls
                showInteractive={false}
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E4E2DC",
                  borderRadius: 8,
                  boxShadow: "0 2px 8px rgba(15,23,42,0.08)",
                }}
              />
              <MiniMap
                pannable
                zoomable
                maskColor="rgba(244,242,237,0.72)"
                nodeColor={(n) =>
                  NODE_PALETTE[(n.data as { nodeType?: string })?.nodeType || "Topic"]?.accent ||
                  "#64748B"
                }
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E4E2DC",
                  borderRadius: 8,
                }}
              />
            </ReactFlow>
          )}
        </Card>

        <Card className="flex max-h-[580px] flex-col overflow-hidden p-4 lg:col-span-1">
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

          <div className="mt-3 flex-1 overflow-y-auto pr-1">
            {selectedNode ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2">
                  <Badge tone="accent">{selectedNode.node_type}</Badge>
                  {selectedNode.year && (
                    <span className="font-mono text-[11px] text-ink-subtle">
                      {selectedNode.year}
                    </span>
                  )}
                </div>
                <p className="text-[13px] font-semibold leading-snug text-ink">
                  {selectedNode.label}
                </p>

                <div className="flex flex-col gap-2 pt-1">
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

                {selectedNodeConnections.length > 0 && (
                  <div className="space-y-1.5 border-t border-line pt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      Connected ({selectedNodeConnections.length})
                    </p>
                    {selectedNodeConnections.map(({ node, relation, edge }) => {
                      const palette = NODE_PALETTE[node.node_type] || NODE_PALETTE.Topic;
                      return (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => {
                            setSelectedNode(node);
                            setSelectedEdge(null);
                          }}
                          className="flex w-full items-start gap-2 rounded-md border border-line bg-paper px-2.5 py-1.5 text-left transition-colors hover:border-accent/50 hover:bg-surface"
                        >
                          <span
                            className="mt-1 h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: palette.accent }}
                          />
                          <div className="min-w-0">
                            <p className="line-clamp-2 text-[11px] font-medium text-ink">
                              {node.label}
                            </p>
                            <p className="text-[10px] text-ink-subtle">
                              {node.node_type} · {relation}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : selectedEdge ? (
              <div className="space-y-3 text-xs">
                <Badge tone="teal">{formatRelation(selectedEdge.relation_type)}</Badge>
                <div className="space-y-1">
                  <div className="flex justify-between text-ink-muted">
                    <span>Confidence</span>
                    <span className="font-mono text-ink">
                      {Math.round(selectedEdge.confidence * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${Math.round(selectedEdge.confidence * 100)}%` }}
                    />
                  </div>
                </div>
                <p className="text-ink-muted">
                  Method:{" "}
                  <span className="font-mono text-[11px] text-ink">
                    {selectedEdge.extraction_method}
                  </span>
                </p>
                {selectedEdge.page_ref && (
                  <p className="text-ink-muted">
                    Page: <span className="font-mono text-ink">p.{selectedEdge.page_ref}</span>
                  </p>
                )}
                {selectedEdge.evidence_snippet && (
                  <div className="rounded-md border border-line bg-paper p-2.5 text-[11px] leading-relaxed text-ink">
                    &ldquo;{selectedEdge.evidence_snippet}&rdquo;
                  </div>
                )}
                <Link to={`/papers/${selectedEdge.source_paper_id}`}>
                  <Button size="sm" className="w-full">
                    Open source paper
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-3 text-xs leading-relaxed text-ink-subtle">
                <p>
                  Hover any node to highlight its connections. Click a node to inspect linked
                  papers and concepts, or click an edge to verify its source snippet.
                </p>
                <div className="rounded-md border border-line bg-paper p-2.5 text-[11px] text-ink-muted">
                  <p className="font-medium text-ink">Tip for richer graphs</p>
                  <p className="mt-1">
                    Click <strong className="text-ink">Rebuild from library</strong> after updating
                    to also extract models, datasets, metrics, findings, and limitations from
                    imported paper abstracts.
                  </p>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
