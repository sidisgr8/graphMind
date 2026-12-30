import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  type Connection,
  type Edge,
  type OnNodesChange,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowDownToLine,
  ArrowRightFromLine,
  Check,
  CircleDot,
  Eye,
  GitFork,
  LayoutGrid,
  Link2,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Network,
  PanelRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import {
  GraphEntityNode,
  NODE_PALETTE,
  type GraphEntityFlowNode,
} from "@/components/graph/GraphEntityNode";
import {
  buildSizeMap,
  computeGraphLayout,
  hasAnyOverlap,
  pickEdgeHandles,
  readFullText,
  resolveOverlaps,
  type GraphLayoutMode,
  type PosMap,
} from "@/components/graph/graphLayouts";
import { ApiError, api } from "@/services/api";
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

const CUSTOM_NODE_TYPES = ALL_NODE_TYPES.filter((t) => t !== "Paper");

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

const RELATION_OPTIONS = [
  { value: "USES_METHOD", label: "Uses method" },
  { value: "EVALUATED_ON", label: "Evaluated on" },
  { value: "INVESTIGATES", label: "Investigates" },
  { value: "REPORTS_FINDING", label: "Reports finding" },
  { value: "IDENTIFIES_LIMITATION", label: "Identifies limitation" },
  { value: "SUPPORTS", label: "Supports" },
  { value: "CONTRADICTS", label: "Contradicts" },
  { value: "COMPARES_WITH", label: "Compares with" },
  { value: "EXTENDS", label: "Extends" },
  { value: "CITES", label: "Cites" },
  { value: "AUTHORED_BY", label: "Authored by" },
  { value: "RELATED_TO", label: "Related to" },
];

const RELATION_LABELS: Record<string, string> = Object.fromEntries(
  RELATION_OPTIONS.map((r) => [r.value, r.label])
);

const LAYOUT_OPTIONS: Array<{
  mode: GraphLayoutMode;
  label: string;
  title: string;
  icon: typeof ArrowDownToLine;
}> = [
  { mode: "hierarchy", label: "Tree", title: "Top-to-bottom hierarchy", icon: ArrowDownToLine },
  { mode: "horizontal", label: "Flow", title: "Left-to-right swimlanes", icon: ArrowRightFromLine },
  { mode: "radial", label: "Radial", title: "Mind-map orbital rings", icon: CircleDot },
  { mode: "force", label: "Network", title: "Organic spring clusters", icon: Network },
];

const LAYOUT_STORAGE_KEY = "gm_graph_layout_mode";

function loadInitialLayout(): GraphLayoutMode {
  try {
    const saved = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (saved === "hierarchy" || saved === "horizontal" || saved === "radial" || saved === "force") {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return "hierarchy";
}

const nodeTypes = { entity: GraphEntityNode };

function formatRelation(rel: string): string {
  return RELATION_LABELS[rel] || rel.replaceAll("_", " ").toLowerCase();
}

function readSavedPos(node: GraphNodeDTO): { x: number; y: number } | null {
  const x = node.properties?.x;
  const y = node.properties?.y;
  if (typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y)) {
    return { x, y };
  }
  return null;
}

function readSavedWidth(node: GraphNodeDTO): number | undefined {
  const w = node.properties?.w;
  if (typeof w === "number" && Number.isFinite(w) && w >= 180 && w <= 560) {
    return Math.round(w);
  }
  return undefined;
}

export function GraphPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const flowRef = useRef<ReactFlowInstance<GraphEntityFlowNode, Edge> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef<PosMap>({});
  const dragStartSnapshotRef = useRef<PosMap | null>(null);

  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [includeAuthors, setIncludeAuthors] = useState(false);
  const [projectId, setProjectId] = useState(() => searchParams.get("project") || "");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [focusedSubgraph, setFocusedSubgraph] = useState<SubgraphResponse | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showInspector, setShowInspector] = useState(true);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>(loadInitialLayout);

  // Interactive movement, resizing & editing state
  const [positions, setPositions] = useState<PosMap>({});
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [undoStack, setUndoStack] = useState<PosMap[]>([]);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [toastError, setToastError] = useState<string | null>(null);

  // Connect mode & pending connection modal
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<{ sourceId: string; targetId: string } | null>(
    null
  );
  const [pendingRelation, setPendingRelation] = useState("USES_METHOD");
  const [pendingEvidence, setPendingEvidence] = useState("");

  // Inspector mode: view / edit / create
  const [inspectorMode, setInspectorMode] = useState<"inspect" | "edit" | "create">("inspect");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create node form
  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState("Topic");
  const [newYear, setNewYear] = useState("");
  const [newNote, setNewNote] = useState("");
  const [newLinkToSelected, setNewLinkToSelected] = useState(true);
  const [newLinkRelation, setNewLinkRelation] = useState("RELATED_TO");

  // Edit node form
  const [editLabel, setEditLabel] = useState("");
  const [editType, setEditType] = useState("Topic");
  const [editYear, setEditYear] = useState("");
  const [editNote, setEditNote] = useState("");

  // Edit edge form
  const [editEdgeRel, setEditEdgeRel] = useState("RELATED_TO");
  const [editEdgePage, setEditEdgePage] = useState("");
  const [editEdgeEvidence, setEditEdgeEvidence] = useState("");
  const [editEdgeConf, setEditEdgeConf] = useState(100);

  // Quick link from inside Inspector
  const [quickTargetId, setQuickTargetId] = useState("");
  const [quickRelation, setQuickRelation] = useState("RELATED_TO");

  const effectiveNodeTypes = useMemo(() => {
    if (selectedTypes.length > 0) return selectedTypes;
    return includeAuthors ? undefined : ALL_NODE_TYPES.filter((t) => t !== "Author");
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
        max_nodes: 100,
      }),
  });

  const activeData = useMemo(
    () => focusedSubgraph || subgraph || { nodes: [], edges: [], truncated: false },
    [focusedSubgraph, subgraph]
  );

  const nodeById = useMemo(
    () => new Map(activeData.nodes.map((n) => [n.id, n])),
    [activeData.nodes]
  );
  const edgeById = useMemo(
    () => new Map(activeData.edges.map((e) => [e.id, e])),
    [activeData.edges]
  );

  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) || null : null;
  const selectedEdge = selectedEdgeId ? edgeById.get(selectedEdgeId) || null : null;

  // Helper: read live React Flow measured sizes when nodes are already mounted
  const getMeasuredSizes = useCallback((): Record<string, { w: number; h: number }> => {
    const out: Record<string, { w: number; h: number }> = {};
    const liveNodes = flowRef.current?.getNodes() || [];
    for (const ln of liveNodes) {
      if (ln.measured?.width && ln.measured?.height) {
        out[ln.id] = { w: ln.measured.width, h: ln.measured.height };
      }
    }
    return out;
  }, []);

  // Hydrate node positions: honor clean saved coordinates; automatically de-overlap stale layouts
  useEffect(() => {
    if (!activeData.nodes.length) {
      setPositions({});
      return;
    }
    const nextWidths: Record<string, number> = {};
    for (const n of activeData.nodes) {
      const savedW = readSavedWidth(n);
      if (savedW !== undefined) nextWidths[n.id] = savedW;
    }
    const sizes = buildSizeMap(activeData.nodes, { ...nextWidths, ...widths }, expandedIds);
    const auto = computeGraphLayout(layoutMode, activeData, sizes);

    setPositions((prev) => {
      const merged: PosMap = {};
      let missingCount = 0;
      for (const n of activeData.nodes) {
        const saved = readSavedPos(n);
        if (saved) merged[n.id] = saved;
        else if (prev[n.id]) merged[n.id] = prev[n.id];
        else {
          merged[n.id] = auto[n.id] || { x: 0, y: 0 };
          missingCount += 1;
        }
      }
      // Guarantee zero overlapping cards even if older saved coordinates collide with full titles
      if (missingCount === activeData.nodes.length) return auto;
      if (hasAnyOverlap(activeData.nodes, merged, sizes, 14, 14)) {
        return resolveOverlaps(activeData.nodes, merged, sizes, 34, 28);
      }
      return merged;
    });
    setWidths((prev) => {
      const next: Record<string, number> = { ...prev };
      for (const n of activeData.nodes) {
        const savedW = readSavedWidth(n);
        if (savedW && next[n.id] === undefined) next[n.id] = savedW;
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeData]);

  // Sync edit form whenever user switches selected node/edge
  useEffect(() => {
    if (selectedNode) {
      setEditLabel(selectedNode.label);
      setEditType(selectedNode.node_type);
      setEditYear(selectedNode.year ? String(selectedNode.year) : "");
      setEditNote(typeof selectedNode.properties?.note === "string" ? selectedNode.properties.note : "");
      setConfirmDeleteId(null);
      setQuickTargetId("");
    }
  }, [selectedNode]);

  useEffect(() => {
    if (selectedEdge) {
      setEditEdgeRel(selectedEdge.relation_type);
      setEditEdgePage(selectedEdge.page_ref ? String(selectedEdge.page_ref) : "");
      setEditEdgeEvidence(selectedEdge.evidence_snippet || "");
      setEditEdgeConf(Math.round(selectedEdge.confidence * 100));
      setConfirmDeleteId(null);
    }
  }, [selectedEdge]);

  const showError = useCallback((err: unknown, fallback: string) => {
    setToastError(err instanceof ApiError ? err.message : fallback);
    setTimeout(() => setToastError(null), 4500);
  }, []);

  // Debounced position save to Neon PostgreSQL
  const flushSavePositions = useCallback(async () => {
    const batch = pendingSaveRef.current;
    pendingSaveRef.current = {};
    const entries = Object.entries(batch).map(([id, p]) => ({ id, x: p.x, y: p.y }));
    if (entries.length === 0) return;
    setSaveState("saving");
    try {
      await api.graph.savePositions(entries);
      setSaveState("saved");
      setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1800);
    } catch (err) {
      setSaveState("error");
      showError(err, "Failed to save node positions.");
    }
  }, [showError]);

  const queuePositionSave = useCallback(
    (updates: PosMap) => {
      pendingSaveRef.current = { ...pendingSaveRef.current, ...updates };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void flushSavePositions();
      }, 380);
    },
    [flushSavePositions]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleNodesChange = useCallback<OnNodesChange<GraphEntityFlowNode>>((changes) => {
    const positionChanges = changes.getByType("position");
    if (positionChanges.length === 0) return;
    const moveUpdates: PosMap = {};
    let hasMove = false;
    for (const c of positionChanges) {
      if (c.position) {
        moveUpdates[c.id] = { x: c.position.x, y: c.position.y };
        hasMove = true;
      }
    }
    if (hasMove) {
      setPositions((prev) => ({ ...prev, ...moveUpdates }));
    }
  }, []);

  const handleToggleExpand = useCallback(
    (id: string) => {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        // Push neighboring cards smoothly out of the way when expanding long text
        const sizes = buildSizeMap(activeData.nodes, widths, next, getMeasuredSizes());
        setPositions((curPos) =>
          hasAnyOverlap(activeData.nodes, curPos, sizes, 14, 14)
            ? resolveOverlaps(activeData.nodes, curPos, sizes, 34, 28)
            : curPos
        );
        return next;
      });
    },
    [activeData.nodes, widths, getMeasuredSizes]
  );

  const handleResizePreview = useCallback((id: string, width: number) => {
    const clamped = Math.max(180, Math.min(560, Math.round(width)));
    setWidths((prev) => (prev[id] === clamped ? prev : { ...prev, [id]: clamped }));
  }, []);

  const handleResizeEnd = useCallback(
    async (id: string, width: number) => {
      const clamped = Math.max(180, Math.min(560, Math.round(width)));
      const nextWidths = { ...widths, [id]: clamped };
      setWidths(nextWidths);
      // Prevent widened card from covering adjacent nodes
      const sizes = buildSizeMap(activeData.nodes, nextWidths, expandedIds, getMeasuredSizes());
      setPositions((curPos) => {
        if (!hasAnyOverlap(activeData.nodes, curPos, sizes, 16, 16)) return curPos;
        const fixed = resolveOverlaps(activeData.nodes, curPos, sizes, 34, 28);
        queuePositionSave(fixed);
        return fixed;
      });
      setSaveState("saving");
      try {
        await api.graph.updateNode(id, { w: clamped });
        setSaveState("saved");
        setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1800);
      } catch (err) {
        setSaveState("error");
        showError(err, "Failed to save card width.");
      }
    },
    [activeData.nodes, expandedIds, getMeasuredSizes, queuePositionSave, showError, widths]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setPositions(last);
      queuePositionSave(last);
      return prev.slice(0, -1);
    });
  }, [queuePositionSave]);

  const invalidateGraph = useCallback(() => {
    setFocusedSubgraph(null);
    void queryClient.invalidateQueries({ queryKey: ["graph"] });
  }, [queryClient]);

  // Mutations
  const rebuildMutation = useMutation({
    mutationFn: api.graph.rebuild,
    onSuccess: () => {
      setFocusedSubgraph(null);
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setHoveredEdgeId(null);
      void queryClient.invalidateQueries({ queryKey: ["graph"] });
    },
    onError: (err) => showError(err, "Graph rebuild failed."),
  });

  const expandMutation = useMutation({
    mutationFn: (nodeId: string) => api.graph.neighbours(nodeId, 1),
    onSuccess: (res) => {
      setFocusedSubgraph(res);
      setHoveredEdgeId(null);
    },
  });

  const createNodeMutation = useMutation({
    mutationFn: async () => {
      // Spawn cleanly near center of current viewport
      const center = flowRef.current?.screenToFlowPosition({
        x: window.innerWidth * 0.42,
        y: window.innerHeight * 0.48,
      }) || { x: 0, y: 0 };
      const created = await api.graph.createNode({
        label: newLabel.trim(),
        node_type: newType,
        year: newYear ? Number(newYear) : null,
        note: newNote.trim() || null,
        project_id: projectId || null,
        x: center.x - 100,
        y: center.y - 35,
      });
      if (newLinkToSelected && selectedNode) {
        try {
          await api.graph.createEdge({
            source_node_id: selectedNode.id,
            target_node_id: created.id,
            relation_type: newLinkRelation,
            source_paper_id: selectedNode.paper_id || null,
            confidence: 1.0,
          });
        } catch (err) {
          showError(err, "Node added, but connection could not be created.");
        }
      }
      return created;
    },
    onSuccess: (created) => {
      setNewLabel("");
      setNewYear("");
      setNewNote("");
      setInspectorMode("inspect");
      setSelectedNodeId(created.id);
      setSelectedEdgeId(null);
      invalidateGraph();
    },
    onError: (err) => showError(err, "Could not create node."),
  });

  const updateNodeMutation = useMutation({
    mutationFn: () => {
      if (!selectedNode) throw new Error("No node selected");
      return api.graph.updateNode(selectedNode.id, {
        label: editLabel.trim(),
        node_type: selectedNode.node_type === "Paper" ? "Paper" : editType,
        year: editYear ? Number(editYear) : undefined,
        clear_year: !editYear,
        note: editNote,
      });
    },
    onSuccess: () => {
      setInspectorMode("inspect");
      invalidateGraph();
    },
    onError: (err) => showError(err, "Could not save node changes."),
  });

  const deleteNodeMutation = useMutation({
    mutationFn: (id: string) => api.graph.deleteNode(id),
    onSuccess: () => {
      setSelectedNodeId(null);
      setConfirmDeleteId(null);
      setInspectorMode("inspect");
      invalidateGraph();
    },
    onError: (err) => showError(err, "Could not delete node."),
  });

  const createEdgeMutation = useMutation({
    mutationFn: (args: {
      sourceId: string;
      targetId: string;
      relation: string;
      evidence?: string;
    }) =>
      api.graph.createEdge({
        source_node_id: args.sourceId,
        target_node_id: args.targetId,
        relation_type: args.relation,
        evidence_snippet: args.evidence?.trim() || null,
        confidence: 1.0,
      }),
    onSuccess: (edge) => {
      setPendingLink(null);
      setPendingEvidence("");
      setConnectSourceId(null);
      setConnectMode(false);
      setSelectedEdgeId(edge.id);
      setSelectedNodeId(null);
      setQuickTargetId("");
      setShowInspector(true);
      invalidateGraph();
    },
    onError: (err) => showError(err, "Could not create connection."),
  });

  const updateEdgeMutation = useMutation({
    mutationFn: () => {
      if (!selectedEdge) throw new Error("No edge selected");
      return api.graph.updateEdge(selectedEdge.id, {
        relation_type: editEdgeRel,
        page_ref: editEdgePage ? Number(editEdgePage) : undefined,
        clear_page_ref: !editEdgePage,
        evidence_snippet: editEdgeEvidence,
        confidence: editEdgeConf / 100,
      });
    },
    onSuccess: () => {
      setInspectorMode("inspect");
      invalidateGraph();
    },
    onError: (err) => showError(err, "Could not update connection."),
  });

  const deleteEdgeMutation = useMutation({
    mutationFn: (id: string) => api.graph.deleteEdge(id),
    onSuccess: () => {
      setSelectedEdgeId(null);
      setConfirmDeleteId(null);
      setInspectorMode("inspect");
      invalidateGraph();
    },
    onError: (err) => showError(err, "Could not delete connection."),
  });

  const applyLayoutMode = useCallback(
    (mode: GraphLayoutMode, persistReset = false) => {
      setLayoutMode(mode);
      try {
        localStorage.setItem(LAYOUT_STORAGE_KEY, mode);
      } catch {
        // ignore storage errors
      }
      if (!activeData.nodes.length) return;
      setUndoStack((prev) => [...prev.slice(-19), { ...positions }]);
      const sizes = buildSizeMap(activeData.nodes, widths, expandedIds, getMeasuredSizes());
      const fresh = computeGraphLayout(mode, activeData, sizes);
      setPositions(fresh);
      if (persistReset) {
        setSaveState("saving");
        api.graph
          .resetPositions(projectId || null)
          .then(() => {
            setSaveState("saved");
            setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1800);
            void queryClient.invalidateQueries({ queryKey: ["graph"] });
          })
          .catch((err) => {
            setSaveState("error");
            showError(err, "Could not reset layout.");
          });
      } else {
        queuePositionSave(fresh);
      }
      setTimeout(() => {
        flowRef.current?.fitView({ padding: 0.14, maxZoom: 1, duration: 360 });
      }, 60);
    },
    [activeData, expandedIds, getMeasuredSizes, positions, projectId, queryClient, queuePositionSave, showError, widths]
  );

  const handleAutoArrange = useCallback(() => {
    applyLayoutMode(layoutMode, layoutMode === "hierarchy");
  }, [applyLayoutMode, layoutMode]);

  // Derived visual nodes & edges for React Flow
  const { rfNodes, rfEdges, sharedBridgeCount, customCount } = useMemo(() => {
    const papers = activeData.nodes.filter((n) => n.node_type === "Paper");
    const paperIds = new Set(papers.map((p) => p.id));
    const neighbors = new Map<string, Set<string>>();
    const connectedPapers = new Map<string, Set<string>>();
    for (const n of activeData.nodes) {
      neighbors.set(n.id, new Set());
      connectedPapers.set(n.id, new Set());
    }
    for (const e of activeData.edges) {
      if (!nodeById.has(e.source_node_id) || !nodeById.has(e.target_node_id)) continue;
      neighbors.get(e.source_node_id)?.add(e.target_node_id);
      neighbors.get(e.target_node_id)?.add(e.source_node_id);
      if (paperIds.has(e.source_node_id) && !paperIds.has(e.target_node_id)) {
        connectedPapers.get(e.target_node_id)?.add(e.source_node_id);
      }
      if (paperIds.has(e.target_node_id) && !paperIds.has(e.source_node_id)) {
        connectedPapers.get(e.source_node_id)?.add(e.target_node_id);
      }
    }

    const activeNodeSet = new Set<string>();
    const activeEdgeSet = new Set<string>();
    if (selectedNodeId && nodeById.has(selectedNodeId)) {
      activeNodeSet.add(selectedNodeId);
      for (const e of activeData.edges) {
        if (e.source_node_id === selectedNodeId || e.target_node_id === selectedNodeId) {
          activeNodeSet.add(e.source_node_id);
          activeNodeSet.add(e.target_node_id);
          activeEdgeSet.add(e.id);
        }
      }
    } else if (selectedEdgeId && edgeById.has(selectedEdgeId)) {
      const edge = edgeById.get(selectedEdgeId)!;
      activeEdgeSet.add(edge.id);
      activeNodeSet.add(edge.source_node_id);
      activeNodeSet.add(edge.target_node_id);
    }
    const hasSelection = activeNodeSet.size > 0 && !connectMode;
    const sizeMap = buildSizeMap(activeData.nodes, widths, expandedIds);
    const auto = computeGraphLayout(layoutMode, activeData, sizeMap);
    const renderPos: PosMap = {};
    for (const n of activeData.nodes) {
      renderPos[n.id] = positions[n.id] || readSavedPos(n) || auto[n.id] || { x: 0, y: 0 };
    }
    let bridges = 0;
    let custom = 0;

    const nodes: GraphEntityFlowNode[] = activeData.nodes.map((n) => {
      const isBridge = n.node_type !== "Paper" && (connectedPapers.get(n.id)?.size || 0) >= 2;
      if (isBridge) bridges += 1;
      const isManual = Boolean(n.properties?.manual);
      const isEdited = Boolean(n.properties?.edited);
      if (isManual) custom += 1;
      const hasNote = typeof n.properties?.note === "string" && n.properties.note.trim().length > 0;
      const deg = neighbors.get(n.id)?.size || 0;
      return {
        id: n.id,
        type: "entity",
        draggable: !connectMode,
        selectable: true,
        position: renderPos[n.id],
        data: {
          label: n.label,
          fullText: readFullText(n),
          nodeType: n.node_type,
          year: n.year,
          degree: isBridge ? connectedPapers.get(n.id)?.size || deg : deg,
          width: widths[n.id] ?? readSavedWidth(n),
          expanded: expandedIds.has(n.id),
          isSharedBridge: isBridge,
          isManual,
          isEdited,
          hasNote,
          isConnectSource: n.id === connectSourceId,
          connectMode,
          selected: n.id === selectedNodeId,
          dimmed: hasSelection && !activeNodeSet.has(n.id),
          onToggleExpand: handleToggleExpand,
          onResizePreview: handleResizePreview,
          onResizeEnd: handleResizeEnd,
        },
      };
    });

    const edges: Edge[] = activeData.edges
      .filter((e) => nodeById.has(e.source_node_id) && nodeById.has(e.target_node_id))
      .map((e) => {
        const targetNode = nodeById.get(e.target_node_id);
        const sourceNode = nodeById.get(e.source_node_id);
        const isBridgeEdge =
          sourceNode?.node_type === "Paper" &&
          targetNode?.node_type !== "Paper" &&
          (connectedPapers.get(targetNode!.id)?.size || 0) >= 2;
        const accent =
          e.relation_type === "CONTRADICTS"
            ? "#B91C1C"
            : e.relation_type === "SUPPORTS"
              ? "#15803D"
              : NODE_PALETTE[targetNode?.node_type || "Topic"]?.edge || "#64748B";
        const isSelected = activeEdgeSet.has(e.id);
        const isHovered = e.id === hoveredEdgeId;
        const isManualEdge = e.extraction_method === "manual";
        const dimmed = hasSelection && !isSelected && !isHovered;

        const source = isBridgeEdge ? e.target_node_id : e.source_node_id;
        const target = isBridgeEdge ? e.source_node_id : e.target_node_id;
        const { sourceHandle, targetHandle } = pickEdgeHandles(
          layoutMode,
          source,
          target,
          renderPos,
          sizeMap
        );

        return {
          id: e.id,
          source,
          target,
          sourceHandle,
          targetHandle,
          type: "default",
          interactionWidth: 22,
          animated: isSelected,
          label: isSelected || isHovered || isManualEdge ? formatRelation(e.relation_type) : undefined,
          labelStyle: { fontSize: 10, fontWeight: 600, fill: "#131820" },
          labelBgStyle: { fill: "#FFFFFF", fillOpacity: 0.96 },
          labelBgPadding: [6, 2] as [number, number],
          labelBgBorderRadius: 4,
          style: {
            stroke: accent,
            strokeWidth: isSelected ? 2.6 : isHovered ? 2.2 : isBridgeEdge ? 1.85 : 1.35,
            strokeDasharray: e.relation_type === "CONTRADICTS" ? "5 4" : undefined,
            opacity: dimmed ? 0.14 : isSelected || isHovered ? 1 : 0.62,
            cursor: "pointer",
          },
        };
      });

    return { rfNodes: nodes, rfEdges: edges, sharedBridgeCount: bridges, customCount: custom };
  }, [
    activeData,
    nodeById,
    edgeById,
    positions,
    widths,
    expandedIds,
    layoutMode,
    selectedNodeId,
    selectedEdgeId,
    hoveredEdgeId,
    connectMode,
    connectSourceId,
    handleToggleExpand,
    handleResizePreview,
    handleResizeEnd,
  ]);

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

  const handleFitView = useCallback(() => {
    flowRef.current?.fitView({ padding: 0.14, maxZoom: 1, duration: 280 });
  }, []);

  const handleShowAll = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setHoveredEdgeId(null);
    setFocusedSubgraph(null);
    setConnectMode(false);
    setConnectSourceId(null);
    setPendingLink(null);
    setInspectorMode("inspect");
    setTimeout(() => {
      flowRef.current?.fitView({ padding: 0.14, maxZoom: 1, duration: 280 });
    }, 30);
  }, []);

  // Full screen scroll lock & auto-fit
  useEffect(() => {
    if (isFullscreen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const t = setTimeout(() => {
        flowRef.current?.fitView({ padding: 0.12, maxZoom: 1.15, duration: 240 });
      }, 60);
      return () => {
        clearTimeout(t);
        document.body.style.overflow = prev;
      };
    }
    const t = setTimeout(() => {
      flowRef.current?.fitView({ padding: 0.14, maxZoom: 1, duration: 240 });
    }, 60);
    return () => clearTimeout(t);
  }, [isFullscreen]);

  // Keyboard shortcuts: Escape, Ctrl/Cmd+Z undo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !inField) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (e.key === "Escape") {
        if (pendingLink) setPendingLink(null);
        else if (connectMode || connectSourceId) {
          setConnectMode(false);
          setConnectSourceId(null);
        } else if (inspectorMode !== "inspect") {
          setInspectorMode("inspect");
        } else if (selectedNodeId || selectedEdgeId || focusedSubgraph) {
          handleShowAll();
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleShowAll,
    handleUndo,
    isFullscreen,
    connectMode,
    connectSourceId,
    pendingLink,
    inspectorMode,
    selectedNodeId,
    selectedEdgeId,
    focusedSubgraph,
  ]);

  const handleConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    setPendingLink({ sourceId: connection.source, targetId: connection.target });
    setPendingRelation("USES_METHOD");
    setPendingEvidence("");
  }, []);

  const toggleType = (t: string) => {
    setFocusedSubgraph(null);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setHoveredEdgeId(null);
    setSelectedTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    const matches = await api.graph.search(searchTerm.trim());
    if (matches.length > 0) {
      setSelectedNodeId(matches[0].id);
      setSelectedEdgeId(null);
      setHoveredEdgeId(null);
      setShowInspector(true);
      const nb = await api.graph.neighbours(matches[0].id, 1);
      setFocusedSubgraph(nb);
    }
  };

  const hasFilterOrFocus = Boolean(selectedNodeId || selectedEdgeId || focusedSubgraph);
  const flowKey = `${projectId}-${focusedSubgraph ? "focus" : "full"}`;

  const openCreateNode = () => {
    setInspectorMode("create");
    setShowInspector(true);
    setConfirmDeleteId(null);
  };

  const linkableNodes = useMemo(
    () =>
      activeData.nodes
        .filter((n) => n.id !== selectedNodeId)
        .sort((a, b) => a.label.localeCompare(b.label)),
    [activeData.nodes, selectedNodeId]
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-col justify-between gap-3 border-b border-line pb-4 sm:flex-row sm:items-end">
        <div className="min-w-0 max-w-2xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal">
            Interactive Workspace
          </p>
          <h1 className="mt-1 font-serif text-[28px] font-semibold leading-tight tracking-tight text-ink">
            Knowledge graph
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Drag cards to arrange your map, hover any edge handle (or click Connect) to link ideas,
            and edit nodes or citations directly.
          </p>
        </div>
        <div data-tour="graph-actions" className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <Button size="sm" onClick={openCreateNode}>
            <Plus className="h-3.5 w-3.5" />
            Add node
          </Button>
          <Button
            size="sm"
            variant={includeAuthors ? "primary" : "secondary"}
            onClick={() => {
              setSelectedTypes([]);
              setFocusedSubgraph(null);
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
              setIncludeAuthors((v) => !v);
            }}
          >
            <Users className="h-3.5 w-3.5" />
            {includeAuthors ? "Authors on" : "Authors"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => rebuildMutation.mutate()}
            disabled={rebuildMutation.isPending}
            title="Re-extract entities from library (preserves your custom nodes, edges, and positions)"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${rebuildMutation.isPending ? "animate-spin" : ""}`}
            />
            Rebuild
          </Button>
        </div>
      </header>

      {toastError && (
        <div className="flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <span>{toastError}</span>
          <button type="button" onClick={() => setToastError(null)} aria-label="Dismiss error">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <Card className="space-y-3 p-3.5">
        <div className="flex flex-col gap-2.5 md:flex-row">
          <form onSubmit={handleSearch} className="relative flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search paper, concept, molecule, instrument, or author…"
                className="bg-paper pl-9 focus:bg-surface"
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
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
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
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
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
            {customCount > 0 ? ` · ${customCount} custom` : ""}
            {activeData.truncated ? " (capped)" : ""}
          </span>
        </div>
      </Card>

      <div
        className={
          isFullscreen
            ? "fixed inset-0 z-50 flex flex-col bg-paper"
            : "grid gap-4 lg:grid-cols-12"
        }
      >
        {isFullscreen && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2.5 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <span className="font-serif text-base font-semibold text-ink">Knowledge graph</span>
              <span className="hidden font-mono text-[11px] text-ink-subtle sm:inline">
                {activeData.nodes.length} nodes · {activeData.edges.length} edges
                {sharedBridgeCount > 0 ? ` · ${sharedBridgeCount} shared` : ""}
              </span>
              {saveState === "saving" && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Saving…
                </span>
              )}
              {saveState === "saved" && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-teal">
                  <Check className="h-3 w-3" />
                  Saved
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={openCreateNode}>
                <Plus className="h-3.5 w-3.5" />
                Add node
              </Button>
              <Button
                size="sm"
                variant={connectMode ? "primary" : "secondary"}
                onClick={() => {
                  setConnectMode((v) => !v);
                  setConnectSourceId(null);
                }}
              >
                <Link2 className="h-3.5 w-3.5" />
                {connectMode ? "Linking…" : "Connect"}
              </Button>
              <Button
                size="sm"
                variant={showInspector ? "primary" : "secondary"}
                onClick={() => setShowInspector((v) => !v)}
              >
                <PanelRight className="h-3.5 w-3.5" />
                Inspector
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setIsFullscreen(false)}>
                <Minimize2 className="h-3.5 w-3.5" />
                Exit
              </Button>
            </div>
          </div>
        )}

        <div className={isFullscreen ? "relative flex min-h-0 flex-1" : "contents"}>
          <Card
            className={
              isFullscreen
                ? "relative h-full min-w-0 flex-1 overflow-hidden rounded-none border-0 bg-paper"
                : "relative h-[430px] overflow-hidden border-line bg-paper sm:h-[580px] lg:col-span-8 lg:h-[620px] xl:col-span-9"
            }
          >
            {isLoading ? (
              <div className="flex h-full items-center justify-center text-sm text-ink-muted">
                Loading research graph…
              </div>
            ) : rfNodes.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <GitFork className="h-8 w-8 text-ink-subtle" />
                <h2 className="mt-3 font-serif text-lg font-semibold text-ink">
                  No graph entities yet
                </h2>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
                  Import papers via Discover or upload PDFs, click &ldquo;Rebuild&rdquo; to extract
                  entities, or add your own custom concept node right now.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => rebuildMutation.mutate()}
                    disabled={rebuildMutation.isPending}
                  >
                    Rebuild from library
                  </Button>
                  <Button size="sm" variant="secondary" onClick={openCreateNode}>
                    <Plus className="h-3.5 w-3.5" />
                    Add custom node
                  </Button>
                </div>
              </div>
            ) : (
              <ReactFlow
                key={flowKey}
                className="light"
                style={{ colorScheme: "light", backgroundColor: "#FAF9F7" }}
                nodes={rfNodes}
                edges={rfEdges}
                nodeTypes={nodeTypes}
                connectionMode={ConnectionMode.Loose}
                connectionLineStyle={{ stroke: "#1C3D5A", strokeWidth: 2, strokeDasharray: "4 3" }}
                onInit={(instance) => {
                  flowRef.current = instance;
                }}
                onNodesChange={handleNodesChange}
                onNodeDragStart={() => {
                  dragStartSnapshotRef.current = { ...positions };
                }}
                onNodeDragStop={(_, node) => {
                  if (dragStartSnapshotRef.current) {
                    const snap = dragStartSnapshotRef.current;
                    dragStartSnapshotRef.current = null;
                    setUndoStack((prev) => [...prev.slice(-19), snap]);
                  }
                  queuePositionSave({ [node.id]: { x: node.position.x, y: node.position.y } });
                }}
                onConnect={handleConnect}
                nodesDraggable={!connectMode}
                nodesConnectable
                panOnDrag
                zoomOnScroll
                zoomOnDoubleClick={false}
                selectionOnDrag={false}
                elementsSelectable
                fitView
                fitViewOptions={{ padding: 0.14, maxZoom: 1 }}
                minZoom={0.18}
                maxZoom={1.9}
                onMoveStart={() => setHoveredEdgeId(null)}
                onPaneClick={() => {
                  if (connectMode) {
                    setConnectSourceId(null);
                    return;
                  }
                  setSelectedNodeId(null);
                  setSelectedEdgeId(null);
                  setHoveredEdgeId(null);
                  setInspectorMode("inspect");
                }}
                onNodeClick={(_, node) => {
                  if (connectMode) {
                    if (!connectSourceId) {
                      setConnectSourceId(node.id);
                    } else if (connectSourceId === node.id) {
                      setConnectSourceId(null);
                    } else {
                      setPendingLink({ sourceId: connectSourceId, targetId: node.id });
                      setPendingRelation("USES_METHOD");
                      setPendingEvidence("");
                    }
                    return;
                  }
                  setInspectorMode("inspect");
                  setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
                  setSelectedEdgeId(null);
                  setHoveredEdgeId(null);
                  setShowInspector(true);
                }}
                onNodeDoubleClick={(_, node) => {
                  if (connectMode) return;
                  const clicked = nodeById.get(node.id);
                  if (!clicked) return;
                  if (clicked.node_type === "Paper" && clicked.paper_id) {
                    navigate(`/papers/${clicked.paper_id}`);
                  } else {
                    setSelectedNodeId(clicked.id);
                    setSelectedEdgeId(null);
                    setInspectorMode("edit");
                    setShowInspector(true);
                  }
                }}
                onEdgeClick={(_, edge) => {
                  if (connectMode) return;
                  setInspectorMode("inspect");
                  setSelectedEdgeId((prev) => (prev === edge.id ? null : edge.id));
                  setSelectedNodeId(null);
                  setHoveredEdgeId(null);
                  setShowInspector(true);
                }}
                onEdgeMouseEnter={(_, edge) => setHoveredEdgeId(edge.id)}
                onEdgeMouseLeave={() => setHoveredEdgeId(null)}
              >
                {/* Clean Obsidian-Canvas-style floating studio toolbar */}
                <Panel position="top-left">
                  <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-surface/95 p-1 text-xs shadow-hairline backdrop-blur">
                    <button
                      type="button"
                      onClick={openCreateNode}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink transition-colors hover:bg-paper"
                      title="Add custom concept, method, finding, or note"
                    >
                      <Plus className="h-3.5 w-3.5 text-teal" />
                      <span className="hidden sm:inline">Node</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConnectMode((v) => !v);
                        setConnectSourceId(null);
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                        connectMode
                          ? "bg-teal text-white"
                          : "text-ink-muted hover:bg-paper hover:text-ink"
                      }`}
                      title="Click two nodes to connect them (or drag any edge dot)"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Connect</span>
                    </button>
                    <span className="mx-0.5 h-4 w-px bg-line" />
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={undoStack.length === 0}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink-muted transition-colors hover:bg-paper hover:text-ink disabled:opacity-35"
                      title="Undo last move (Ctrl+Z)"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAutoArrange()}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink-muted transition-colors hover:bg-paper hover:text-ink"
                      title="Re-run current layout with zero overlaps"
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Arrange</span>
                    </button>
                    <span className="mx-0.5 h-4 w-px bg-line" />
                    <div
                      className="inline-flex items-center gap-0.5 rounded-md bg-paper p-0.5"
                      role="group"
                      data-tour="graph-layout"
                      aria-label="Graph layout"
                    >
                      {LAYOUT_OPTIONS.map(({ mode, label, title, icon: Icon }) => {
                        const active = layoutMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => applyLayoutMode(mode)}
                            title={title}
                            aria-pressed={active}
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-all ${
                              active
                                ? "bg-accent text-white shadow-sm"
                                : "text-ink-muted hover:bg-surface hover:text-ink"
                            }`}
                          >
                            <Icon className="h-3 w-3" />
                            <span className="hidden md:inline">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <span className="mx-0.5 h-4 w-px bg-line" />
                    <button
                      type="button"
                      onClick={() => setShowMiniMap((v) => !v)}
                      title={showMiniMap ? "Hide overview minimap" : "Show overview minimap"}
                      aria-pressed={showMiniMap}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                        showMiniMap
                          ? "bg-accent-soft text-accent"
                          : "text-ink-muted hover:bg-paper hover:text-ink"
                      }`}
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleFitView}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink-muted transition-colors hover:bg-paper hover:text-ink"
                      title="Fit graph to view"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span className="hidden md:inline">Fit</span>
                    </button>
                    {hasFilterOrFocus && (
                      <>
                        <span className="mx-0.5 h-4 w-px bg-line" />
                        <button
                          type="button"
                          onClick={handleShowAll}
                          className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-1 font-semibold text-white transition-colors hover:bg-accent-hover"
                        >
                          <Eye className="h-3 w-3" />
                          Show all
                        </button>
                      </>
                    )}
                    {!isFullscreen && (
                      <>
                        <span className="mx-0.5 h-4 w-px bg-line" />
                        <button
                          type="button"
                          onClick={() => setIsFullscreen(true)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-ink-muted transition-colors hover:bg-paper hover:text-ink"
                          title="Open full screen"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                          <span className="hidden lg:inline">Expand</span>
                        </button>
                      </>
                    )}
                  </div>
                </Panel>

                {/* Subtle status / connect banner */}
                <Panel position="top-right">
                  {connectMode ? (
                    <div className="flex items-center gap-2 rounded-lg border border-teal/40 bg-teal-soft px-3 py-1.5 text-xs font-medium text-teal shadow-hairline">
                      <Link2 className="h-3.5 w-3.5" />
                      <span>
                        {connectSourceId
                          ? `Now click target node to link from "${nodeById.get(connectSourceId)?.label.slice(0, 24)}"`
                          : "Click a source node to connect"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setConnectMode(false);
                          setConnectSourceId(null);
                        }}
                        className="rounded p-0.5 hover:bg-white/60"
                        aria-label="Cancel connect mode"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : saveState !== "idle" ? (
                    <div className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface/95 px-2.5 py-1 font-mono text-[11px] shadow-hairline">
                      {saveState === "saving" && (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin text-ink-subtle" />
                          <span className="text-ink-muted">Saving layout…</span>
                        </>
                      )}
                      {saveState === "saved" && (
                        <>
                          <Check className="h-3 w-3 text-teal" />
                          <span className="text-teal">Layout saved</span>
                        </>
                      )}
                      {saveState === "error" && (
                        <span className="text-red-ink">Save failed</span>
                      )}
                    </div>
                  ) : null}
                </Panel>

                {/* Inline Link Creation Bar */}
                {pendingLink && (
                  <Panel position="bottom-center">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        createEdgeMutation.mutate({
                          sourceId: pendingLink.sourceId,
                          targetId: pendingLink.targetId,
                          relation: pendingRelation,
                          evidence: pendingEvidence,
                        });
                      }}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/30 bg-surface p-2.5 text-xs shadow-elevated"
                    >
                      <span className="max-w-[140px] truncate font-medium text-ink">
                        {nodeById.get(pendingLink.sourceId)?.label}
                      </span>
                      <select
                        value={pendingRelation}
                        onChange={(e) => setPendingRelation(e.target.value)}
                        aria-label="Relationship type"
                        className="h-7 rounded border border-line bg-paper px-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                      >
                        {RELATION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <span className="max-w-[140px] truncate font-medium text-ink">
                        {nodeById.get(pendingLink.targetId)?.label}
                      </span>
                      <Input
                        value={pendingEvidence}
                        onChange={(e) => setPendingEvidence(e.target.value)}
                        placeholder="Optional note / quote…"
                        className="h-7 w-40 text-xs"
                      />
                      <Button type="submit" size="sm" disabled={createEdgeMutation.isPending}>
                        Link
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setPendingLink(null)}
                      >
                        Cancel
                      </Button>
                    </form>
                  </Panel>
                )}

                <Background
                  variant={BackgroundVariant.Dots}
                  color="#D8D5CD"
                  gap={22}
                  size={1.2}
                />
                <Controls
                  showInteractive={false}
                  style={{
                    backgroundColor: "#FFFFFF",
                    border: "1px solid #E4E2DC",
                    borderRadius: 8,
                    boxShadow: "0 2px 8px rgba(19,24,32,0.06)",
                  }}
                />
                {showMiniMap && (
                  <MiniMap
                    pannable
                    zoomable
                    maskColor="rgba(250,249,247,0.72)"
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
                )}
              </ReactFlow>
            )}
          </Card>

          {(!isFullscreen || showInspector) && (
            <Card
              className={
                isFullscreen
                  ? "fixed inset-y-0 right-0 z-20 flex h-full w-[356px] max-w-[92vw] shrink-0 flex-col overflow-hidden rounded-none border-0 border-l border-line bg-surface p-4 shadow-xl lg:static lg:z-auto"
                  : "flex max-h-[480px] flex-col overflow-hidden p-4 lg:col-span-4 lg:max-h-[620px] xl:col-span-3"
              }
            >
              <div className="flex items-center justify-between border-b border-line pb-2.5">
                <h2 className="font-mono text-[10.5px] font-medium uppercase tracking-widest text-ink-subtle">
                  {inspectorMode === "create"
                    ? "New node"
                    : inspectorMode === "edit"
                      ? selectedEdge
                        ? "Edit connection"
                        : "Edit node"
                      : "Inspector"}
                </h2>
                <div className="flex items-center gap-2">
                  {inspectorMode !== "inspect" && (
                    <button
                      type="button"
                      onClick={() => setInspectorMode("inspect")}
                      className="text-[11px] font-medium text-ink-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                  )}
                  {inspectorMode === "inspect" && hasFilterOrFocus && (
                    <button
                      type="button"
                      onClick={handleShowAll}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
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
                    >
                      Hide
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 flex-1 overflow-y-auto pr-0.5">
                {inspectorMode === "create" ? (
                  <form
                    className="space-y-3 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (newLabel.trim()) createNodeMutation.mutate();
                    }}
                  >
                    <div>
                      <Label htmlFor="new-node-label">Label</Label>
                      <Input
                        id="new-node-label"
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="e.g., Methane photolysis, K2-18b…"
                        autoFocus
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="new-node-type">Type</Label>
                        <select
                          id="new-node-type"
                          value={newType}
                          onChange={(e) => setNewType(e.target.value)}
                          className="h-9 w-full rounded-md border border-line bg-surface px-2 text-xs text-ink"
                        >
                          {CUSTOM_NODE_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {NODE_TYPE_LABELS[t] || t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <Label htmlFor="new-node-year">Year (opt.)</Label>
                        <Input
                          id="new-node-year"
                          type="number"
                          min={1800}
                          max={2100}
                          value={newYear}
                          onChange={(e) => setNewYear(e.target.value)}
                          placeholder="2025"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="new-node-note">Research note</Label>
                      <Textarea
                        id="new-node-note"
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                        placeholder="Why this matters or where you saw it…"
                        className="min-h-[72px] text-xs"
                      />
                    </div>
                    {selectedNode && (
                      <div className="space-y-2 rounded-md border border-line bg-paper p-2.5">
                        <label className="flex items-center gap-2 text-xs text-ink">
                          <input
                            type="checkbox"
                            checked={newLinkToSelected}
                            onChange={(e) => setNewLinkToSelected(e.target.checked)}
                          />
                          <span>
                            Link to <strong className="line-clamp-1">{selectedNode.label}</strong>
                          </span>
                        </label>
                        {newLinkToSelected && (
                          <select
                            value={newLinkRelation}
                            onChange={(e) => setNewLinkRelation(e.target.value)}
                            className="h-8 w-full rounded border border-line bg-surface px-2 text-xs text-ink"
                          >
                            {RELATION_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                    <Button
                      type="submit"
                      size="sm"
                      className="w-full"
                      disabled={createNodeMutation.isPending || !newLabel.trim()}
                    >
                      {createNodeMutation.isPending ? "Creating…" : "Create node"}
                    </Button>
                  </form>
                ) : selectedNode && inspectorMode === "edit" ? (
                  <form
                    className="space-y-3 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editLabel.trim()) updateNodeMutation.mutate();
                    }}
                  >
                    <div>
                      <Label htmlFor="edit-node-label">Label</Label>
                      <Textarea
                        id="edit-node-label"
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="min-h-[64px] text-xs"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="edit-node-type">Type</Label>
                        <select
                          id="edit-node-type"
                          value={editType}
                          disabled={selectedNode.node_type === "Paper"}
                          onChange={(e) => setEditType(e.target.value)}
                          className="h-9 w-full rounded-md border border-line bg-surface px-2 text-xs text-ink disabled:bg-paper"
                        >
                          {(selectedNode.node_type === "Paper"
                            ? ["Paper"]
                            : CUSTOM_NODE_TYPES
                          ).map((t) => (
                            <option key={t} value={t}>
                              {NODE_TYPE_LABELS[t] || t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <Label htmlFor="edit-node-year">Year</Label>
                        <Input
                          id="edit-node-year"
                          type="number"
                          min={1800}
                          max={2100}
                          value={editYear}
                          onChange={(e) => setEditYear(e.target.value)}
                          placeholder="—"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="edit-node-note">Research note</Label>
                      <Textarea
                        id="edit-node-note"
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        placeholder="Add personal annotation, critique, or page reference…"
                        className="min-h-[84px] text-xs"
                      />
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      className="w-full"
                      disabled={updateNodeMutation.isPending || !editLabel.trim()}
                    >
                      {updateNodeMutation.isPending ? "Saving…" : "Save changes"}
                    </Button>
                  </form>
                ) : selectedNode ? (
                  <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">
                        {NODE_TYPE_LABELS[selectedNode.node_type] || selectedNode.node_type}
                      </Badge>
                      {selectedNode.year && (
                        <span className="font-mono text-[11px] text-ink-subtle">
                          {selectedNode.year}
                        </span>
                      )}
                      {Boolean(selectedNode.properties?.manual) && (
                        <Badge tone="teal">Custom</Badge>
                      )}
                    </div>
                    <p className="break-words font-serif text-[15px] font-semibold leading-snug text-ink">
                      {readFullText(selectedNode) || selectedNode.label}
                    </p>

                    {typeof selectedNode.properties?.note === "string" &&
                      selectedNode.properties.note.trim() && (
                        <div className="rounded-md border border-amber-200/80 bg-amber-soft/50 p-2.5 text-[11.5px] leading-relaxed text-ink">
                          {selectedNode.properties.note}
                        </div>
                      )}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setInspectorMode("edit")}
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => expandMutation.mutate(selectedNode.id)}
                        disabled={expandMutation.isPending}
                      >
                        Isolate
                      </Button>
                      {confirmDeleteId === selectedNode.id ? (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={deleteNodeMutation.isPending}
                          onClick={() => deleteNodeMutation.mutate(selectedNode.id)}
                        >
                          Confirm delete
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-ink-subtle hover:bg-red-50 hover:text-red-ink"
                          onClick={() => setConfirmDeleteId(selectedNode.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>

                    {selectedNode.paper_id && (
                      <Link to={`/papers/${selectedNode.paper_id}`} className="block">
                        <Button size="sm" className="w-full">
                          Open source paper
                        </Button>
                      </Link>
                    )}

                    {/* Quick connect from Inspector (great for trackpads!) */}
                    {linkableNodes.length > 0 && (
                      <form
                        className="space-y-1.5 border-t border-line pt-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (quickTargetId) {
                            createEdgeMutation.mutate({
                              sourceId: selectedNode.id,
                              targetId: quickTargetId,
                              relation: quickRelation,
                            });
                          }
                        }}
                      >
                        <p className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                          Add connection
                        </p>
                        <select
                          value={quickRelation}
                          onChange={(e) => setQuickRelation(e.target.value)}
                          aria-label="Connection relation"
                          className="h-8 w-full rounded border border-line bg-paper px-2 text-xs text-ink"
                        >
                          {RELATION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex gap-1.5">
                          <select
                            value={quickTargetId}
                            onChange={(e) => setQuickTargetId(e.target.value)}
                            aria-label="Target node"
                            className="h-8 min-w-0 flex-1 rounded border border-line bg-surface px-2 text-xs text-ink"
                          >
                            <option value="">Choose node…</option>
                            {linkableNodes.map((n) => (
                              <option key={n.id} value={n.id}>
                                [{n.node_type}] {n.label.slice(0, 40)}
                              </option>
                            ))}
                          </select>
                          <Button
                            type="submit"
                            size="sm"
                            variant="secondary"
                            disabled={!quickTargetId || createEdgeMutation.isPending}
                          >
                            Link
                          </Button>
                        </div>
                      </form>
                    )}

                    {selectedNodeConnections.length > 0 && (
                      <div className="space-y-1.5 border-t border-line pt-3">
                        <p className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                          Connected ({selectedNodeConnections.length})
                        </p>
                        {selectedNodeConnections.map(({ node, relation, edge }) => {
                          const palette = NODE_PALETTE[node.node_type] || NODE_PALETTE.Topic;
                          return (
                            <div
                              key={edge.id}
                              className="flex items-start justify-between gap-1 rounded-md border border-line bg-paper px-2.5 py-1.5 transition-colors hover:border-accent/40 hover:bg-surface"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedNodeId(node.id);
                                  setSelectedEdgeId(null);
                                  setHoveredEdgeId(null);
                                }}
                                className="flex min-w-0 flex-1 items-start gap-2 text-left"
                              >
                                <span
                                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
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
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedEdgeId(edge.id);
                                  setSelectedNodeId(null);
                                  setInspectorMode("edit");
                                }}
                                className="shrink-0 rounded p-1 text-ink-subtle hover:bg-paper hover:text-ink"
                                title="Edit connection"
                                aria-label="Edit connection"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : selectedEdge && inspectorMode === "edit" ? (
                  <form
                    className="space-y-3 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateEdgeMutation.mutate();
                    }}
                  >
                    <div>
                      <Label htmlFor="edit-edge-rel">Relationship</Label>
                      <select
                        id="edit-edge-rel"
                        value={editEdgeRel}
                        onChange={(e) => setEditEdgeRel(e.target.value)}
                        className="h-9 w-full rounded-md border border-line bg-surface px-2 text-xs text-ink"
                      >
                        {RELATION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="edit-edge-page">Page ref</Label>
                        <Input
                          id="edit-edge-page"
                          type="number"
                          min={1}
                          value={editEdgePage}
                          onChange={(e) => setEditEdgePage(e.target.value)}
                          placeholder="p."
                        />
                      </div>
                      <div>
                        <Label htmlFor="edit-edge-conf">Confidence ({editEdgeConf}%)</Label>
                        <input
                          id="edit-edge-conf"
                          type="range"
                          min={10}
                          max={100}
                          step={5}
                          value={editEdgeConf}
                          onChange={(e) => setEditEdgeConf(Number(e.target.value))}
                          className="mt-2 w-full accent-accent"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="edit-edge-evidence">Evidence / note</Label>
                      <Textarea
                        id="edit-edge-evidence"
                        value={editEdgeEvidence}
                        onChange={(e) => setEditEdgeEvidence(e.target.value)}
                        placeholder="Supporting quote or rationale…"
                        className="min-h-[84px] text-xs"
                      />
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      className="w-full"
                      disabled={updateEdgeMutation.isPending}
                    >
                      {updateEdgeMutation.isPending ? "Saving…" : "Save connection"}
                    </Button>
                  </form>
                ) : selectedEdge ? (
                  <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={selectedEdge.relation_type === "CONTRADICTS" ? "red" : "teal"}>
                        {formatRelation(selectedEdge.relation_type)}
                      </Badge>
                      {selectedEdge.extraction_method === "manual" && (
                        <Badge tone="neutral">Manual</Badge>
                      )}
                    </div>

                    <div className="space-y-1 rounded-md border border-line bg-paper p-2.5 text-[11px]">
                      <p className="font-medium text-ink">
                        {nodeById.get(selectedEdge.source_node_id)?.label || "Source"}
                      </p>
                      <p className="font-mono text-[10px] text-teal">
                        → {formatRelation(selectedEdge.relation_type)} →
                      </p>
                      <p className="font-medium text-ink">
                        {nodeById.get(selectedEdge.target_node_id)?.label || "Target"}
                      </p>
                    </div>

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

                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => setInspectorMode("edit")}
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Button>
                      {confirmDeleteId === selectedEdge.id ? (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={deleteEdgeMutation.isPending}
                          onClick={() => deleteEdgeMutation.mutate(selectedEdge.id)}
                        >
                          Confirm
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-ink-subtle hover:bg-red-50 hover:text-red-ink"
                          onClick={() => setConfirmDeleteId(selectedEdge.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>

                    <Link to={`/papers/${selectedEdge.source_paper_id}`} className="block">
                      <Button size="sm" className="w-full">
                        Open source paper
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs leading-relaxed text-ink-subtle">
                    <div>
                      <p className="font-medium text-ink">Canvas controls</p>
                      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[11.5px] text-ink-muted">
                        <li>
                          <strong className="text-ink">Drag any card</strong> to arrange your
                          literature map — positions auto-save.
                        </li>
                        <li>
                          <strong className="text-ink">Hover a card</strong> to reveal edge dots and
                          drag to connect, or use <strong className="text-ink">Connect</strong>.
                        </li>
                        <li>
                          <strong className="text-ink">Click</strong> a node or line to inspect,
                          edit, annotate, or delete it.
                        </li>
                        <li>
                          <strong className="text-ink">Double-click</strong> a paper to open it, or
                          any concept to edit.
                        </li>
                        <li>
                          Press{" "}
                          <kbd className="rounded border border-line bg-paper px-1 font-mono text-[10px]">
                            Ctrl+Z
                          </kbd>{" "}
                          to undo moves,{" "}
                          <kbd className="rounded border border-line bg-paper px-1 font-mono text-[10px]">
                            Esc
                          </kbd>{" "}
                          to reset focus.
                        </li>
                      </ul>
                    </div>

                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      onClick={openCreateNode}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add custom node
                    </Button>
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
