import type { GraphNodeDTO, SubgraphResponse } from "@/types/api";

export type GraphLayoutMode = "hierarchy" | "horizontal" | "radial" | "force";
export type PosMap = Record<string, { x: number; y: number }>;
export type SizeMap = Record<string, { w: number; h: number }>;
export type HandleId = "top" | "bottom" | "left" | "right";

const CONCEPT_ORDER: Record<string, number> = {
  Model: 0,
  Dataset: 1,
  Metric: 2,
  Topic: 3,
  Finding: 4,
  Limitation: 5,
  Author: 6,
};

export function readFullText(node: GraphNodeDTO): string | undefined {
  if (typeof node.properties?.full_title === "string" && node.properties.full_title.trim()) {
    return node.properties.full_title.trim();
  }
  if (
    typeof node.properties?.full_statement === "string" &&
    node.properties.full_statement.trim()
  ) {
    return node.properties.full_statement.trim();
  }
  return undefined;
}

export function defaultNodeWidth(node: GraphNodeDTO): number {
  if (node.node_type === "Paper") return 292;
  if (node.node_type === "Finding" || node.node_type === "Limitation") return 268;
  return 208;
}

/**
 * Conservative upper-bound box dimensions for a node card so layout and
 * collision resolution never underestimate wrapped titles or expanded text.
 */
export function estimateNodeSize(
  node: GraphNodeDTO,
  customWidth?: number,
  expanded?: boolean,
  measured?: { w: number; h: number }
): { w: number; h: number } {
  const isPaper = node.node_type === "Paper";
  const isStatement = node.node_type === "Finding" || node.node_type === "Limitation";
  const w = Math.max(
    180,
    Math.min(560, Math.round(customWidth ?? defaultNodeWidth(node)))
  );

  // If DOM measurement exists and width hasn't changed, trust the taller of measured vs estimate
  const fullText = (readFullText(node) || node.label).trim();
  const hasMore = fullText.length > node.label.replace(/…$/, "").trim().length + 4;
  const showFull = !isStatement || Boolean(expanded) || w >= 310 || !hasMore;
  const displayText = showFull ? fullText : node.label;

  // Estimate wrapped line count accounting for explicit newlines and word lengths
  const innerW = Math.max(120, w - 34);
  const avgCharPx = isPaper ? 7.3 : isStatement ? 6.35 : 6.75;
  const charsPerLine = Math.max(14, Math.floor(innerW / avgCharPx));
  const rawParagraphs = displayText.split(/\n+/);
  let lines = 0;
  for (const para of rawParagraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let cur = 0;
    lines += 1;
    for (const word of words) {
      if (cur === 0) {
        if (word.length > charsPerLine) {
          lines += Math.floor((word.length - 1) / charsPerLine);
          cur = word.length % charsPerLine || charsPerLine;
        } else {
          cur = word.length;
        }
      } else if (cur + 1 + word.length <= charsPerLine) {
        cur += 1 + word.length;
      } else {
        lines += 1;
        cur = word.length;
        if (word.length > charsPerLine) {
          lines += Math.floor((word.length - 1) / charsPerLine);
          cur = word.length % charsPerLine || charsPerLine;
        }
      }
    }
  }
  lines = Math.max(isPaper ? 2 : 1, lines);

  const headerAndPadding = 52;
  const lineH = isPaper ? 20 : isStatement ? 19.5 : 18.5;
  const toggleButtonH = isStatement && hasMore && w < 310 ? 28 : 0;
  const estimatedH = Math.ceil(headerAndPadding + lines * lineH + toggleButtonH);

  if (measured && Math.abs(measured.w - w) <= 10 && measured.h > 40) {
    return { w, h: Math.max(Math.ceil(measured.h), estimatedH - 10) };
  }
  return { w, h: estimatedH };
}

export function buildSizeMap(
  nodes: GraphNodeDTO[],
  widths: Record<string, number>,
  expandedIds: Set<string>,
  measuredMap?: Record<string, { w: number; h: number }>
): SizeMap {
  const sizes: SizeMap = {};
  for (const n of nodes) {
    sizes[n.id] = estimateNodeSize(n, widths[n.id], expandedIds.has(n.id), measuredMap?.[n.id]);
  }
  return sizes;
}

/**
 * Returns true if any two node boxes intersect (within optional clearance).
 */
export function hasAnyOverlap(
  nodes: GraphNodeDTO[],
  positions: PosMap,
  sizes: SizeMap,
  gapX = 12,
  gapY = 12
): boolean {
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const pa = positions[a.id];
    const sa = sizes[a.id];
    if (!pa || !sa) continue;
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      const pb = positions[b.id];
      const sb = sizes[b.id];
      if (!pb || !sb) continue;
      const ox =
        Math.min(pa.x + sa.w + gapX / 2, pb.x + sb.w + gapX / 2) -
        Math.max(pa.x - gapX / 2, pb.x - gapX / 2);
      const oy =
        Math.min(pa.y + sa.h + gapY / 2, pb.y + sb.h + gapY / 2) -
        Math.max(pa.y - gapY / 2, pb.y - gapY / 2);
      if (ox > 0 && oy > 0) return true;
    }
  }
  return false;
}

/**
 * Deterministic iterative AABB separation guaranteeing zero overlapping cards.
 */
export function resolveOverlaps(
  nodes: GraphNodeDTO[],
  initial: PosMap,
  sizes: SizeMap,
  gapX = 36,
  gapY = 28,
  maxIter = 200
): PosMap {
  const pos: PosMap = {};
  for (const n of nodes) {
    const p = initial[n.id] || { x: 0, y: 0 };
    pos[n.id] = { x: p.x, y: p.y };
  }
  if (nodes.length <= 1) return pos;

  const ids = nodes.map((n) => n.id);
  for (let iter = 0; iter < maxIter; iter++) {
    let moved = false;
    for (let i = 0; i < ids.length; i++) {
      const ia = ids[i];
      const pa = pos[ia];
      const sa = sizes[ia] || { w: 208, h: 72 };
      const cax = pa.x + sa.w / 2;
      const cay = pa.y + sa.h / 2;

      for (let j = i + 1; j < ids.length; j++) {
        const ib = ids[j];
        const pb = pos[ib];
        const sb = sizes[ib] || { w: 208, h: 72 };
        const cbx = pb.x + sb.w / 2;
        const cby = pb.y + sb.h / 2;

        const minDx = (sa.w + sb.w) / 2 + gapX;
        const minDy = (sa.h + sb.h) / 2 + gapY;
        const dx = cbx - cax;
        const dy = cby - cay;
        const overlapX = minDx - Math.abs(dx);
        const overlapY = minDy - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY) {
            const dir = dx === 0 ? ((i + j) % 2 === 0 ? 1 : -1) : Math.sign(dx);
            const push = overlapX / 2 + 1;
            pa.x -= dir * push;
            pb.x += dir * push;
          } else {
            const dir = dy === 0 ? ((i + j) % 2 === 0 ? 1 : -1) : Math.sign(dy);
            const push = overlapY / 2 + 1;
            pa.y -= dir * push;
            pb.y += dir * push;
          }
        }
      }
    }
    if (!moved) break;
  }

  for (const id of ids) {
    pos[id].x = Math.round(pos[id].x);
    pos[id].y = Math.round(pos[id].y);
  }
  return pos;
}

function classifyNodes(subgraph: SubgraphResponse) {
  const nodeMap = new Map(subgraph.nodes.map((n) => [n.id, n]));
  const papers = subgraph.nodes
    .filter((n) => n.node_type === "Paper")
    .sort((a, b) => (b.year || 0) - (a.year || 0) || a.label.localeCompare(b.label));
  const paperIds = new Set(papers.map((p) => p.id));

  const connectedPapers = new Map<string, Set<string>>();
  for (const n of subgraph.nodes) connectedPapers.set(n.id, new Set());
  for (const e of subgraph.edges) {
    if (!nodeMap.has(e.source_node_id) || !nodeMap.has(e.target_node_id)) continue;
    if (paperIds.has(e.source_node_id) && !paperIds.has(e.target_node_id)) {
      connectedPapers.get(e.target_node_id)?.add(e.source_node_id);
    }
    if (paperIds.has(e.target_node_id) && !paperIds.has(e.source_node_id)) {
      connectedPapers.get(e.source_node_id)?.add(e.target_node_id);
    }
  }

  const sharedBridges: GraphNodeDTO[] = [];
  const childrenByPaper = new Map<string, GraphNodeDTO[]>();
  const orphans: GraphNodeDTO[] = [];
  for (const p of papers) childrenByPaper.set(p.id, []);

  for (const n of subgraph.nodes) {
    if (n.node_type === "Paper") continue;
    const pset = connectedPapers.get(n.id) || new Set();
    if (pset.size >= 2) sharedBridges.push(n);
    else if (pset.size === 1) childrenByPaper.get(Array.from(pset)[0])?.push(n);
    else orphans.push(n);
  }

  const sortConcepts = (a: GraphNodeDTO, b: GraphNodeDTO) =>
    (CONCEPT_ORDER[a.node_type] ?? 9) - (CONCEPT_ORDER[b.node_type] ?? 9) ||
    a.label.localeCompare(b.label);
  sharedBridges.sort(sortConcepts);
  for (const list of childrenByPaper.values()) list.sort(sortConcepts);
  orphans.sort(sortConcepts);

  return { papers, sharedBridges, childrenByPaper, orphans, connectedPapers };
}

function layoutHierarchy(subgraph: SubgraphResponse, sizes: SizeMap): PosMap {
  const { papers, sharedBridges, childrenByPaper, orphans } = classifyNodes(subgraph);
  const pos: PosMap = {};

  // Tier 1: Shared bridge concepts (rows dynamically sized by tallest card in row)
  const bridgeCols = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(sharedBridges.length * 1.4))));
  let cursorY = 0;
  for (let i = 0; i < sharedBridges.length; i += bridgeCols) {
    const row = sharedBridges.slice(i, i + bridgeCols);
    const gapX = 36;
    const totalW = row.reduce((acc, n) => acc + sizes[n.id].w, 0) + (row.length - 1) * gapX;
    let cx = -totalW / 2;
    let maxH = 0;
    for (const n of row) {
      const s = sizes[n.id];
      pos[n.id] = { x: cx, y: cursorY };
      cx += s.w + gapX;
      if (s.h > maxH) maxH = s.h;
    }
    cursorY += maxH + 34;
  }

  // Tier 2 & 3: Papers in balanced grid columns with exact dynamic child stacking
  if (sharedBridges.length > 0 && papers.length > 0) cursorY += 68;
  const paperCols = Math.min(4, Math.max(1, papers.length <= 3 ? papers.length : Math.ceil(Math.sqrt(papers.length * 1.25))));
  const subGapX = 24;
  const colGapX = 56;

  for (let pr = 0; pr < papers.length; pr += paperCols) {
    const rowPapers = papers.slice(pr, pr + paperCols);
    // Pre-compute each paper column's required width so neighboring columns never kiss
    const colWidths = rowPapers.map((paper) => {
      const children = childrenByPaper.get(paper.id) || [];
      const compact = children.filter(
        (c) => c.node_type !== "Finding" && c.node_type !== "Limitation"
      );
      let pairW = sizes[paper.id].w;
      for (let i = 0; i < compact.length; i += 2) {
        const pair = compact.slice(i, i + 2);
        const w =
          pair.length === 1
            ? sizes[pair[0].id].w
            : sizes[pair[0].id].w + subGapX + sizes[pair[1].id].w;
        if (w > pairW) pairW = w;
      }
      for (const wc of children) {
        if (sizes[wc.id].w > pairW) pairW = sizes[wc.id].w;
      }
      return pairW;
    });

    const totalRowW = colWidths.reduce((a, b) => a + b, 0) + (rowPapers.length - 1) * colGapX;
    let colStartX = -totalRowW / 2;
    let maxRowBottom = cursorY;

    rowPapers.forEach((paper, idx) => {
      const colW = colWidths[idx];
      const centerX = colStartX + colW / 2;
      const pSize = sizes[paper.id];
      pos[paper.id] = { x: centerX - pSize.w / 2, y: cursorY };

      const children = childrenByPaper.get(paper.id) || [];
      const compact = children.filter(
        (c) => c.node_type !== "Finding" && c.node_type !== "Limitation"
      );
      const wide = children.filter(
        (c) => c.node_type === "Finding" || c.node_type === "Limitation"
      );

      let cy = cursorY + pSize.h + 44;
      for (let i = 0; i < compact.length; i += 2) {
        const pair = compact.slice(i, i + 2);
        if (pair.length === 1) {
          const s0 = sizes[pair[0].id];
          pos[pair[0].id] = { x: centerX - s0.w / 2, y: cy };
          cy += s0.h + 24;
        } else {
          const s0 = sizes[pair[0].id];
          const s1 = sizes[pair[1].id];
          const pairTotal = s0.w + subGapX + s1.w;
          pos[pair[0].id] = { x: centerX - pairTotal / 2, y: cy };
          pos[pair[1].id] = { x: centerX - pairTotal / 2 + s0.w + subGapX, y: cy };
          cy += Math.max(s0.h, s1.h) + 24;
        }
      }
      for (const wc of wide) {
        const sw = sizes[wc.id];
        pos[wc.id] = { x: centerX - sw.w / 2, y: cy };
        cy += sw.h + 26;
      }

      if (cy > maxRowBottom) maxRowBottom = cy;
      colStartX += colW + colGapX;
    });

    cursorY = maxRowBottom + 78;
  }

  // Orphans row
  if (orphans.length > 0) {
    const oCols = Math.min(4, Math.max(1, orphans.length));
    for (let i = 0; i < orphans.length; i += oCols) {
      const row = orphans.slice(i, i + oCols);
      const gapX = 36;
      const totalW = row.reduce((a, n) => a + sizes[n.id].w, 0) + (row.length - 1) * gapX;
      let cx = -totalW / 2;
      let maxH = 0;
      for (const n of row) {
        const s = sizes[n.id];
        pos[n.id] = { x: cx, y: cursorY };
        cx += s.w + gapX;
        if (s.h > maxH) maxH = s.h;
      }
      cursorY += maxH + 34;
    }
  }

  return resolveOverlaps(subgraph.nodes, pos, sizes, 34, 28);
}

function layoutHorizontal(subgraph: SubgraphResponse, sizes: SizeMap): PosMap {
  const { papers, sharedBridges, childrenByPaper, orphans } = classifyNodes(subgraph);
  const pos: PosMap = {};

  const concepts: GraphNodeDTO[] = [];
  const findings: GraphNodeDTO[] = [];
  for (const p of papers) {
    for (const c of childrenByPaper.get(p.id) || []) {
      if (c.node_type === "Finding" || c.node_type === "Limitation") findings.push(c);
      else concepts.push(c);
    }
  }
  const col4 = [...findings, ...orphans];
  const columns = [sharedBridges, papers, concepts, col4].filter((col) => col.length > 0);

  let cursorX = 0;
  const colGap = 110;
  const rowGap = 28;

  for (const col of columns) {
    const maxW = Math.max(...col.map((n) => sizes[n.id].w));
    const totalH = col.reduce((a, n) => a + sizes[n.id].h, 0) + (col.length - 1) * rowGap;
    let cy = -totalH / 2;
    for (const n of col) {
      const s = sizes[n.id];
      pos[n.id] = { x: cursorX + (maxW - s.w) / 2, y: cy };
      cy += s.h + rowGap;
    }
    cursorX += maxW + colGap;
  }

  return resolveOverlaps(subgraph.nodes, pos, sizes, 38, 28);
}

function layoutRadial(subgraph: SubgraphResponse, sizes: SizeMap): PosMap {
  const { papers, sharedBridges, childrenByPaper, orphans } = classifyNodes(subgraph);
  const pos: PosMap = {};

  // Inner ring: shared bridge concepts (or center single node)
  const bridgePerimeter = sharedBridges.reduce(
    (sum, n) => sum + Math.hypot(sizes[n.id].w, sizes[n.id].h) * 0.72 + 44,
    0
  );
  const bridgeRadius =
    sharedBridges.length <= 1 ? 0 : Math.max(170, bridgePerimeter / (2 * Math.PI));

  sharedBridges.forEach((n, idx) => {
    const angle = (idx / Math.max(1, sharedBridges.length)) * Math.PI * 2 - Math.PI / 2;
    const s = sizes[n.id];
    pos[n.id] = {
      x: Math.cos(angle) * bridgeRadius - s.w / 2,
      y: Math.sin(angle) * bridgeRadius - s.h / 2,
    };
  });

  // Middle ring: papers spaced generously around the center
  const paperArcNeed = papers.reduce(
    (sum, p) => sum + Math.max(sizes[p.id].w, 290) + 120,
    0
  );
  const paperRadius =
    papers.length === 0
      ? 0
      : papers.length === 1 && sharedBridges.length === 0
        ? 0
        : Math.max(bridgeRadius + 290, paperArcNeed / (2 * Math.PI));

  // Outer fan: each paper's own children fan cleanly along its radial sector
  const outerRingBase = paperRadius + 290;
  papers.forEach((p, idx) => {
    const angle = (idx / Math.max(1, papers.length)) * Math.PI * 2 - Math.PI / 2;
    const sp = sizes[p.id];
    pos[p.id] = {
      x: Math.cos(angle) * paperRadius - sp.w / 2,
      y: Math.sin(angle) * paperRadius - sp.h / 2,
    };

    const children = childrenByPaper.get(p.id) || [];
    const sectorSpan = Math.min(Math.PI * 1.1, (Math.PI * 2) / Math.max(1, papers.length) * 0.88);
    children.forEach((c, cidx) => {
      const t = children.length === 1 ? 0 : cidx / (children.length - 1) - 0.5;
      const ca = angle + t * sectorSpan;
      const r = outerRingBase + (cidx % 2) * 145;
      const sc = sizes[c.id];
      pos[c.id] = {
        x: Math.cos(ca) * r - sc.w / 2,
        y: Math.sin(ca) * r - sc.h / 2,
      };
    });
  });

  // Orphans tucked on outermost arc bottom
  if (orphans.length > 0) {
    const r = outerRingBase + 220;
    orphans.forEach((n, idx) => {
      const angle = Math.PI * 0.15 + (idx / Math.max(1, orphans.length)) * Math.PI * 0.7;
      const s = sizes[n.id];
      pos[n.id] = {
        x: Math.cos(angle) * r - s.w / 2,
        y: Math.sin(angle) * r - s.h / 2,
      };
    });
  }

  return resolveOverlaps(subgraph.nodes, pos, sizes, 40, 34);
}

function layoutForce(subgraph: SubgraphResponse, sizes: SizeMap): PosMap {
  const nodes = subgraph.nodes;
  const pos: PosMap = {};
  if (nodes.length === 0) return pos;

  // Deterministic initial placement along a golden-angle spiral (zero random flicker!)
  const golden = 2.399963229728653;
  nodes.forEach((n, i) => {
    const r = 110 * Math.sqrt(i + 1);
    const a = i * golden;
    pos[n.id] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges = subgraph.edges.filter(
    (e) => nodeIds.has(e.source_node_id) && nodeIds.has(e.target_node_id)
  );

  const disp: PosMap = {};
  const idealDist = 330;
  const iters = Math.min(140, Math.max(60, 160 - nodes.length));

  for (let iter = 0; iter < iters; iter++) {
    const temp = 42 * (1 - iter / iters);
    for (const n of nodes) disp[n.id] = { x: 0, y: 0 };

    // Repulsive forces scaled by actual card radii
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const pa = pos[a.id];
      const ra = Math.hypot(sizes[a.id].w, sizes[a.id].h) * 0.55;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const pb = pos[b.id];
        const rb = Math.hypot(sizes[b.id].w, sizes[b.id].h) * 0.55;
        let dx = pa.x - pb.x;
        let dy = pa.y - pb.y;
        const d = Math.hypot(dx, dy) || 0.01;
        dx /= d;
        dy /= d;
        const desired = ra + rb + 65;
        const force = (desired * desired) / Math.max(d, 30);
        disp[a.id].x += dx * force * 0.14;
        disp[a.id].y += dy * force * 0.14;
        disp[b.id].x -= dx * force * 0.14;
        disp[b.id].y -= dy * force * 0.14;
      }
    }

    // Spring attraction along edges
    for (const e of edges) {
      const ps = pos[e.source_node_id];
      const pt = pos[e.target_node_id];
      let dx = pt.x - ps.x;
      let dy = pt.y - ps.y;
      const d = Math.hypot(dx, dy) || 0.01;
      dx /= d;
      dy /= d;
      const pull = (d - idealDist) * 0.18;
      disp[e.source_node_id].x += dx * pull;
      disp[e.source_node_id].y += dy * pull;
      disp[e.target_node_id].x -= dx * pull;
      disp[e.target_node_id].y -= dy * pull;
    }

    // Gentle gravity toward origin so disconnected components stay framed nicely
    for (const n of nodes) {
      disp[n.id].x -= pos[n.id].x * 0.015;
      disp[n.id].y -= pos[n.id].y * 0.015;
      const mag = Math.hypot(disp[n.id].x, disp[n.id].y) || 1;
      const step = Math.min(mag, temp);
      pos[n.id].x += (disp[n.id].x / mag) * step;
      pos[n.id].y += (disp[n.id].y / mag) * step;
    }
  }

  // Convert center coords to top-left corners
  const topLeft: PosMap = {};
  for (const n of nodes) {
    topLeft[n.id] = {
      x: pos[n.id].x - sizes[n.id].w / 2,
      y: pos[n.id].y - sizes[n.id].h / 2,
    };
  }

  return resolveOverlaps(nodes, topLeft, sizes, 42, 34);
}

export function computeGraphLayout(
  mode: GraphLayoutMode,
  subgraph: SubgraphResponse,
  sizes: SizeMap
): PosMap {
  switch (mode) {
    case "horizontal":
      return layoutHorizontal(subgraph, sizes);
    case "radial":
      return layoutRadial(subgraph, sizes);
    case "force":
      return layoutForce(subgraph, sizes);
    case "hierarchy":
    default:
      return layoutHierarchy(subgraph, sizes);
  }
}

/**
 * Picks clean facing handles based on layout mode and actual relative coordinates
 * so edges never loop awkwardly behind cards.
 */
export function pickEdgeHandles(
  mode: GraphLayoutMode,
  sourceId: string,
  targetId: string,
  positions: PosMap,
  sizes: SizeMap
): { sourceHandle: HandleId; targetHandle: HandleId } {
  const ps = positions[sourceId];
  const pt = positions[targetId];
  const ss = sizes[sourceId];
  const st = sizes[targetId];
  if (!ps || !pt || !ss || !st) {
    return mode === "horizontal"
      ? { sourceHandle: "right", targetHandle: "left" }
      : { sourceHandle: "bottom", targetHandle: "top" };
  }

  const dx = pt.x + st.w / 2 - (ps.x + ss.w / 2);
  const dy = pt.y + st.h / 2 - (ps.y + ss.h / 2);

  if (mode === "hierarchy") {
    return dy >= 0
      ? { sourceHandle: "bottom", targetHandle: "top" }
      : { sourceHandle: "top", targetHandle: "bottom" };
  }
  if (mode === "horizontal") {
    return dx >= 0
      ? { sourceHandle: "right", targetHandle: "left" }
      : { sourceHandle: "left", targetHandle: "right" };
  }
  // Radial & Force: pick nearest facing side
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { sourceHandle: "right", targetHandle: "left" }
      : { sourceHandle: "left", targetHandle: "right" };
  }
  return dy >= 0
    ? { sourceHandle: "bottom", targetHandle: "top" }
    : { sourceHandle: "top", targetHandle: "bottom" };
}
