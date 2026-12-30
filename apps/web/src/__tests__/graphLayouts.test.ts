import { describe, expect, it } from "vitest";
import {
  buildSizeMap,
  computeGraphLayout,
  hasAnyOverlap,
  pickEdgeHandles,
  resolveOverlaps,
  type GraphLayoutMode,
} from "@/components/graph/graphLayouts";
import type { GraphEdgeDTO, GraphNodeDTO, SubgraphResponse } from "@/types/api";

function makeBigSubgraph(): SubgraphResponse {
  const nodes: GraphNodeDTO[] = [];
  const edges: GraphEdgeDTO[] = [];

  // 6 papers with realistic long titles
  for (let i = 0; i < 6; i++) {
    nodes.push({
      id: `p${i}`,
      node_type: "Paper",
      canonical_key: `paper-${i}`,
      label: `Exoplanet Biosignatures and Retrieval Constraints on Temperate Terrestrial Worlds — Study ${i + 1}`,
      year: 2020 + i,
      paper_id: `paper-${i}`,
      properties: {},
    });
  }

  // 8 shared bridge concepts/topics with multi-word labels
  for (let b = 0; b < 8; b++) {
    const id = `b${b}`;
    nodes.push({
      id,
      node_type: b % 2 === 0 ? "Topic" : "Model",
      canonical_key: `bridge-${b}`,
      label: `Shared Cross-Paper Concept & Planetary Exploration Framework ${b + 1}`,
      properties: {},
    });
    // Connect each bridge to 2–3 papers
    edges.push({
      id: `eb-${b}-a`,
      source_node_id: `p${b % 6}`,
      target_node_id: id,
      relation_type: "INVESTIGATES",
      source_paper_id: `paper-${b % 6}`,
      confidence: 0.9,
      extraction_method: "metadata",
    });
    edges.push({
      id: `eb-${b}-b`,
      source_node_id: `p${(b + 1) % 6}`,
      target_node_id: id,
      relation_type: "USES_METHOD",
      source_paper_id: `paper-${(b + 1) % 6}`,
      confidence: 0.85,
      extraction_method: "metadata",
    });
  }

  // 18 single-paper Findings, Limitations & Models (many long wrapped sentences!)
  for (let c = 0; c < 18; c++) {
    const parent = `p${c % 6}`;
    const type = c % 3 === 0 ? "Finding" : c % 3 === 1 ? "Limitation" : "Model";
    const id = `c${c}`;
    nodes.push({
      id,
      node_type: type,
      canonical_key: `child-${c}`,
      label:
        type === "Model"
          ? `Model-${c}`
          : "Experimental observations across multiple wavelengths demonstrate significant retrieval sensitivity when haze layers and stellar spot contamination coexist.",
      properties: {
        full_statement:
          "Experimental observations across multiple wavelengths demonstrate significant retrieval sensitivity when haze layers and stellar spot contamination coexist in temperate M-dwarf exoplanet atmospheres.",
      },
    });
    edges.push({
      id: `ec-${c}`,
      source_node_id: parent,
      target_node_id: id,
      relation_type: type === "Limitation" ? "IDENTIFIES_LIMITATION" : "REPORTS_FINDING",
      source_paper_id: `paper-${c % 6}`,
      confidence: 0.8,
      extraction_method: "abstract_extractive",
    });
  }

  return { nodes, edges, truncated: false };
}

describe("graphLayouts collision-free layout engine", () => {
  const subgraph = makeBigSubgraph();
  const sizes = buildSizeMap(subgraph.nodes, {}, new Set(["c0", "c1", "c3"]));

  const modes: GraphLayoutMode[] = ["hierarchy", "horizontal", "radial", "force"];

  for (const mode of modes) {
    it(`produces zero overlapping bounding boxes in ${mode} layout (32 nodes)`, () => {
      const pos = computeGraphLayout(mode, subgraph, sizes);
      expect(Object.keys(pos).length).toBe(subgraph.nodes.length);
      expect(hasAnyOverlap(subgraph.nodes, pos, sizes, 8, 8)).toBe(false);
    });
  }

  it("automatically separates deliberately stacked stale coordinates", () => {
    const stacked: Record<string, { x: number; y: number }> = {};
    for (const n of subgraph.nodes) {
      stacked[n.id] = { x: 100, y: 100 };
    }
    expect(hasAnyOverlap(subgraph.nodes, stacked, sizes, 8, 8)).toBe(true);
    const separated = resolveOverlaps(subgraph.nodes, stacked, sizes, 34, 28);
    expect(hasAnyOverlap(subgraph.nodes, separated, sizes, 8, 8)).toBe(false);
  });

  it("routes edges from facing handles based on layout mode", () => {
    const pos = { a: { x: 0, y: 0 }, b: { x: 500, y: 10 } };
    const sz = { a: { w: 200, h: 80 }, b: { w: 200, h: 80 } };
    expect(pickEdgeHandles("horizontal", "a", "b", pos, sz)).toEqual({
      sourceHandle: "right",
      targetHandle: "left",
    });
    expect(pickEdgeHandles("radial", "a", "b", pos, sz)).toEqual({
      sourceHandle: "right",
      targetHandle: "left",
    });
    const vert = { a: { x: 0, y: 0 }, b: { x: 0, y: 400 } };
    expect(pickEdgeHandles("hierarchy", "a", "b", vert, sz)).toEqual({
      sourceHandle: "bottom",
      targetHandle: "top",
    });
  });
});
