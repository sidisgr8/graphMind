import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";

export type GraphEntityData = {
  label: string;
  nodeType: string;
  year?: number | null;
  degree: number;
  isSharedBridge?: boolean;
  selected?: boolean;
  dimmed?: boolean;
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
    bg: "#16324F",
    border: "#0F253B",
    accent: "#3B82A6",
    pillBg: "rgba(255,255,255,0.16)",
    pillText: "#E2ECF5",
    text: "#FFFFFF",
    edge: "#475569",
  },
  Model: {
    bg: "#FFFFFF",
    border: "#99CBCB",
    accent: "#0F766E",
    pillBg: "#E6F4F3",
    pillText: "#0F5A54",
    text: "#13202E",
    edge: "#0F766E",
  },
  Dataset: {
    bg: "#FFFFFF",
    border: "#E6C17A",
    accent: "#B45309",
    pillBg: "#FEF3D6",
    pillText: "#8A4306",
    text: "#13202E",
    edge: "#B45309",
  },
  Metric: {
    bg: "#FFFFFF",
    border: "#C9B4E6",
    accent: "#6D28D9",
    pillBg: "#F3ECFC",
    pillText: "#5B21B6",
    text: "#13202E",
    edge: "#7C3AED",
  },
  Topic: {
    bg: "#FFFFFF",
    border: "#CBD5E1",
    accent: "#475569",
    pillBg: "#F1F5F9",
    pillText: "#334155",
    text: "#1E293B",
    edge: "#64748B",
  },
  Finding: {
    bg: "#FFFFFF",
    border: "#86EFAC",
    accent: "#15803D",
    pillBg: "#DCFCE7",
    pillText: "#166534",
    text: "#13202E",
    edge: "#16A34A",
  },
  Limitation: {
    bg: "#FFFFFF",
    border: "#FCA5A5",
    accent: "#B91C1C",
    pillBg: "#FEE2E2",
    pillText: "#991B1B",
    text: "#13202E",
    edge: "#DC2626",
  },
  Author: {
    bg: "#FFFFFF",
    border: "#C7D2FE",
    accent: "#4338CA",
    pillBg: "#EEF2FF",
    pillText: "#3730A3",
    text: "#1E293B",
    edge: "#6366F1",
  },
};

export function GraphEntityNode({ data }: NodeProps<GraphEntityFlowNode>) {
  const palette = NODE_PALETTE[data.nodeType] || NODE_PALETTE.Topic;
  const isPaper = data.nodeType === "Paper";
  const isWide = isPaper || data.nodeType === "Finding" || data.nodeType === "Limitation";

  return (
    <div
      style={{
        backgroundColor: palette.bg,
        borderColor: data.selected ? palette.accent : palette.border,
        borderLeftColor: palette.accent,
        borderLeftWidth: isPaper ? 1.5 : 3.5,
        color: palette.text,
        width: isPaper ? 260 : isWide ? 240 : 196,
        opacity: data.dimmed ? 0.32 : 1,
        boxShadow: data.selected
          ? `0 0 0 2.5px ${palette.accent}55, 0 10px 24px rgba(15,23,42,0.14)`
          : isPaper
            ? "0 4px 12px rgba(22,50,79,0.22)"
            : "0 1px 4px rgba(15,23,42,0.06)",
      }}
      className="cursor-pointer rounded-lg border px-3 py-2.5 transition-[opacity,box-shadow,border-color] duration-150 hover:shadow-md"
    >
      <Handle
        type="target"
        position={Position.Top}
        style={{ background: palette.accent, border: "none", width: 6, height: 6 }}
      />

      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <span
          style={{ backgroundColor: palette.pillBg, color: palette.pillText }}
          className="rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider"
        >
          {data.nodeType}
        </span>
        <div className="flex items-center gap-1">
          {isPaper && data.year && (
            <span className="font-mono text-[10px] text-white/75">{data.year}</span>
          )}
          {!isPaper && data.isSharedBridge && (
            <span
              style={{ backgroundColor: palette.pillBg, color: palette.pillText }}
              className="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold"
              title={`Connects ${data.degree} papers`}
            >
              ×{data.degree} shared
            </span>
          )}
        </div>
      </div>

      <p
        className={`break-words leading-snug ${
          isPaper
            ? "line-clamp-3 text-[12px] font-semibold text-white"
            : data.nodeType === "Finding" || data.nodeType === "Limitation"
              ? "line-clamp-3 text-[10.5px] font-normal text-slate-700"
              : "line-clamp-2 text-[11.5px] font-medium"
        }`}
      >
        {data.label}
      </p>

      <Handle
        type="source"
        position={Position.Bottom}
        style={{ background: palette.accent, border: "none", width: 6, height: 6 }}
      />
    </div>
  );
}
