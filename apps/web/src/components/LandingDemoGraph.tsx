import { useMemo, useState } from "react";
import { ArrowRight, CircleDot, GitFork, Rows3 } from "lucide-react";
import { NODE_PALETTE } from "@/components/graph/GraphEntityNode";

export type DemoNodeType = "Paper" | "Model" | "Dataset" | "Finding" | "Limitation";
export type DemoLayout = "tree" | "flow" | "radial";

export interface DemoGraphNode {
  id: string;
  type: DemoNodeType;
  title: string;
  sub: string;
  year?: number;
  citation?: "S1" | "S2";
  note: string;
  /** Center coordinates inside the shared 720×400 canvas for each layout mode. */
  pos: Record<DemoLayout, { cx: number; cy: number; w: number; h: number }>;
}

export interface DemoGraphEdge {
  from: string;
  to: string;
  label: string;
  color: string;
  dashed?: boolean;
}

const CANVAS_W = 720;
const CANVAS_H = 400;

const LAYOUT_BUTTONS: Array<{ id: DemoLayout; label: string; icon: typeof GitFork }> = [
  { id: "tree", label: "Tree", icon: GitFork },
  { id: "flow", label: "Flow", icon: Rows3 },
  { id: "radial", label: "Radial", icon: CircleDot },
];

/** Exact card center-to-edge anchor points so edges always touch card handles cleanly. */
function buildBezierEdge(
  src: { cx: number; cy: number; w: number; h: number },
  dst: { cx: number; cy: number; w: number; h: number },
  layout: DemoLayout
): { d: string; mx: number; my: number } {
  const dx = dst.cx - src.cx;
  const dy = dst.cy - src.cy;

  let sx: number;
  let sy: number;
  let tx: number;
  let ty: number;
  let c1x: number;
  let c1y: number;
  let c2x: number;
  let c2y: number;

  const horizontal = layout === "flow" || (layout === "radial" && Math.abs(dx) > Math.abs(dy) * 1.15);

  if (horizontal) {
    const right = dx >= 0;
    sx = right ? src.cx + src.w / 2 : src.cx - src.w / 2;
    sy = src.cy;
    tx = right ? dst.cx - dst.w / 2 : dst.cx + dst.w / 2;
    ty = dst.cy;
    const pull = Math.max(36, Math.abs(tx - sx) * 0.45);
    c1x = right ? sx + pull : sx - pull;
    c1y = sy;
    c2x = right ? tx - pull : tx + pull;
    c2y = ty;
  } else {
    const down = dy >= 0;
    sx = src.cx;
    sy = down ? src.cy + src.h / 2 : src.cy - src.h / 2;
    tx = dst.cx;
    ty = down ? dst.cy - dst.h / 2 : dst.cy + dst.h / 2;
    const pull = Math.max(28, Math.abs(ty - sy) * 0.46);
    c1x = sx;
    c1y = down ? sy + pull : sy - pull;
    c2x = tx;
    c2y = down ? ty - pull : ty + pull;
  }

  return {
    d: `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`,
    mx: (sx + tx) / 2,
    my: (sy + ty) / 2,
  };
}

export function LandingDemoGraph({
  demoId,
  nodes,
  edges,
  focusedNodeId,
  onSelectNode,
  onReset,
}: {
  demoId: string;
  nodes: DemoGraphNode[];
  edges: DemoGraphEdge[];
  focusedNodeId: string | null;
  onSelectNode: (node: DemoGraphNode) => void;
  onReset: () => void;
}) {
  const [layout, setLayout] = useState<DemoLayout>("tree");

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const connected = useMemo(() => {
    const set = new Set<string>();
    if (!focusedNodeId) return set;
    set.add(focusedNodeId);
    for (const e of edges) {
      if (e.from === focusedNodeId || e.to === focusedNodeId) {
        set.add(e.from);
        set.add(e.to);
      }
    }
    return set;
  }, [edges, focusedNodeId]);

  const computedEdges = useMemo(
    () =>
      edges
        .map((e) => {
          const s = nodeMap.get(e.from);
          const t = nodeMap.get(e.to);
          if (!s || !t) return null;
          const geo = buildBezierEdge(s.pos[layout], t.pos[layout], layout);
          return { ...e, ...geo };
        })
        .filter((x): x is DemoGraphEdge & { d: string; mx: number; my: number } => Boolean(x)),
    [edges, nodeMap, layout]
  );

  return (
    <div className="space-y-3">
      {/* Mini Graph Toolbar matching the real GraphPage */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="hidden items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5 sm:inline-flex"
          role="group"
          aria-label="Preview graph layout"
        >
          {LAYOUT_BUTTONS.map(({ id, label, icon: Icon }) => {
            const active = layout === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setLayout(id)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-all ${
                  active
                    ? "bg-accent text-surface shadow-sm"
                    : "text-ink-muted hover:bg-paper hover:text-ink"
                }`}
              >
                <Icon className="h-3 w-3" />
                {label}
              </button>
            );
          })}
        </div>

        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle sm:ml-auto">
          {focusedNodeId ? "Click canvas to reset" : "Tap any card to focus"}
        </span>
      </div>

      {/* Desktop / Tablet: True React-Flow-style Dotted Canvas with Exact Anchor Edges */}
      <div
        onClick={onReset}
        className="relative hidden aspect-[720/400] w-full cursor-pointer overflow-hidden rounded-lg border border-line bg-[#FAF9F7] md:block"
        style={{
          backgroundImage: "radial-gradient(#D8D5CC 1.1px, transparent 1.1px)",
          backgroundSize: "18px 18px",
        }}
        aria-label={`Interactive ${demoId} knowledge graph preview`}
      >
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {computedEdges.map((edge) => {
            const active =
              !focusedNodeId || edge.from === focusedNodeId || edge.to === focusedNodeId;
            const highlight =
              Boolean(focusedNodeId) &&
              (edge.from === focusedNodeId || edge.to === focusedNodeId);
            return (
              <path
                key={`${edge.from}-${edge.to}-${layout}`}
                d={edge.d}
                fill="none"
                stroke={edge.color}
                strokeWidth={highlight ? 2.4 : 1.65}
                strokeDasharray={edge.dashed ? "5 4" : undefined}
                opacity={active ? (highlight ? 1 : 0.72) : 0.14}
                className={highlight && edge.dashed ? "gm-dash-flow" : undefined}
                style={{ transition: "opacity 220ms ease, stroke-width 200ms ease" }}
              />
            );
          })}
        </svg>

        {/* Crisp HTML Edge Labels anchored to the exact midpoint */}
        {computedEdges.map((edge) => {
          const active =
            !focusedNodeId || edge.from === focusedNodeId || edge.to === focusedNodeId;
          const highlight =
            Boolean(focusedNodeId) &&
            (edge.from === focusedNodeId || edge.to === focusedNodeId);
          return (
            <span
              key={`lbl-${edge.from}-${edge.to}-${layout}`}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-surface/95 px-2 py-0.5 font-mono text-[8.5px] font-medium shadow-sm transition-all duration-300"
              style={{
                left: `${(edge.mx / CANVAS_W) * 100}%`,
                top: `${(edge.my / CANVAS_H) * 100}%`,
                borderColor: highlight ? edge.color : "#E4E2DC",
                color: edge.color,
                opacity: active ? 1 : 0.16,
              }}
            >
              {edge.label}
            </span>
          );
        })}

        {/* Real GraphEntityNode-styled Cards */}
        {nodes.map((node) => {
          const palette = NODE_PALETTE[node.type] || NODE_PALETTE.Topic;
          const isPaper = node.type === "Paper";
          const p = node.pos[layout];
          const isSelected = focusedNodeId === node.id;
          const dimmed = Boolean(focusedNodeId && !connected.has(node.id));
          return (
            <button
              key={node.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectNode(node);
              }}
              style={{
                left: `${(p.cx / CANVAS_W) * 100}%`,
                top: `${(p.cy / CANVAS_H) * 100}%`,
                width: `${(p.w / CANVAS_W) * 100}%`,
                backgroundColor: palette.bg,
                borderColor: isSelected ? "#1E6B6B" : palette.border,
                opacity: dimmed ? 0.28 : 1,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-lg border px-2.5 py-2 text-left transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:z-20 hover:shadow-md ${
                isSelected
                  ? "z-20 ring-2 ring-teal/35 shadow-lg"
                  : isPaper
                    ? "z-10 shadow-sm"
                    : "z-10 shadow-[0_2px_8px_rgba(19,24,32,0.05)]"
              }`}
            >
              {/* Decorative connection dots mimicking React Flow handles */}
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white"
                style={{ backgroundColor: palette.accent }}
              />
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-1/2 h-1.5 w-1.5 -translate-x-1/2 translate-y-1/2 rounded-full border border-white"
                style={{ backgroundColor: palette.accent }}
              />

              <div className="flex items-center justify-between gap-1">
                <span
                  className="rounded px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-wider"
                  style={{ backgroundColor: palette.pillBg, color: palette.pillText }}
                >
                  {node.type}
                  {node.citation ? ` · ${node.citation}` : ""}
                </span>
                {node.year && (
                  <span className="font-mono text-[8.5px] text-white/75">{node.year}</span>
                )}
              </div>
              <p
                className={`mt-1 line-clamp-2 text-[11px] font-semibold leading-snug ${
                  isPaper ? "font-serif text-white" : "text-ink"
                }`}
              >
                {node.title}
              </p>
              <p
                className={`mt-0.5 truncate text-[9.5px] ${
                  isPaper ? "text-white/75" : "text-ink-muted"
                }`}
              >
                {node.sub}
              </p>
            </button>
          );
        })}

        {/* Quiet MiniMap-style corner badge */}
        <div className="pointer-events-none absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-md border border-line bg-surface/90 px-2 py-1 font-mono text-[8.5px] text-ink-subtle backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-teal" />
          {nodes.length} nodes · {edges.length} links
        </div>
      </div>

      {/* Phone (< md): Clean vertical interactive card flow (no tiny cramped canvas!) */}
      <div className="space-y-2 md:hidden">
        {nodes.map((node, i) => {
          const palette = NODE_PALETTE[node.type] || NODE_PALETTE.Topic;
          const isPaper = node.type === "Paper";
          const isSelected = focusedNodeId === node.id;
          const edgeOut = edges.find((e) => e.from === node.id);
          return (
            <div key={node.id}>
              <button
                type="button"
                onClick={() => onSelectNode(node)}
                style={{
                  backgroundColor: palette.bg,
                  borderColor: isSelected ? "#1E6B6B" : palette.border,
                }}
                className={`w-full rounded-lg border p-3 text-left transition-all active:scale-[0.99] ${
                  isSelected ? "ring-2 ring-teal/35 shadow-md" : "shadow-sm"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider"
                    style={{ backgroundColor: palette.pillBg, color: palette.pillText }}
                  >
                    {node.type}
                    {node.citation ? ` · [${node.citation}]` : ""}
                  </span>
                  {node.year ? (
                    <span className="font-mono text-[10px] text-white/75">{node.year}</span>
                  ) : (
                    <ArrowRight
                      className={`h-3 w-3 ${isPaper ? "text-white/60" : "text-ink-subtle"}`}
                    />
                  )}
                </div>
                <p
                  className={`mt-1.5 text-sm font-semibold leading-snug ${
                    isPaper ? "font-serif text-white" : "text-ink"
                  }`}
                >
                  {node.title}
                </p>
                <p className={`mt-0.5 text-xs ${isPaper ? "text-white/80" : "text-ink-muted"}`}>
                  {isSelected ? node.note : node.sub}
                </p>
              </button>
              {edgeOut && i < nodes.length - 1 && (
                <div className="flex items-center gap-2 py-1 pl-4">
                  <span
                    className="h-3.5 w-0.5 rounded-full"
                    style={{ backgroundColor: edgeOut.color, opacity: 0.6 }}
                  />
                  <span
                    className="font-mono text-[9px] font-medium uppercase tracking-wider"
                    style={{ color: edgeOut.color }}
                  >
                    {edgeOut.label}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
