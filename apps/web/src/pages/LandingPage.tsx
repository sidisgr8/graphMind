import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  FileText,
  FlaskConical,
  GitFork,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import {
  LandingDemoGraph,
  type DemoGraphEdge,
  type DemoGraphNode,
  type DemoLayout,
} from "@/components/LandingDemoGraph";
import { Reveal, ScrollProgressBar, SpotlightCard } from "@/components/Motion";
import { Button } from "@/components/ui/Button";
import { useAuthStore } from "@/store/authStore";

const DISCIPLINES = [
  "Astrophysics",
  "Neuroscience",
  "Computer Science",
  "Genomics",
  "Climate Science",
  "Economics",
];

const MARQUEE_ITEMS = [
  "OpenAlex",
  "Crossref",
  "Europe PMC",
  "Semantic Scholar",
  "arXiv",
  "DOI Deduplication",
  "Quality-Weighted BM25F",
  "Adaptive GraphRAG",
  "Private PDF Isolation",
  "APA · IEEE · BibTeX",
];

const SHARED_POS: Record<
  "p1" | "p2" | "c0" | "c1" | "c2" | "l1",
  Record<DemoLayout, { cx: number; cy: number; w: number; h: number }>
> = {
  p1: {
    tree: { cx: 215, cy: 66, w: 196, h: 68 },
    flow: { cx: 112, cy: 120, w: 180, h: 68 },
    radial: { cx: 136, cy: 88, w: 182, h: 64 },
  },
  p2: {
    tree: { cx: 505, cy: 66, w: 196, h: 68 },
    flow: { cx: 112, cy: 278, w: 180, h: 68 },
    radial: { cx: 136, cy: 312, w: 182, h: 64 },
  },
  c0: {
    tree: { cx: 360, cy: 186, w: 200, h: 68 },
    flow: { cx: 360, cy: 199, w: 186, h: 70 },
    radial: { cx: 360, cy: 200, w: 184, h: 68 },
  },
  c1: {
    tree: { cx: 138, cy: 316, w: 176, h: 66 },
    flow: { cx: 606, cy: 82, w: 180, h: 64 },
    radial: { cx: 584, cy: 88, w: 176, h: 64 },
  },
  c2: {
    tree: { cx: 360, cy: 316, w: 176, h: 66 },
    flow: { cx: 606, cy: 199, w: 180, h: 64 },
    radial: { cx: 584, cy: 312, w: 176, h: 64 },
  },
  l1: {
    tree: { cx: 582, cy: 316, w: 176, h: 66 },
    flow: { cx: 606, cy: 316, w: 180, h: 64 },
    radial: { cx: 360, cy: 336, w: 176, h: 60 },
  },
};

interface DemoScenario {
  id: string;
  tab: string;
  projectTitle: string;
  question: string;
  strategy: string;
  nodes: DemoGraphNode[];
  edges: DemoGraphEdge[];
  paragraphs: Array<{ text: string; cite: "S1" | "S2"; page: string }>;
  sources: Record<"S1" | "S2", { title: string; meta: string }>;
}

const DEMOS: DemoScenario[] = [
  {
    id: "exoplanets",
    tab: "Astrophysics",
    projectTitle: "Atmospheric Biosignatures on Temperate Exoplanets",
    question:
      "How do abiotic false positives affect O₂/CH₄ biosignature interpretation in JWST spectra?",
    strategy: "Multi-hop search",
    nodes: [
      {
        id: "p1",
        type: "Paper",
        title: "Meadows et al. · M-dwarf O₂",
        sub: "Astrobiology journal",
        year: 2018,
        citation: "S1",
        note: "Catalogs photochemical pathways that accumulate abiotic O₂ without life.",
        pos: SHARED_POS.p1,
      },
      {
        id: "p2",
        type: "Paper",
        title: "Madhusudhan et al. · K2-18b",
        sub: "ApJL NIRSpec retrieval",
        year: 2023,
        citation: "S2",
        note: "Reports CH₄ and CO₂ detections in a temperate sub-Neptune atmosphere.",
        pos: SHARED_POS.p2,
      },
      {
        id: "c0",
        type: "Model",
        title: "O₂ / CH₄ Disequilibrium",
        sub: "Core biosignature pair",
        note: "Coexistence of oxidized and reduced gases signals sustained surface flux.",
        pos: SHARED_POS.c0,
      },
      {
        id: "c1",
        type: "Dataset",
        title: "JWST NIRSpec G395H",
        sub: "2.8–5.2 µm spectra",
        note: "Infrared transmission spectroscopy probes absorption bands across transits.",
        pos: SHARED_POS.c1,
      },
      {
        id: "c2",
        type: "Finding",
        title: "CH₄ + CO₂ detected",
        sub: "Stronger paired context",
        note: "Paired gases reduce ambiguity compared to single-molecule detections.",
        pos: SHARED_POS.c2,
      },
      {
        id: "l1",
        type: "Limitation",
        title: "Haze & starspot bias",
        sub: "Retrieval confounder",
        note: "Starspots and high-altitude hazes mute weak atmospheric features.",
        pos: SHARED_POS.l1,
      },
    ],
    edges: [
      { from: "p1", to: "c0", label: "evaluates", color: "#1E6B6B" },
      { from: "p2", to: "c0", label: "observes", color: "#1E6B6B" },
      { from: "c0", to: "c1", label: "measured on", color: "#B45309" },
      { from: "c0", to: "c2", label: "reports", color: "#16A34A", dashed: true },
      { from: "c0", to: "l1", label: "limited by", color: "#DC2626", dashed: true },
    ],
    paragraphs: [
      {
        text: "Abiotic O₂ accumulation via CO₂ photolysis on M-dwarf planets can mimic biogenic oxygen unless paired with CH₄ detection and CO/O₄ diagnostics",
        cite: "S1",
        page: "p. 4",
      },
      {
        text: "In temperate sub-Neptune targets such as K2-18b, JWST NIRSpec transmission spectra constrain CH₄ and CO₂ abundances while highlighting stellar spot contamination as a primary retrieval limitation",
        cite: "S2",
        page: "p. 11",
      },
    ],
    sources: {
      S1: {
        title: "Meadows et al. (2018) · Astrobiology",
        meta: 'Source excerpt · p. 4, Sec 3.2 "Photochemical O₂ False Positives"',
      },
      S2: {
        title: "Madhusudhan et al. (2023) · ApJL",
        meta: 'Source excerpt · p. 11, "NIRSpec G395H Retrieval"',
      },
    },
  },
  {
    id: "neuro",
    tab: "Neuroscience",
    projectTitle: "Sleep-Dependent Memory Consolidation",
    question:
      "How do slow oscillations and sleep spindles coordinate hippocampal-neocortical transfer?",
    strategy: "Hybrid + graph",
    nodes: [
      {
        id: "p1",
        type: "Paper",
        title: "Klinzing et al. · Systems",
        sub: "Nature Neuroscience",
        year: 2019,
        citation: "S1",
        note: "Synthesizes active systems consolidation across NREM sleep stages.",
        pos: SHARED_POS.p1,
      },
      {
        id: "p2",
        type: "Paper",
        title: "Hu et al. · TMR Review",
        sub: "Psychological Bulletin",
        year: 2020,
        citation: "S2",
        note: "Meta-analysis of targeted memory reactivation cues during slow-wave sleep.",
        pos: SHARED_POS.p2,
      },
      {
        id: "c0",
        type: "Model",
        title: "Spindle–Ripple Coupling",
        sub: "NREM phase-locking",
        note: "Precise phase alignment enables memory replay to reach neocortical circuits.",
        pos: SHARED_POS.c0,
      },
      {
        id: "c1",
        type: "Dataset",
        title: "Closed-loop EEG Cohorts",
        sub: "Auditory PTAS trials",
        note: "Phase-targeted tones amplify slow waves and evoke K-complexes.",
        pos: SHARED_POS.c1,
      },
      {
        id: "c2",
        type: "Finding",
        title: "Higher episodic recall",
        sub: "Up-state cueing gain",
        note: "Declarative accuracy rises most when stimulation matches up-states.",
        pos: SHARED_POS.c2,
      },
      {
        id: "l1",
        type: "Limitation",
        title: "Uneven sleep recovery",
        sub: "2-night gap remains",
        note: "Connectivity can recover faster than episodic recall after deprivation.",
        pos: SHARED_POS.l1,
      },
    ],
    edges: [
      { from: "p1", to: "c0", label: "models", color: "#1E6B6B" },
      { from: "p2", to: "c0", label: "evaluates", color: "#1E6B6B" },
      { from: "c0", to: "c1", label: "tested on", color: "#B45309" },
      { from: "c0", to: "c2", label: "boosts", color: "#16A34A", dashed: true },
      { from: "c0", to: "l1", label: "caveat", color: "#DC2626", dashed: true },
    ],
    paragraphs: [
      {
        text: "During NREM slow-wave sleep, cortical up-states nest thalamic spindles with hippocampal sharp-wave ripples to drive long-term neocortical stabilization",
        cite: "S1",
        page: "p. 6",
      },
      {
        text: "Across targeted memory reactivation studies, cueing boosts declarative recall selectively when aligned to slow-oscillation phase, though deprivation recovery remains uneven",
        cite: "S2",
        page: "p. 14",
      },
    ],
    sources: {
      S1: {
        title: "Klinzing, Niethard & Born (2019) · Nat. Neurosci.",
        meta: 'Source excerpt · p. 6, "Triple Phase-Coupling Dynamics"',
      },
      S2: {
        title: "Hu et al. (2020) · Psychological Bulletin",
        meta: 'Source excerpt · p. 14, "TMR Meta-Analysis Moderators"',
      },
    },
  },
  {
    id: "graphrag",
    tab: "GraphRAG",
    projectTitle: "Adaptive GraphRAG & Multi-Hop Retrieval",
    question:
      "When should a retrieval router escalate from dense vector lookup to multi-hop graph traversal?",
    strategy: "Adaptive route",
    nodes: [
      {
        id: "p1",
        type: "Paper",
        title: "QA-GraphRAG · Adaptive",
        sub: "Plug-and-play routing",
        year: 2026,
        citation: "S1",
        note: "Scores query complexity before invoking expensive graph hops.",
        pos: SHARED_POS.p1,
      },
      {
        id: "p2",
        type: "Paper",
        title: "F-GraphRAG · Fine Facts",
        sub: "Attribute preservation",
        year: 2026,
        citation: "S2",
        note: "Preserves exact dates, quantities, and attribute triples during indexing.",
        pos: SHARED_POS.p2,
      },
      {
        id: "c0",
        type: "Model",
        title: "Complexity Router",
        sub: "Cost vs. recall gating",
        note: "Dispatches simple lookups to BM25/vector and relational chains to BFS.",
        pos: SHARED_POS.c0,
      },
      {
        id: "c1",
        type: "Dataset",
        title: "BM25F + Vector Index",
        sub: "Hybrid first pass",
        note: "Catches exact identifiers, DOIs, and semantic paraphrases together.",
        pos: SHARED_POS.c1,
      },
      {
        id: "c2",
        type: "Finding",
        title: "Fewer lost qualifiers",
        sub: "Verbatim chunk anchors",
        note: "Keeping raw source chunks alongside triples retains exact quantities.",
        pos: SHARED_POS.c2,
      },
      {
        id: "l1",
        type: "Limitation",
        title: "Multi-hop latency",
        sub: "Large graph hop budget",
        note: "Unbounded traversal hurts response speed without adaptive gating.",
        pos: SHARED_POS.l1,
      },
    ],
    edges: [
      { from: "p1", to: "c0", label: "routes", color: "#1E6B6B" },
      { from: "p2", to: "c0", label: "preserves", color: "#1E6B6B" },
      { from: "c0", to: "c1", label: "uses", color: "#B45309" },
      { from: "c0", to: "c2", label: "reports", color: "#16A34A", dashed: true },
      { from: "c0", to: "l1", label: "tradeoff", color: "#DC2626", dashed: true },
    ],
    paragraphs: [
      {
        text: "Routing single-fact questions to hybrid lexical-vector lookup avoids unnecessary multi-hop graph traversal while reserving BFS expansion for cross-paper synthesis",
        cite: "S1",
        page: "p. 3",
      },
      {
        text: "Keeping original verbatim source chunks alongside extracted triples mitigates semantic compression loss on numbers, thresholds, and temporal qualifiers",
        cite: "S2",
        page: "p. 8",
      },
    ],
    sources: {
      S1: {
        title: "QA-GraphRAG (2026) · Indexed Abstract",
        meta: 'Source excerpt · p. 3, "Query-Adaptive Retrieval Gating"',
      },
      S2: {
        title: "F-GraphRAG (2026) · Indexed Abstract",
        meta: 'Source excerpt · p. 8, "Preserving Fine-Grained Facts"',
      },
    },
  },
];

const WORKFLOW_STAGES = [
  {
    stage: "01",
    short: "Discover & Upload",
    title: "Discover & Upload PDFs",
    icon: Compass,
    body: "Query five open scholarly indexes in parallel with DOI deduplication, or drop private PDFs for PyMuPDF extraction and isolated indexing.",
    tools: ["OpenAlex", "Crossref", "Europe PMC", "Semantic Scholar", "arXiv", "PyMuPDF"],
    routes: "Discover Papers · Research Library",
    previewLabel:
      "Quality-weighted BM25F ranking filters out non-peer-reviewed blog posts and deduplicates DOIs automatically.",
  },
  {
    stage: "02",
    short: "Map the Graph",
    title: "Map the Knowledge Graph",
    icon: GitFork,
    body: "Drag cards to organize your thesis, switch between Tree, Flow, Radial, and Network layouts, resize findings, and keep edits across rebuilds.",
    tools: ["4 auto layouts", "Drag & resize", "Connect handles", "Undo (Ctrl+Z)", "Full-screen mode"],
    routes: "Knowledge Graph · Ego-Network Focus",
    previewLabel:
      "Paper titles render in full while Findings & Limitations expand cleanly in place or persist at your preferred width.",
  },
  {
    stage: "03",
    short: "Q&A & Synthesis",
    title: "Grounded Q&A & Synthesis",
    icon: MessageSquareText,
    body: "Interrogate selected papers or an entire project via Adaptive GraphRAG, draft literature reviews, and build side-by-side comparison matrices.",
    tools: ["Adaptive GraphRAG", "Clickable [S#] citations", "Draft reviews", "Comparison matrix"],
    routes: "Research Chat · Reviews · Compare",
    previewLabel:
      "Every [S#] citation links straight to the verified source paper and page excerpt, never fabricated references.",
  },
  {
    stage: "04",
    short: "Gaps to Reports",
    title: "Gaps, Hypotheses & Study Planner",
    icon: FlaskConical,
    body: "Move from under-explored intersections to editable hypotheses, structured study protocols, a readable Deep Audit brief, and clean exports.",
    tools: ["Research Gaps", "Hypotheses", "Study Planner", "Deep Audit", "PDF · MD · CSV · JSON"],
    routes: "Discovery Pipeline · Reports",
    previewLabel:
      "Publication-grade PDF exports use clean typography, section rules, callouts, and page numbers, ready to share.",
  },
];

const RIGOR_ITEMS = [
  {
    icon: ShieldCheck,
    title: "Strict User-Level Isolation",
    body: "Your uploaded PDFs, extracted chunks, and knowledge graphs are isolated per user across API boundaries, PostgreSQL, and Azure Blob Storage.",
  },
  {
    icon: Sparkles,
    title: "Untrusted-Document Handling",
    body: "Retrieved abstracts and PDF text are treated strictly as untrusted data, preventing prompt-injection instructions inside papers from altering synthesis behavior.",
  },
  {
    icon: BookOpen,
    title: "Verifiable [S#] Source Links",
    body: "Clickable citation keys link directly to the underlying paper, page number, and retrieved excerpt, alongside APA, IEEE, and BibTeX exports.",
  },
  {
    icon: FileText,
    title: "Honest Draft-Synthesis Labeling",
    body: "Automated literature reviews are explicitly marked as Draft synthesis and never misrepresented as a formal PRISMA systematic review.",
  },
];

export function LandingPage() {
  const user = useAuthStore((s) => s.user);
  const heroRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLElement>(null);

  const [mouse, setMouse] = useState({ x: 50, y: 38, dx: 0, dy: 0 });
  const [disciplineIdx, setDisciplineIdx] = useState(0);
  const [demoId, setDemoId] = useState<string>("exoplanets");
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [activeCite, setActiveCite] = useState<"S1" | "S2" | null>(null);
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [previewTilt, setPreviewTilt] = useState(0);

  const demo = DEMOS.find((d) => d.id === demoId) || DEMOS[0];
  const stage = WORKFLOW_STAGES[activeStageIdx];

  useEffect(() => {
    const id = setInterval(() => {
      setDisciplineIdx((i) => (i + 1) % DISCIPLINES.length);
    }, 2400);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = previewRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || 800;
        const ratio = Math.min(1, Math.max(0, (rect.top - vh * 0.12) / (vh * 0.7)));
        setPreviewTilt(ratio * 4.5);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = heroRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    setMouse({ x: px, y: py, dx: (px - 50) * 0.25, dy: (py - 50) * 0.25 });
  };

  const focusedNode = demo.nodes.find((n) => n.id === focusedNodeId) || null;

  const switchDemo = (nextId: string) => {
    setDemoId(nextId);
    setFocusedNodeId(null);
    setActiveCite(null);
  };

  const pulseCite = (cite: "S1" | "S2") => {
    setActiveCite(cite);
    setTimeout(() => setActiveCite((cur) => (cur === cite ? null : cur)), 2000);
  };

  return (
    <div className="min-h-screen bg-paper text-ink selection:bg-accent-soft selection:text-accent">
      <ScrollProgressBar />

      {/* Interactive Living Oxford Navy Monograph Hero */}
      <div
        ref={heroRef}
        onMouseMove={handleHeroMouseMove}
        className="relative overflow-hidden bg-accent text-surface"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(580px circle at ${mouse.x}% ${mouse.y}%, rgba(92, 179, 179, 0.22), rgba(28, 61, 90, 0) 68%)`,
          }}
        />
        <div aria-hidden="true" className="gm-hero-grid pointer-events-none absolute inset-0" />

        <svg
          className="pointer-events-none absolute inset-0 hidden h-full w-full opacity-40 transition-transform duration-300 ease-out sm:block"
          style={{ transform: `translate3d(${-mouse.dx}px, ${-mouse.dy}px, 0)` }}
          viewBox="0 0 1440 640"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <g className="gm-float-slow">
            <line x1="110" y1="100" x2="290" y2="175" stroke="#9AC0CE" strokeWidth="1" />
            <line
              x1="290"
              y1="175"
              x2="180"
              y2="320"
              stroke="#5CB3B3"
              strokeWidth="1.2"
              className="gm-dash-flow"
            />
            <line
              x1="110"
              y1="100"
              x2="180"
              y2="320"
              stroke="#9AC0CE"
              strokeWidth="0.75"
              strokeDasharray="4 4"
            />
            <circle cx="110" cy="100" r="3.5" fill="#E8F1F4" />
            <circle cx="290" cy="175" r="10" fill="#5CB3B3" opacity="0.25" className="gm-pulse-ring" />
            <circle cx="290" cy="175" r="4.2" fill="#5CB3B3" />
            <circle cx="180" cy="320" r="3" fill="#9AC0CE" />
          </g>

          <g className="gm-float-alt">
            <line x1="1140" y1="84" x2="1280" y2="155" stroke="#9AC0CE" strokeWidth="1" />
            <line
              x1="1280"
              y1="155"
              x2="1210"
              y2="295"
              stroke="#5CB3B3"
              strokeWidth="1.2"
              className="gm-dash-flow"
            />
            <line
              x1="1210"
              y1="295"
              x2="1360"
              y2="246"
              stroke="#9AC0CE"
              strokeWidth="0.75"
              strokeDasharray="4 4"
            />
            <circle cx="1140" cy="84" r="3.5" fill="#E8F1F4" />
            <circle cx="1280" cy="155" r="11" fill="#5CB3B3" opacity="0.25" className="gm-pulse-ring" />
            <circle cx="1280" cy="155" r="4.5" fill="#5CB3B3" />
            <circle cx="1210" cy="295" r="3" fill="#E8F1F4" />
            <circle cx="1360" cy="246" r="3" fill="#9AC0CE" />
          </g>
        </svg>

        <header className="relative z-10 border-b border-surface/15 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between px-4 sm:h-16 sm:px-6 lg:px-10">
            <Link to="/" className="transition-transform duration-150 hover:scale-[1.02]">
              <BrandMark inverted />
            </Link>

            <nav
              className="hidden items-center gap-1 rounded-full border border-surface/15 bg-surface/5 px-2 py-1 text-sm font-medium text-graph-node/90 md:flex"
              aria-label="Primary"
            >
              <a
                href="#preview"
                className="rounded-full px-3.5 py-1 transition-colors hover:bg-surface/10 hover:text-surface"
              >
                Product
              </a>
              <a
                href="#workflow"
                className="rounded-full px-3.5 py-1 transition-colors hover:bg-surface/10 hover:text-surface"
              >
                Workflow
              </a>
              <a
                href="#rigor"
                className="rounded-full px-3.5 py-1 transition-colors hover:bg-surface/10 hover:text-surface"
              >
                Rigor
              </a>
            </nav>

            <div className="flex items-center gap-2">
              {user ? (
                <Link
                  to="/dashboard"
                  className="gm-btn-shimmer group inline-flex h-8 items-center gap-1.5 rounded-md bg-paper px-3 text-xs font-medium text-accent transition-all hover:bg-surface sm:h-9 sm:gap-2 sm:px-4 sm:text-sm"
                >
                  Open workspace
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="inline-flex h-8 items-center justify-center rounded-md border border-surface/25 px-3 text-xs font-medium text-surface transition-colors hover:bg-surface/10 sm:h-9 sm:px-3.5 sm:text-sm"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className="gm-btn-shimmer hidden h-9 items-center justify-center rounded-md bg-paper px-4 text-sm font-medium text-accent transition-all hover:bg-surface sm:inline-flex"
                  >
                    Get started
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        <section className="relative z-10 mx-auto max-w-[1280px] px-4 pb-28 pt-10 sm:px-6 sm:pb-48 sm:pt-16 lg:px-10">
          <div className="mx-auto max-w-[840px] text-center">
            <Reveal delay={0} direction="down">
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-teal-bright/30 bg-surface/10 px-3 py-1 backdrop-blur-sm sm:px-3.5">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-bright" />
                <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-teal-bright sm:text-[10.5px]">
                  Research Intelligence
                </span>
                <span className="hidden text-surface/30 sm:inline">·</span>
                <span
                  key={disciplineIdx}
                  className="gm-page-enter hidden min-w-[108px] text-left font-mono text-[10.5px] font-medium text-graph-node sm:inline"
                >
                  {DISCIPLINES[disciplineIdx]}
                </span>
              </div>
            </Reveal>

            <Reveal delay={90} direction="up">
              <h1 className="mt-5 font-serif text-[30px] font-semibold leading-[1.15] tracking-tight text-surface sm:text-[46px] lg:text-[52px]">
                From a research topic to a connected understanding of existing literature.
              </h1>
            </Reveal>

            <Reveal delay={170} direction="up">
              <p className="mx-auto mt-4 max-w-[660px] text-[15px] leading-relaxed text-graph-node/90 sm:mt-5 sm:text-[17px]">
                GraphMind unifies parallel scholarly discovery and your private uploaded PDFs with an
                inspectable, editable knowledge graph and citation-grounded GraphRAG, built for
                students, PhD scholars, academics, and R&amp;D teams.
              </p>
            </Reveal>

            <Reveal delay={250} direction="up">
              <div className="mt-7 flex flex-col items-stretch justify-center gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Link to={user ? "/dashboard" : "/register"} className="sm:w-auto">
                  <Button
                    size="lg"
                    className="gm-btn-shimmer group w-full bg-paper text-accent shadow-lg hover:bg-surface sm:w-auto"
                  >
                    {user ? "Go to dashboard" : "Create research workspace"}
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </Button>
                </Link>
                {!user && (
                  <a
                    href="#preview"
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-surface/30 px-5 text-sm font-medium text-surface transition-all hover:border-surface/60 hover:bg-surface/10"
                  >
                    Try interactive preview
                  </a>
                )}
              </div>
            </Reveal>
          </div>
        </section>
      </div>

      <main>
        {/* Interactive Floating Workspace Playground Straddling Navy → Paper */}
        <section
          ref={previewRef}
          id="preview"
          className="relative z-20 mx-auto -mt-16 max-w-[1280px] px-4 pb-12 sm:-mt-32 sm:px-6 sm:pb-16 lg:-mt-36 lg:px-10"
          style={{ perspective: "1400px" }}
        >
          <div
            className="overflow-hidden rounded-xl border border-line bg-surface shadow-elevated transition-transform duration-200 ease-out"
            style={{
              transform: previewTilt > 0.1 ? `rotateX(${previewTilt}deg)` : "none",
              transformOrigin: "50% 0%",
            }}
          >
            {/* Preview Chrome */}
            <div className="flex flex-col gap-2.5 border-b border-line bg-paper px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                  Interactive Preview
                </span>
                <div className="inline-flex max-w-full overflow-x-auto rounded-md border border-line bg-surface p-0.5">
                  {DEMOS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => switchDemo(item.id)}
                      className={`shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-all duration-150 ${
                        demo.id === item.id
                          ? "bg-accent text-surface shadow-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {item.tab}
                    </button>
                  ))}
                </div>
              </div>
              <div className="hidden flex-wrap items-center gap-3 text-[11px] text-ink-muted sm:flex sm:gap-4 sm:text-xs">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#1C3D5A]" />
                  Paper
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#1E6B6B]" />
                  Model
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#B45309]" />
                  Dataset
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
                  Finding
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
                  Limitation
                </span>
              </div>
            </div>

            {/* Split Live View */}
            <div
              key={demo.id}
              className="gm-page-enter grid grid-cols-1 divide-y divide-line lg:grid-cols-12 lg:divide-x lg:divide-y-0"
            >
              {/* Left: Real GraphMind-styled Knowledge Graph Demo */}
              <div className="min-w-0 bg-paper p-4 sm:p-6 lg:col-span-7">
                <p className="mb-3 font-mono text-[10.5px] font-medium uppercase tracking-wider text-ink-subtle sm:text-[11px]">
                  {demo.projectTitle}
                </p>

                <LandingDemoGraph
                  demoId={demo.tab}
                  nodes={demo.nodes}
                  edges={demo.edges}
                  focusedNodeId={focusedNodeId}
                  onSelectNode={(node) => {
                    setFocusedNodeId((cur) => (cur === node.id ? null : node.id));
                    if (node.citation) pulseCite(node.citation);
                  }}
                  onReset={() => {
                    setFocusedNodeId(null);
                    setActiveCite(null);
                  }}
                />
              </div>

              {/* Right: Grounded Adaptive GraphRAG Answer Card */}
              <div className="flex min-w-0 flex-col justify-between bg-surface p-4 sm:p-6 lg:col-span-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                    <span className="font-mono text-[10.5px] font-medium uppercase tracking-wider text-ink-subtle sm:text-[11px]">
                      Adaptive GraphRAG
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded border border-accent/20 bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-medium text-accent sm:text-[11px]">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal" />
                      {demo.strategy}
                    </span>
                  </div>

                  {focusedNode ? (
                    <div className="gm-page-enter mt-4 rounded-md border border-teal/30 bg-teal-soft/50 px-3.5 py-2.5">
                      <p className="font-mono text-[10px] font-medium uppercase tracking-wider text-teal">
                        Focused node · {focusedNode.type}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-ink">{focusedNode.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                        {focusedNode.note}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-md border border-line bg-paper px-3.5 py-2.5">
                      <p className="text-[11px] font-medium text-ink-subtle">Example question</p>
                      <p className="mt-0.5 text-sm font-medium text-ink">{demo.question}</p>
                    </div>
                  )}

                  <div className="mt-4 space-y-3 text-[13px] leading-relaxed text-ink sm:text-[13.5px]">
                    {demo.paragraphs.map((p) => (
                      <p key={p.cite}>
                        {p.text}{" "}
                        <button
                          type="button"
                          onClick={() => pulseCite(p.cite)}
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-medium transition-all sm:text-[11px] ${
                            activeCite === p.cite
                              ? "scale-105 border-teal bg-teal text-white shadow-sm"
                              : "border-teal/30 bg-teal-soft text-teal hover:bg-teal hover:text-white"
                          }`}
                        >
                          [{p.cite} · {p.page}]
                        </button>
                        .
                      </p>
                    ))}
                  </div>
                </div>

                <div className="mt-5 space-y-2 border-t border-line pt-4">
                  <p className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                    Verified Source Provenance
                  </p>
                  {(["S1", "S2"] as const).map((key) => (
                    <div
                      key={key}
                      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs transition-all duration-200 ${
                        activeCite === key
                          ? "border-teal bg-teal-soft/70 ring-1 ring-teal/30"
                          : "border-line bg-paper"
                      }`}
                    >
                      <span className="shrink-0 font-mono font-medium text-teal">[{key}]</span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{demo.sources[key].title}</p>
                        <p className="truncate text-ink-muted">{demo.sources[key].meta}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Infinite Pause-on-Hover Scholarly Sources Marquee */}
        <section
          aria-label="Scholarly providers and retrieval engines"
          className="gm-marquee overflow-hidden border-y border-line bg-surface py-4 sm:py-5"
        >
          <div className="gm-marquee-track items-center gap-8 pr-8 sm:gap-10 sm:pr-10">
            {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((label, idx) => (
              <span
                key={`${label}-${idx}`}
                className="inline-flex items-center gap-8 whitespace-nowrap sm:gap-10"
              >
                <span className="font-serif text-[14px] font-medium tracking-tight text-ink sm:text-[16px]">
                  {label}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-teal/50" aria-hidden="true" />
              </span>
            ))}
          </div>
        </section>

        {/* Interactive 4-Stage Workflow Stepper */}
        <section id="workflow" className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-24">
          <Reveal>
            <div className="max-w-[660px]">
              <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal">
                End-to-End Workflow
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-[36px]">
                Structured from initial literature search to exportable research brief.
              </h2>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-3.5 sm:mt-10 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {WORKFLOW_STAGES.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeStageIdx;
              return (
                <Reveal key={item.stage} delay={idx * 70}>
                  <button
                    type="button"
                    onClick={() => setActiveStageIdx(idx)}
                    className={`group flex h-full w-full flex-col justify-between rounded-lg border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 sm:p-5 ${
                      active
                        ? "border-accent bg-accent text-surface shadow-md"
                        : "border-line bg-surface text-ink hover:border-accent/40 hover:shadow-sm"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono text-xs font-medium ${
                            active ? "text-teal-bright" : "text-accent"
                          }`}
                        >
                          STAGE {item.stage}
                        </span>
                        <Icon
                          className={`h-4 w-4 transition-transform duration-200 group-hover:scale-110 ${
                            active ? "text-teal-bright" : "text-ink-subtle"
                          }`}
                        />
                      </div>
                      <h3 className="mt-3 font-serif text-lg font-semibold leading-snug">
                        {item.title}
                      </h3>
                      <p
                        className={`mt-2 text-xs leading-relaxed ${
                          active ? "text-graph-node/90" : "text-ink-muted"
                        }`}
                      >
                        {item.body}
                      </p>
                    </div>
                    <div
                      className={`mt-4 border-t pt-3 font-mono text-[10.5px] sm:mt-5 ${
                        active
                          ? "border-surface/15 text-teal-bright"
                          : "border-line text-ink-subtle"
                      }`}
                    >
                      {item.routes}
                    </div>
                  </button>
                </Reveal>
              );
            })}
          </div>

          <Reveal delay={140}>
            <div
              key={stage.stage}
              className="gm-page-enter mt-5 flex flex-col justify-between gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:gap-5 sm:p-6"
            >
              <div className="max-w-2xl">
                <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-teal">
                  Active Stage · {stage.stage} / 04
                </p>
                <p className="mt-1.5 font-serif text-lg font-semibold text-ink sm:text-xl">
                  {stage.previewLabel}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 sm:max-w-sm sm:justify-end">
                {stage.tools.map((tool) => (
                  <span
                    key={tool}
                    className="inline-flex items-center gap-1 rounded-full border border-teal/20 bg-teal-soft px-2.5 py-1 font-mono text-[10.5px] font-medium text-teal sm:text-[11px]"
                  >
                    <Check className="h-3 w-3" />
                    {tool}
                  </span>
                ))}
              </div>
            </div>
          </Reveal>
        </section>

        {/* Cursor-Spotlight Academic Rigor & Privacy Section */}
        <section id="rigor" className="border-t border-line bg-surface">
          <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-16 lg:px-10 lg:py-24">
            <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
              <Reveal className="lg:col-span-5" direction="right">
                <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal">
                  Academic Rigor &amp; Privacy
                </p>
                <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-[34px]">
                  Built for verifiable scholarship, not unattributed summaries.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                  Every claim generated in GraphMind is anchored to retrieved source passages and
                  labeled honestly for what it is: an assistive draft synthesis rather than a
                  substitute for human peer review.
                </p>
              </Reveal>

              <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:col-span-7">
                {RIGOR_ITEMS.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <Reveal key={item.title} delay={idx * 70} direction="scale">
                      <SpotlightCard className="h-full p-5">
                        <Icon className="h-4 w-4 text-teal" />
                        <h3 className="mt-3 text-sm font-semibold text-ink">{item.title}</h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.body}</p>
                      </SpotlightCard>
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Final Oxford Navy Monograph Call-to-Action Band */}
        <section className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-16 lg:px-10 lg:py-20">
          <Reveal direction="scale">
            <div className="relative overflow-hidden rounded-2xl bg-accent px-6 py-11 text-center text-surface shadow-elevated sm:px-14 sm:py-14">
              <div aria-hidden="true" className="gm-hero-grid pointer-events-none absolute inset-0" />
              <div className="relative z-10 mx-auto max-w-2xl">
                <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal-bright">
                  Start your next literature map
                </p>
                <h2 className="mt-3 font-serif text-2xl font-semibold leading-tight sm:text-4xl">
                  Turn a stack of PDFs into a living map of ideas.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-graph-node/85 sm:text-base">
                  Free workspace with five open scholarly APIs, private PDF storage, editable
                  knowledge graphs, and verifiable citations.
                </p>
                <div className="mt-7 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <Link
                    to={user ? "/dashboard" : "/register"}
                    className="gm-btn-shimmer group inline-flex h-10 items-center justify-center gap-2 rounded-md bg-paper px-5 text-sm font-medium text-accent transition-all hover:bg-surface"
                  >
                    {user ? "Open workspace" : "Start exploring free"}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex h-10 items-center justify-center rounded-md border border-surface/30 px-5 text-sm font-medium text-surface transition-colors hover:bg-surface/10"
                  >
                    Sign in
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-10">
          <div className="flex flex-wrap items-center gap-2.5">
            <BrandMark />
            <span className="text-xs text-ink-subtle">·</span>
            <span className="text-xs text-ink-muted">
              Research Intelligence &amp; Adaptive GraphRAG
            </span>
          </div>

          <nav
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-ink-muted sm:gap-6"
            aria-label="Footer"
          >
            <a href="#preview" className="transition-colors hover:text-ink">
              Product
            </a>
            <a href="#workflow" className="transition-colors hover:text-ink">
              Workflow
            </a>
            <a href="#rigor" className="transition-colors hover:text-ink">
              Rigor
            </a>
            <Link to="/login" className="transition-colors hover:text-ink">
              Sign in
            </Link>
            <Link to="/register" className="text-accent transition-colors hover:text-accent-hover">
              Create workspace
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
