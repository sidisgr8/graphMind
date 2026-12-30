import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  type Edge,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Eye,
  GitFork,
  Hand,
  Maximize2,
  Minimize2,
  MousePointerClick,
  PanelRight,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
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

const NODE_TYPE_LABELS: Record<string, string> = {
  Paper: "Paper",
  Model: "Method / Concept",
  Dataset: "Dataset / Target",
  Metric: "Metric / Variable",
  Topic: "Topic",
  Finding: "Finding",
  Limitation: "Limitation",
  Author: "Author",
};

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

  // Tier classification:
  // 1. Shared bridges (>= 2 papers) -> crisp centered grid ABOVE papers
  // 2. Single-paper entities -> tidy 2-column stack DIRECTLY UNDER their paper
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

  // Ego-network dimming ONLY on intentional click/selection (never flickers or sticks on hover!)
  const activeNodeSet = new Set<string>();
  const activeEdgeSet = new Set<string>();
  if (selectedNodeId && nodeMap.has(selectedNodeId)) {
    activeNodeSet.add(selectedNodeId);
    for (const e of subgraph.edges) {
      if (e.source_node_id === selectedNodeId || e.target_node_id === selectedNodeId) {
        activeNodeSet.add(e.source_node_id);
        activeNodeSet.add(e.target_node_id);
        activeEdgeSet.add(e.id);
      }
    }
  } else if (selectedEdgeId) {
    const edge = subgraph.edges.find((x) => x.id === selectedEdgeId);
    if (edge) {
      activeEdgeSet.add(edge.id);
      activeNodeSet.add(edge.source_node_id);
      activeNodeSet.add(edge.target_node_id);
    }
  }
  const hasSelection = activeNodeSet.size > 0;

  const rfNodes: GraphEntityFlowNode[] = subgraph.nodes.map((n) => {
    const isBridge = n.node_type !== "Paper" && (connectedPapers.get(n.id)?.size || 0) >= 2;
    const deg = neighbors.get(n.id)?.size || 0;
    return {
      id: n.id,
      type: "entity",
      draggable: false,
      selectable: true,
      position: positions.get(n.id) || { x: 0, y: 0 },
      data: {
        label: n.label,
        nodeType: n.node_type,
        year: n.year,
        degree: isBridge ? connectedPapers.get(n.id)?.size || deg : deg,
        isSharedBridge: isBridge,
        selected: n.id === selectedNodeId,
        dimmed: hasSelection && !activeNodeSet.has(n.id),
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
      const isSelected = activeEdgeSet.has(e.id);
      const isHovered = e.id === hoveredEdgeId;
      const dimmed = hasSelection && !isSelected && !isHovered;

      const source = isBridgeEdge ? e.target_node_id : e.source_node_id;
      const target = isBridgeEdge ? e.source_node_id : e.target_node_id;

      return {
        id: e.id,
        source,
        target,
        type: "default",
        interactionWidth: 20, // generous click target so edges are easy to click!
        animated: isSelected,
        label: isSelected || isHovered ? formatRelation(e.relation_type) : undefined,
        labelStyle: {
          fontSize: 10,
          fontWeight: 600,
          fill: "#1E293B",
        },
        labelBgStyle: {
          fill: "#FFFFFF",
          fillOpacity: 0.96,
        },
        labelBgPadding: [5, 2] as [number, number],
        labelBgBorderRadius: 4,
        style: {
          stroke: accent,
          strokeWidth: isSelected ? 2.6 : isHovered ? 2.2 : isBridgeEdge ? 1.8 : 1.35,
          opacity: dimmed ? 0.16 : isSelected || isHovered ? 1 : 0.58,
          cursor: "pointer",
        },
      };
    });

  return { nodes: rfNodes, edges: rfEdges };
}

export function GraphPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const flowRef = useRef<ReactFlowInstance<GraphEntityFlowNode, Edge> | null>(null);

  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [includeAuthors, setIncludeAuthors] = useState(false);
  const [projectId, setProjectId] = useState(() => searchParams.get("project") || "");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedNode, setSelectedNode] = useState<GraphNodeDTO | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<GraphEdgeDTO | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [focusedSubgraph, setFocusedSubgraph] = useState<SubgraphResponse | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showInspector, setShowInspector] = useState(false);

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
      setHoveredEdgeId(null);
      queryClient.invalidateQueries({ queryKey: ["graph"] });
    },
  });

  const expandMutation = useMutation({
    mutationFn: (nodeId: string) => api.graph.neighbours(nodeId, 1),
    onSuccess: (res) => {
      setFocusedSubgraph(res);
      setHoveredEdgeId(null);
    },
  });

  const activeData = focusedSubgraph || subgraph || { nodes: [], edges: [], truncated: false };
  const { nodes: rfNodes, edges: rfEdges } = useMemo(
    () => layoutGraph(activeData, selectedNode?.id || null, selectedEdge?.id || null, hoveredEdgeId),
    [activeData, selectedNode?.id, selectedEdge?.id, hoveredEdgeId]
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

  const handleFitView = useCallback(() => {
    flowRef.current?.fitView({ padding: 0.16, maxZoom: 1, duration: 280 });
  }, []);

  const handleShowAll = useCallback(() => {
    setSelectedNode(null);
    setSelectedEdge(null);
    setHoveredEdgeId(null);
    setFocusedSubgraph(null);
    setTimeout(() => {
      flowRef.current?.fitView({ padding: 0.16, maxZoom: 1, duration: 280 });
    }, 30);
  }, []);

  // Lock body scroll and auto-refit canvas whenever entering/exiting full screen
  useEffect(() => {
    if (isFullscreen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const timer = setTimeout(() => {
        flowRef.current?.fitView({ padding: 0.12, maxZoom: 1.15, duration: 240 });
      }, 60);
      return () => {
        clearTimeout(timer);
        document.body.style.overflow = prev;
      };
    }
    const timer = setTimeout(() => {
      flowRef.current?.fitView({ padding: 0.16, maxZoom: 1, duration: 240 });
    }, 60);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  // Press Escape: first clear focus/selection, or exit full screen if already showing all branches!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedNode || selectedEdge || focusedSubgraph) {
          handleShowAll();
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleShowAll, isFullscreen, selectedNode, selectedEdge, focusedSubgraph]);

  const toggleType = (t: string) => {
    setFocusedSubgraph(null);
    setSelectedNode(null);
    setSelectedEdge(null);
    setHoveredEdgeId(null);
    setSelectedTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    const matches = await api.graph.search(searchTerm.trim());
    if (matches.length > 0) {
      setSelectedNode(matches[0]);
      setSelectedEdge(null);
      setHoveredEdgeId(null);
      const nb = await api.graph.neighbours(matches[0].id, 1);
      setFocusedSubgraph(nb);
    }
  };

  const hasFilterOrFocus = Boolean(selectedNode || selectedEdge || focusedSubgraph);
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
            Shared concepts bridge papers above; methods, findings, and limitations sit below each
            paper. Drag anywhere to pan, click to inspect, or press <kbd className="rounded border border-line bg-surface px-1 font-mono text-[11px]">Esc</kbd> to show all.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={includeAuthors ? "primary" : "secondary"}
            onClick={() => {
              setSelectedTypes([]);
              setFocusedSubgraph(null);
              setSelectedNode(null);
              setSelectedEdge(null);
              setIncludeAuthors((v) => !v);
            }}
          >
            <Users className="h-3.5 w-3.5" />
            {includeAuthors ? "Showing authors" : "Include authors"}
          </Button>
          {hasFilterOrFocus && (
            <Button size="sm" variant="secondary" onClick={handleShowAll}>
              <Eye className="h-3.5 w-3.5" />
              Show all
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setShowInspector(false);
              setIsFullscreen(true);
            }}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Full screen
          </Button>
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
                placeholder="Search paper, concept, molecule, instrument, or author…"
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
              setHoveredEdgeId(null);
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
                {NODE_TYPE_LABELS[type] || type}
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

      <div
        className={
          isFullscreen
            ? "fixed inset-0 z-50 flex flex-col bg-[#FAF9F6]"
            : "grid gap-4 lg:grid-cols-4"
        }
      >
        {isFullscreen && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 py-2.5 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <span className="font-serif text-base font-semibold text-ink">Knowledge graph</span>
              <span className="hidden font-mono text-[11px] text-ink-subtle sm:inline">
                {activeData.nodes.length} nodes · {activeData.edges.length} edges
                {sharedBridgeCount > 0 ? ` · ${sharedBridgeCount} shared` : ""}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={includeAuthors ? "primary" : "secondary"}
                onClick={() => {
                  setSelectedTypes([]);
                  setFocusedSubgraph(null);
                  setSelectedNode(null);
                  setSelectedEdge(null);
                  setIncludeAuthors((v) => !v);
                }}
              >
                <Users className="h-3.5 w-3.5" />
                {includeAuthors ? "Showing authors" : "Authors"}
              </Button>
              {hasFilterOrFocus && (
                <Button size="sm" variant="secondary" onClick={handleShowAll}>
                  <Eye className="h-3.5 w-3.5" />
                  Show all
                </Button>
              )}
              <Button
                size="sm"
                variant={showInspector ? "primary" : "secondary"}
                onClick={() => setShowInspector((v) => !v)}
              >
                <PanelRight className="h-3.5 w-3.5" />
                Inspector
              </Button>
              <Button size="sm" variant="secondary" onClick={handleFitView}>
                <Maximize2 className="h-3.5 w-3.5" />
                Fit
              </Button>
              <Button size="sm" onClick={() => setIsFullscreen(false)}>
                <Minimize2 className="h-3.5 w-3.5" />
                Exit full screen
              </Button>
            </div>
          </div>
        )}

        <div className={isFullscreen ? "relative flex min-h-0 flex-1" : "contents"}>
        <Card
          className={
            isFullscreen
              ? "relative h-full min-w-0 flex-1 overflow-hidden rounded-none border-0 bg-[#FAF9F6]"
              : "relative h-[580px] overflow-hidden border-line bg-[#FAF9F6] lg:col-span-3"
          }
        >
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
              className="light cursor-grab active:cursor-grabbing"
              style={{ colorScheme: "light", backgroundColor: "#FAF9F6" }}
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              onInit={(instance) => {
                flowRef.current = instance;
              }}
              nodesDraggable={false}
              nodesConnectable={false}
              panOnDrag
              zoomOnScroll
              zoomOnDoubleClick={false}
              selectionOnDrag={false}
              elementsSelectable
              fitView
              fitViewOptions={{ padding: 0.16, maxZoom: 1 }}
              minZoom={0.2}
              maxZoom={1.8}
              onMoveStart={() => {
                // Prevent ghost edge highlights sticking while dragging/panning
                setHoveredEdgeId(null);
              }}
              onPaneClick={() => {
                setSelectedNode(null);
                setSelectedEdge(null);
                setHoveredEdgeId(null);
              }}
              onNodeClick={(_, node) => {
                const clicked = nodeById.get(node.id) || null;
                // Toggle off if clicking the already-selected node -> back to full view!
                setSelectedNode((prev) => {
                  const next = prev?.id === clicked?.id ? null : clicked;
                  if (isFullscreen && next) setShowInspector(true);
                  return next;
                });
                setSelectedEdge(null);
                setHoveredEdgeId(null);
              }}
              onNodeDoubleClick={(_, node) => {
                const clicked = nodeById.get(node.id);
                if (!clicked) return;
                if (clicked.node_type === "Paper" && clicked.paper_id) {
                  navigate(`/papers/${clicked.paper_id}`);
                } else {
                  setSelectedNode(clicked);
                  setSelectedEdge(null);
                  expandMutation.mutate(clicked.id);
                }
              }}
              onEdgeClick={(_, edge) => {
                const clicked = edgeById.get(edge.id) || null;
                // Toggle off if clicking the already-selected edge -> back to full view!
                setSelectedEdge((prev) => {
                  const next = prev?.id === clicked?.id ? null : clicked;
                  if (isFullscreen && next) setShowInspector(true);
                  return next;
                });
                setSelectedNode(null);
                setHoveredEdgeId(null);
              }}
              onEdgeMouseEnter={(_, edge) => setHoveredEdgeId(edge.id)}
              onEdgeMouseLeave={() => setHoveredEdgeId(null)}
            >
              <Panel position="top-left">
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-white/95 px-2.5 py-1.5 text-[11px] shadow-sm backdrop-blur">
                  {hasFilterOrFocus ? (
                    <>
                      <span className="max-w-[200px] truncate font-medium text-ink">
                        {selectedNode
                          ? `${selectedNode.node_type}: ${selectedNode.label}`
                          : selectedEdge
                            ? formatRelation(selectedEdge.relation_type)
                            : "Focused neighborhood"}
                      </span>
                      <button
                        type="button"
                        onClick={handleShowAll}
                        className="inline-flex items-center gap-1 rounded bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-white transition-colors hover:opacity-90"
                      >
                        <Eye className="h-3 w-3" />
                        Show all
                      </button>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-ink-muted">
                      <Hand className="h-3 w-3 text-ink-subtle" />
                      Drag to pan
                      <span className="text-line">·</span>
                      <MousePointerClick className="h-3 w-3 text-ink-subtle" />
                      Click to focus
                    </span>
                  )}
                  <span className="text-line">|</span>
                  <button
                    type="button"
                    onClick={handleFitView}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-ink-muted transition-colors hover:bg-paper hover:text-ink"
                    title="Fit entire graph in view"
                  >
                    <Maximize2 className="h-3 w-3" />
                    Fit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isFullscreen) setShowInspector(false);
                      setIsFullscreen((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-ink-muted transition-colors hover:bg-paper hover:text-ink"
                    title={isFullscreen ? "Exit full screen (Esc)" : "Open full screen"}
                  >
                    {isFullscreen ? (
                      <>
                        <Minimize2 className="h-3 w-3" />
                        Exit
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3 w-3" />
                        Full screen
                      </>
                    )}
                  </button>
                </div>
              </Panel>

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

        {(!isFullscreen || showInspector) && (
        <Card
          className={
            isFullscreen
              ? "flex h-full w-[340px] max-w-[90vw] shrink-0 flex-col overflow-hidden rounded-none border-0 border-l border-line bg-white p-4 shadow-xl"
              : "flex max-h-[580px] flex-col overflow-hidden p-4 lg:col-span-1"
          }
        >
          <div className="flex items-center justify-between border-b border-line pb-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              Provenance inspector
            </h2>
            <div className="flex items-center gap-2">
              {hasFilterOrFocus && (
                <button
                  type="button"
                  onClick={handleShowAll}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                  aria-label="Show all branches"
                >
                  <X className="h-3 w-3" />
                  Show all
                </button>
              )}
              {isFullscreen && (
                <button
                  type="button"
                  onClick={() => setShowInspector(false)}
                  className="rounded px-1.5 py-0.5 text-[11px] text-ink-subtle hover:bg-paper hover:text-ink"
                  aria-label="Hide inspector"
                >
                  Hide
                </button>
              )}
            </div>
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
                    Isolate neighborhood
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
                            setHoveredEdgeId(null);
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
                <p className="font-medium text-ink">How to explore</p>
                <ul className="list-disc space-y-1.5 pl-4 text-[11.5px] text-ink-muted">
                  <li>
                    <strong className="text-ink">Drag anywhere</strong> (even over cards) to smoothly
                    pan; scroll to zoom.
                  </li>
                  <li>
                    <strong className="text-ink">Click</strong> a node or edge to highlight its
                    connections. Click it again — or click empty space — to show all.
                  </li>
                  <li>
                    <strong className="text-ink">Double-click</strong> a paper to open it, or a
                    concept to isolate its neighborhood.
                  </li>
                  <li>
                    Press <kbd className="rounded border border-line bg-paper px-1 font-mono text-[10px]">Esc</kbd>{" "}
                    or <strong className="text-ink">Show all</strong> anytime to reset.
                  </li>
                </ul>
              </div>
            )}
          </div>
        </Card>
        )}
        </div>
      </div>
    </div>
  );
}
