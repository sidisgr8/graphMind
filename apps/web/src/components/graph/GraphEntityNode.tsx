import { Handle, NodeResizer, Position, type Node, type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronUp, StickyNote } from "lucide-react";

export type GraphEntityData = {
  label: string;
  fullText?: string;
  nodeType: string;
  year?: number | null;
  degree: number;
  width?: number;
  expanded?: boolean;
  isSharedBridge?: boolean;
  isManual?: boolean;
  isEdited?: boolean;
  hasNote?: boolean;
  isConnectSource?: boolean;
  connectMode?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  onToggleExpand?: (id: string) => void;
  onResizePreview?: (id: string, width: number) => void;
  onResizeEnd?: (id: string, width: number) => void;
};

export type GraphEntityFlowNode = Node<GraphEntityData, "entity">;

export const NODE_PALETTE: Record<
  string,
  {
    bg: string;
    border: string;
    accent: string;
    pillBg: string;
    pillText: string;
    text: string;
    edge: string;
  }
> = {
  Paper: {
    bg: "#1C3D5A",
    border: "#153048",
    accent: "#5CB3B3",
    pillBg: "rgba(255,255,255,0.14)",
    pillText: "#E8F1F4",
    text: "#FFFFFF",
    edge: "#475569",
  },
  Model: {
    bg: "#FFFFFF",
    border: "#99CBCB",
    accent: "#1E6B6B",
    pillBg: "#EBF4F4",
    pillText: "#165050",
    text: "#131820",
    edge: "#1E6B6B",
  },
  Dataset: {
    bg: "#FFFFFF",
    border: "#E6C17A",
    accent: "#B45309",
    pillBg: "#FEF3C7",
    pillText: "#92400E",
    text: "#131820",
    edge: "#B45309",
  },
  Metric: {
    bg: "#FFFFFF",
    border: "#C9B4E6",
    accent: "#6D28D9",
    pillBg: "#F3ECFC",
    pillText: "#5B21B6",
    text: "#131820",
    edge: "#7C3AED",
  },
  Topic: {
    bg: "#FFFFFF",
    border: "#CBD5E1",
    accent: "#475569",
    pillBg: "#F1F5F9",
    pillText: "#334155",
    text: "#131820",
    edge: "#64748B",
  },
  Finding: {
    bg: "#FFFFFF",
    border: "#86EFAC",
    accent: "#15803D",
    pillBg: "#DCFCE7",
    pillText: "#166534",
    text: "#131820",
    edge: "#16A34A",
  },
  Limitation: {
    bg: "#FFFFFF",
    border: "#FCA5A5",
    accent: "#B91C1C",
    pillBg: "#FEE2E2",
    pillText: "#991B1B",
    text: "#131820",
    edge: "#DC2626",
  },
  Author: {
    bg: "#FFFFFF",
    border: "#C7D2FE",
    accent: "#4338CA",
    pillBg: "#EEF2FF",
    pillText: "#3730A3",
    text: "#131820",
    edge: "#6366F1",
  },
};

const HANDLE_CLASS =
  "!h-2.5 !w-2.5 !rounded-full !border-2 !border-white transition-all duration-150 opacity-0 group-hover:opacity-100 hover:!scale-125";

export function GraphEntityNode({ id, data }: NodeProps<GraphEntityFlowNode>) {
  const palette = NODE_PALETTE[data.nodeType] || NODE_PALETTE.Topic;
  const isPaper = data.nodeType === "Paper";
  const isStatement = data.nodeType === "Finding" || data.nodeType === "Limitation";
  const defaultWidth = isPaper ? 292 : isStatement ? 268 : 208;
  const nodeWidth = Math.max(180, Math.min(560, data.width ?? defaultWidth));

  // Detect whether there is richer/unclipped text available behind the compact label
  const fullText = (data.fullText || data.label).trim();
  const hasMoreText = fullText.length > data.label.replace(/…$/, "").trim().length + 4;
  const autoExpandedByWidth = nodeWidth >= 310;
  const showFull = !isStatement || Boolean(data.expanded) || autoExpandedByWidth || !hasMoreText;
  const displayText = showFull ? fullText : data.label;

  const ringStyle = data.isConnectSource
    ? "0 0 0 3px #1E6B6B, 0 12px 28px rgba(30,107,107,0.22)"
    : data.selected
      ? `0 0 0 2.5px ${palette.accent}66, 0 12px 26px rgba(19,24,32,0.14)`
      : isPaper
        ? "0 6px 16px rgba(28,61,90,0.22)"
        : "0 1px 3px rgba(19,24,32,0.06)";

  return (
    <div
      style={{
        backgroundColor: palette.bg,
        borderColor: data.isConnectSource
          ? "#1E6B6B"
          : data.selected
            ? palette.accent
            : palette.border,
        borderLeftColor: palette.accent,
        borderLeftWidth: isPaper ? 1.5 : 3.5,
        color: palette.text,
        width: nodeWidth,
        opacity: data.dimmed ? 0.28 : 1,
        boxShadow: ringStyle,
      }}
      className={`group relative rounded-lg border px-3.5 py-2.5 transition-[opacity,box-shadow,border-color] duration-150 hover:shadow-md ${
        data.connectMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
      }`}
    >
      {/* Subtle drag-to-resize handles appear when selected so cards can widen freely */}
      <NodeResizer
        isVisible={Boolean(data.selected) && !data.connectMode}
        minWidth={180}
        maxWidth={560}
        shouldResize={(_, params) => params.direction[0] !== 0}
        lineStyle={{ borderColor: `${palette.accent}66`, borderWidth: 1 }}
        handleStyle={{
          width: 8,
          height: 8,
          borderRadius: 2,
          backgroundColor: "#FFFFFF",
          border: `1.5px solid ${palette.accent}`,
        }}
        onResize={(_, params) => data.onResizePreview?.(id, params.width)}
        onResizeEnd={(_, params) => data.onResizeEnd?.(id, params.width)}
      />

      {/* DOM order matters: Top (target) and Bottom (source) are the defaults for vertical edges */}
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        style={{ background: palette.accent }}
        className={`${HANDLE_CLASS} ${data.selected || data.connectMode ? "!opacity-85" : ""}`}
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        style={{ background: palette.accent }}
        className={`${HANDLE_CLASS} ${data.selected || data.connectMode ? "!opacity-85" : ""}`}
      />
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        style={{ background: palette.accent }}
        className={`${HANDLE_CLASS} ${data.connectMode ? "!opacity-85" : ""}`}
      />
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        style={{ background: palette.accent }}
        className={`${HANDLE_CLASS} ${data.connectMode ? "!opacity-85" : ""}`}
      />

      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            style={{ backgroundColor: palette.pillBg, color: palette.pillText }}
            className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wider"
          >
            {data.nodeType}
          </span>
          {(data.isManual || data.isEdited) && (
            <span
              className={`rounded px-1 py-0.5 font-mono text-[8.5px] uppercase tracking-wider ${
                isPaper ? "bg-white/15 text-white/80" : "bg-paper text-ink-subtle"
              }`}
              title={data.isManual ? "Added manually" : "Edited by you"}
            >
              {data.isManual ? "Custom" : "Edited"}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {data.hasNote && (
            <span title="Has research note">
              <StickyNote
                className={`h-3 w-3 ${isPaper ? "text-teal-bright" : "text-ink-subtle"}`}
              />
            </span>
          )}
          {isPaper && data.year && (
            <span className="font-mono text-[10px] text-white/80">{data.year}</span>
          )}
          {!isPaper && data.isSharedBridge && (
            <span
              style={{ backgroundColor: palette.pillBg, color: palette.pillText }}
              className="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold"
              title={`Connects ${data.degree} papers`}
            >
              ×{data.degree}
            </span>
          )}
        </div>
      </div>

      {/* Full readable wrapping text — never silently truncated on Paper or entity chips */}
      <p
        className={`break-words whitespace-normal ${
          isPaper
            ? "font-serif text-[13px] font-semibold leading-snug text-white"
            : isStatement
              ? "text-[11.5px] font-normal leading-relaxed text-ink-muted"
              : "text-[12px] font-medium leading-snug text-ink"
        }`}
      >
        {displayText}
      </p>

      {/* One-click Read full / Collapse toggle for clipped Finding & Limitation statements */}
      {isStatement && hasMoreText && !autoExpandedByWidth && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            data.onToggleExpand?.(id);
          }}
          className="nodrag nopan mt-1.5 inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[10px] font-medium transition-colors hover:bg-paper"
          style={{ color: palette.pillText }}
        >
          {data.expanded ? (
            <>
              <ChevronUp className="h-3 w-3" />
              Show less
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" />
              Read full
            </>
          )}
        </button>
      )}
    </div>
  );
}
