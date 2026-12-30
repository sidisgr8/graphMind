import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Download,
  FileText,
  FlaskConical,
  GitFork,
  Lightbulb,
  Menu,
  MessageSquareText,
  Network,
  SearchCode,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface TourStep {
  id: string;
  chip: string;
  title: string;
  tagline: string;
  analogy: string;
  route?: string;
  routeLabel?: string;
  targetSelector?: string;
  accentClass: string;
  bannerBg: string;
  visual: ReactNode;
}

function StepVisualWelcome() {
  const nodes = [
    { label: "Find papers", emoji: "1", cls: "bg-teal/20 border-teal/40 text-teal-bright" },
    { label: "Map ideas", emoji: "2", cls: "bg-sky-400/20 border-sky-300/40 text-sky-200" },
    { label: "Spot gaps", emoji: "3", cls: "bg-amber-400/20 border-amber-300/40 text-amber-200" },
  ];
  return (
    <div className="relative flex flex-col items-center justify-center gap-4 overflow-hidden px-6 py-7">
      <div className="gm-float-slow pointer-events-none absolute -left-6 -top-6 h-24 w-24 rounded-full bg-teal-bright/20 blur-2xl" />
      <div className="gm-float-alt pointer-events-none absolute -bottom-6 -right-4 h-24 w-24 rounded-full bg-amber-300/20 blur-2xl" />
      <div className="relative flex flex-wrap items-center justify-center gap-2">
        {nodes.map((n, i) => (
          <div key={n.label} className="flex items-center gap-2">
            <div
              className={`gm-wiggle-in flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold backdrop-blur-sm ${n.cls}`}
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/15 font-mono text-[10px]">
                {n.emoji}
              </span>
              {n.label}
            </div>
            {i < nodes.length - 1 && (
              <ArrowRight className="h-3.5 w-3.5 text-white/40" />
            )}
          </div>
        ))}
      </div>
      <p className="relative rounded-full border border-white/15 bg-white/10 px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-white/80">
        8 quick cards · zero jargon · skip anytime
      </p>
    </div>
  );
}

function StepVisualMenu() {
  return (
    <div className="flex items-center justify-center gap-3 px-6 py-6">
      <div className="gm-wiggle-in flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 shadow-sm">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-surface">
          <Menu className="h-4 w-4" />
        </span>
        <span className="text-xs font-semibold text-ink">Click menu</span>
      </div>
      <ArrowRight className="h-4 w-4 text-teal" />
      <div className="gm-wiggle-in flex items-stretch overflow-hidden rounded-lg border border-line bg-surface shadow-sm" style={{ animationDelay: "120ms" }}>
        <div className="flex w-16 flex-col gap-1 border-r border-line bg-accent-soft/70 p-2">
          <div className="h-1.5 w-10 rounded bg-accent/50" />
          <div className="h-1.5 w-12 rounded bg-teal/60" />
          <div className="h-1.5 w-9 rounded bg-accent/30" />
        </div>
        <div className="flex w-28 flex-col gap-1.5 p-2">
          <div className="h-2 w-16 rounded bg-line" />
          <div className="flex gap-1">
            <div className="h-5 flex-1 rounded bg-paper" />
            <div className="h-5 flex-1 rounded bg-paper" />
          </div>
          <span className="font-mono text-[9px] text-teal">Sharp &amp; clickable</span>
        </div>
      </div>
    </div>
  );
}

function StepVisualCoreLoop() {
  const tiles = [
    { icon: Compass, name: "Discover", desc: "Search 5 paper APIs", cls: "bg-sky-50 border-sky-200 text-sky-900", iconCls: "text-sky-600" },
    { icon: BookOpen, name: "Library", desc: "Save & upload PDFs", cls: "bg-emerald-50 border-emerald-200 text-emerald-900", iconCls: "text-emerald-600" },
    { icon: MessageSquareText, name: "Chat", desc: "Cited Q&A over papers", cls: "bg-teal-soft border-teal/25 text-ink", iconCls: "text-teal" },
    { icon: GitFork, name: "Graph", desc: "Drag, edit & link ideas", cls: "bg-violet-50 border-violet-200 text-violet-900", iconCls: "text-violet-600" },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 p-4">
      {tiles.map((t, i) => {
        const Icon = t.icon;
        return (
          <div
            key={t.name}
            className={`gm-wiggle-in flex items-center gap-2.5 rounded-lg border p-2.5 ${t.cls}`}
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <Icon className={`h-4 w-4 shrink-0 ${t.iconCls}`} />
            <div className="min-w-0 leading-tight">
              <p className="text-xs font-bold">{t.name}</p>
              <p className="truncate text-[10px] opacity-75">{t.desc}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StepVisualGaps() {
  return (
    <div className="space-y-2 p-4">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-surface p-2.5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <SearchCode className="h-3.5 w-3.5" />
          </span>
          <div className="text-[11px] leading-snug">
            <p className="font-bold text-ink">Example gap spotted</p>
            <p className="text-ink-muted">
              4 papers show sleep helps memory, <span className="font-semibold text-amber-700">0 test recovery after 2 nights.</span>
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 px-1">
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
          Supporting papers
        </span>
        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
          Disagreements
        </span>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          Missing angles
        </span>
      </div>
    </div>
  );
}

function StepVisualHypotheses() {
  return (
    <div className="flex flex-col gap-2 p-4">
      <div className="gm-wiggle-in flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-violet-700">
        <Lightbulb className="h-3.5 w-3.5" />
        Gap turns into a testable guess
      </div>
      <div className="rounded-lg border border-violet-200 bg-surface p-3 shadow-sm">
        <p className="text-[11px] leading-relaxed text-ink">
          <span className="rounded bg-violet-100 px-1 py-0.5 font-mono text-[10px] font-bold text-violet-800">IF</span>{" "}
          adults get 2 nights of recovery sleep,{" "}
          <span className="rounded bg-teal-soft px-1 py-0.5 font-mono text-[10px] font-bold text-teal">THEN</span>{" "}
          brain connectivity recovers faster than memory recall.
        </p>
      </div>
      <p className="px-1 text-[10px] font-medium text-violet-800/80">
        You can rewrite it, attach papers, or click one button to build a study plan.
      </p>
    </div>
  );
}

function StepVisualPlanner() {
  const parts = [
    { label: "What changes", value: "Sleep hours" },
    { label: "What you measure", value: "Memory score" },
    { label: "Control group", value: "Normal sleep" },
    { label: "Pitfalls flagged", value: "Small sample size" },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 p-4">
      {parts.map((p, i) => (
        <div
          key={p.label}
          className="gm-wiggle-in rounded-lg border border-emerald-200 bg-surface px-2.5 py-2 shadow-sm"
          style={{ animationDelay: `${i * 70}ms` }}
        >
          <p className="font-mono text-[9px] uppercase tracking-wider text-emerald-700">{p.label}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-ink">{p.value}</p>
        </div>
      ))}
    </div>
  );
}

function StepVisualAudit() {
  const stages = [
    { label: "Search", icon: Compass },
    { label: "Map graph", icon: GitFork },
    { label: "Fact-check", icon: ShieldCheck },
    { label: "Next ideas", icon: Lightbulb },
  ];
  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-1">
        {stages.map((s, i) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="flex flex-1 items-center gap-1">
              <div
                className="gm-wiggle-in flex flex-1 flex-col items-center gap-1 rounded-lg border border-cyan-200 bg-surface px-1.5 py-2 text-center shadow-sm"
                style={{ animationDelay: `${i * 85}ms` }}
              >
                <Icon className="h-3.5 w-3.5 text-teal" />
                <span className="text-[10px] font-semibold text-ink">{s.label}</span>
              </div>
              {i < stages.length - 1 && (
                <ArrowRight className="h-3 w-3 shrink-0 text-teal/60" />
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5 rounded-md border border-teal/25 bg-surface px-2.5 py-1.5 text-[10px] text-ink-muted">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        Plain-English brief first. Raw nerd JSON stays hidden unless you click it.
      </div>
    </div>
  );
}

function StepVisualReports() {
  const formats = [
    { ext: "PDF", sub: "Print / share", cls: "bg-rose-50 border-rose-200 text-rose-800" },
    { ext: "MD", sub: "Notion / Docs", cls: "bg-sky-50 border-sky-200 text-sky-800" },
    { ext: "CSV", sub: "Excel tables", cls: "bg-emerald-50 border-emerald-200 text-emerald-800" },
    { ext: "JSON", sub: "Code / data", cls: "bg-amber-50 border-amber-200 text-amber-800" },
  ];
  return (
    <div className="space-y-2.5 p-4">
      <div className="grid grid-cols-4 gap-2">
        {formats.map((f, i) => (
          <div
            key={f.ext}
            className={`gm-wiggle-in flex flex-col items-center rounded-lg border px-2 py-2.5 text-center shadow-sm ${f.cls}`}
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <FileText className="h-4 w-4 opacity-80" />
            <span className="mt-1 font-mono text-[11px] font-bold">{f.ext}</span>
            <span className="text-[9px] opacity-75">{f.sub}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-center gap-1.5 text-[10px] font-semibold text-ink-muted">
        <Download className="h-3 w-3 text-accent" />
        Ready for professors, teammates, slides, or your thesis folder.
      </div>
    </div>
  );
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    chip: "Start here",
    title: "Turn messy papers into clear discoveries",
    tagline: "GraphMind isn't just a PDF chat box.",
    analogy:
      "It collects real academic papers, links their ideas into a map, finds what researchers missed, and turns that into clean reports.",
    accentClass: "bg-accent text-surface",
    bannerBg: "bg-gradient-to-br from-[#0F2438] via-[#1C3D5A] to-[#1E6B6B]",
    visual: <StepVisualWelcome />,
  },
  {
    id: "menu",
    chip: "Navigation",
    title: "Your sidebar slides nicely now",
    tagline: "Click the three-bar menu to open or tuck it away.",
    analogy:
      "On desktop, the page shifts smoothly to the right with zero haze or blur — everything stays crisp and clickable while the menu is open.",
    targetSelector: '[data-tour="menu-button"]',
    accentClass: "bg-teal text-surface",
    bannerBg: "bg-gradient-to-br from-teal-soft via-paper to-accent-soft",
    visual: <StepVisualMenu />,
  },
  {
    id: "core",
    chip: "The basics",
    title: "Step 1: Collect, chat & map",
    tagline: "These 4 pages do the everyday heavy lifting.",
    analogy:
      "Start in Discover to pull real papers (or drop your own PDFs in Library), ask cited questions in Chat, and visually arrange concepts in Graph.",
    route: "/discover",
    routeLabel: "Go to Discover Papers",
    accentClass: "bg-sky-700 text-surface",
    bannerBg: "bg-gradient-to-br from-sky-50 via-paper to-teal-soft/70",
    visual: <StepVisualCoreLoop />,
  },
  {
    id: "gaps",
    chip: "Discovery · 1/3",
    title: "Research Gaps",
    tagline: "Simply put: \"What did everyone forget to test?\"",
    analogy:
      "It reads your saved papers and flags repeated complaints, blind spots, or places where two studies disagree — so you can pick a genuinely smart topic.",
    route: "/gaps",
    routeLabel: "Open Research Gaps",
    accentClass: "bg-amber-600 text-surface",
    bannerBg: "bg-gradient-to-br from-amber-50 via-paper to-orange-50",
    visual: <StepVisualGaps />,
  },
  {
    id: "hypotheses",
    chip: "Discovery · 2/3",
    title: "Hypotheses",
    tagline: "Simply put: \"Turn a gap into a testable guess.\"",
    analogy:
      "A hypothesis is just an educated prediction backed by evidence. GraphMind drafts them from your gaps, and you can edit, keep, or toss any of them.",
    route: "/hypotheses",
    routeLabel: "Open Hypotheses",
    accentClass: "bg-violet-700 text-surface",
    bannerBg: "bg-gradient-to-br from-violet-50 via-paper to-fuchsia-50",
    visual: <StepVisualHypotheses />,
  },
  {
    id: "planner",
    chip: "Discovery · 3/3",
    title: "Study Planner",
    tagline: "Simply put: \"Your experiment recipe card.\"",
    analogy:
      "Got a hypothesis you like? Click one button to get a structured plan: variables, control group, metrics, step-by-step checks, and common traps to avoid.",
    route: "/experiments",
    routeLabel: "Open Study Planner",
    accentClass: "bg-emerald-700 text-surface",
    bannerBg: "bg-gradient-to-br from-emerald-50 via-paper to-teal-soft/60",
    visual: <StepVisualPlanner />,
  },
  {
    id: "audit",
    chip: "Audit & Export · 1/2",
    title: "Deep Audit",
    tagline: "Simply put: \"Your skeptical fact-checker.\"",
    analogy:
      "Normal chat answers one question fast. Deep Audit runs a full checkup: searches your library, maps the graph, hunts for contradictions, and tells you how solid the evidence really is.",
    route: "/agents",
    routeLabel: "Open Deep Audit",
    accentClass: "bg-teal text-surface",
    bannerBg: "bg-gradient-to-br from-cyan-50 via-paper to-teal-soft",
    visual: <StepVisualAudit />,
  },
  {
    id: "reports",
    chip: "Audit & Export · 2/2",
    title: "Reports",
    tagline: "Simply put: \"Pack it up & take it with you.\"",
    analogy:
      "One click bundles your literature review, comparison table, gaps, or study plan into clean downloadable files (PDF, Markdown, CSV, or JSON).",
    route: "/reports",
    routeLabel: "Open Reports",
    accentClass: "bg-rose-700 text-surface",
    bannerBg: "bg-gradient-to-br from-rose-50 via-paper to-amber-50/70",
    visual: <StepVisualReports />,
  },
];

const QUICK_JUMP_IDS = [
  { id: "gaps", label: "Gaps" },
  { id: "hypotheses", label: "Hypotheses" },
  { id: "planner", label: "Planner" },
  { id: "audit", label: "Audit" },
  { id: "reports", label: "Reports" },
];

const CONTEXTUAL_TIPS: Record<string, { icon: typeof GitFork; text: string }> = {
  "/graph": {
    icon: GitFork,
    text: "Switch between Tree, Flow, Radial, and Network layouts in the toolbar. Drag cards to rearrange, resize wider to read full text, or click Connect to link ideas.",
  },
  "/chat": {
    icon: MessageSquareText,
    text: "Pick a project for sharper answers. Simple questions use fast lookup; comparisons automatically switch to multi-hop graph search.",
  },
  "/compare": {
    icon: Compass,
    text: "Select 2 to 6 papers to compare side by side. Upload full PDFs so datasets, metrics, and page citations fill in automatically.",
  },
  "/gaps": {
    icon: SearchCode,
    text: "What this page does: scans your papers to spot questions nobody answered yet, repeated complaints, or disagreements. Pick any gap to turn it into a hypothesis.",
  },
  "/hypotheses": {
    icon: Lightbulb,
    text: "What this page does: turns your research gaps into editable 'If we test X, expect Y' predictions. Click convert on any card to build a Study Plan.",
  },
  "/experiments": {
    icon: FlaskConical,
    text: "What this page does: builds a step-by-step recipe card for testing a hypothesis (variables, control group, metrics, and potential pitfalls).",
  },
  "/agents": {
    icon: Network,
    text: "What this page does: runs a full multi-step fact-check across your library to catch contradictions and weak claims. Expand raw logs only if you want technical JSON.",
  },
  "/reports": {
    icon: FileText,
    text: "What this page does: packages your reviews, comparisons, gaps, or study plans into downloadable PDF, Markdown, CSV, or JSON files.",
  },
};

export function tourStorageKey(userId: string): string {
  return `gm_tour_done_${userId}`;
}

export function tipStorageKey(userId: string, path: string): string {
  return `gm_tip_done_${userId}_${path}`;
}

export function ProductTour({
  open,
  onClose,
  userId,
}: {
  open: boolean;
  onClose: () => void;
  userId?: string;
}) {
  const navigate = useNavigate();
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const step = TOUR_STEPS[stepIdx];
  const progressPct = ((stepIdx + 1) / TOUR_STEPS.length) * 100;

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setRect(null);
      return;
    }
    const update = () => {
      if (!step.targetSelector) {
        setRect(null);
        return;
      }
      const el = document.querySelector(step.targetSelector);
      setRect(el ? el.getBoundingClientRect() : null);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, step.targetSelector]);

  const finish = () => {
    if (userId) {
      try {
        localStorage.setItem(tourStorageKey(userId), "1");
      } catch {
        // ignore storage errors
      }
    }
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight") {
        if (stepIdx < TOUR_STEPS.length - 1) setStepIdx((i) => i + 1);
        else finish();
      } else if (e.key === "ArrowLeft" && stepIdx > 0) {
        setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, stepIdx]);

  if (!open) return null;

  const pad = 6;
  const spotX = rect ? Math.max(0, rect.left - pad) : 0;
  const spotY = rect ? Math.max(0, rect.top - pad) : 0;
  const spotW = rect ? rect.width + pad * 2 : 0;
  const spotH = rect ? rect.height + pad * 2 : 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`GraphMind guide step ${stepIdx + 1} of ${TOUR_STEPS.length}`}
    >
      {/* Backdrop for modal focus (with crisp cutout when pointing at the menu button) */}
      <svg
        className="pointer-events-none fixed inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <mask id="gm-tour-mask">
            <rect width="100%" height="100%" fill="white" />
            {rect && (
              <rect x={spotX} y={spotY} width={spotW} height={spotH} rx="10" fill="black" />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(15, 23, 35, 0.52)"
          mask="url(#gm-tour-mask)"
        />
      </svg>

      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-[10px] border-2 border-teal-bright shadow-[0_0_0_5px_rgba(92,179,179,0.28)] transition-all duration-300"
          style={{ left: spotX, top: spotY, width: spotW, height: spotH }}
        />
      )}

      <div className="fixed inset-0" onClick={finish} aria-hidden="true" />

      {/* Funky Interactive Guide Card */}
      <div
        key={step.id}
        className="gm-tour-pop gm-thin-scroll relative z-10 max-h-[calc(100vh-2rem)] w-full max-w-[490px] overflow-y-auto overflow-x-hidden rounded-2xl border border-line bg-surface shadow-elevated"
        style={
          rect
            ? {
                position: "fixed",
                width: "min(30.6rem, calc(100vw - 2rem))",
                top: Math.max(16, Math.min(window.innerHeight - 440, rect.bottom + 18)),
                left: Math.max(
                  16,
                  Math.min(
                    rect.left,
                    window.innerWidth - Math.min(490, window.innerWidth - 32) - 16
                  )
                ),
              }
            : undefined
        }
      >
        {/* Animated Progress Strip */}
        <div className="h-1 w-full bg-paper">
          <div
            className="h-full bg-gradient-to-r from-teal-bright via-teal to-accent transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Visual Mini-Storyboard Banner */}
        <div className={`relative border-b border-line ${step.bannerBg}`}>
          <div className="flex items-center justify-between px-4 pt-3">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider shadow-sm ${step.accentClass}`}
            >
              <Sparkles className="h-2.5 w-2.5" />
              {step.chip}
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  step.id === "welcome"
                    ? "bg-white/15 text-white/90"
                    : "bg-surface/80 text-ink-subtle"
                }`}
              >
                {String(stepIdx + 1).padStart(2, "0")} / {String(TOUR_STEPS.length).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={finish}
                className={`rounded-full p-1 transition-colors ${
                  step.id === "welcome"
                    ? "text-white/70 hover:bg-white/15 hover:text-white"
                    : "text-ink-subtle hover:bg-surface hover:text-ink"
                }`}
                aria-label="Skip guide"
                title="Skip guide (Esc)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {step.visual}
        </div>

        {/* Plain-English Body */}
        <div className="p-5">
          <h2 className="font-serif text-xl font-semibold leading-snug text-ink">
            {step.title}
          </h2>
          <p className="mt-1 text-sm font-semibold text-teal">{step.tagline}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{step.analogy}</p>

          {step.route && (
            <button
              type="button"
              onClick={() => {
                navigate(step.route!);
                finish();
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent transition-all hover:border-accent/40 hover:bg-accent hover:text-surface"
            >
              {step.routeLabel || "Try this page"}
              <ArrowRight className="h-3 w-3" />
            </button>
          )}

          {/* Quick-Jump Pills for the 5 confusing features */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            <span className="mr-1 font-mono text-[9px] uppercase tracking-widest text-ink-subtle">
              Jump to:
            </span>
            {QUICK_JUMP_IDS.map((q) => {
              const targetIdx = TOUR_STEPS.findIndex((s) => s.id === q.id);
              const active = targetIdx === stepIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setStepIdx(targetIdx)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-all ${
                    active
                      ? "bg-accent text-surface shadow-sm"
                      : "bg-paper text-ink-muted hover:bg-accent-soft hover:text-accent"
                  }`}
                >
                  {q.label}
                </button>
              );
            })}
          </div>

          {/* Footer Controls */}
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  tabIndex={-1}
                  onClick={() => setStepIdx(idx)}
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    idx === stepIdx ? "w-5 bg-teal" : "w-1.5 bg-line hover:bg-ink-subtle"
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={finish}
                className="px-2 py-1 text-xs font-medium text-ink-subtle transition-colors hover:text-ink"
              >
                Skip
              </button>
              {stepIdx > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </Button>
              )}
              <Button
                size="sm"
                className="gm-btn-shimmer"
                onClick={() => {
                  if (stepIdx < TOUR_STEPS.length - 1) setStepIdx((i) => i + 1);
                  else finish();
                }}
              >
                {stepIdx < TOUR_STEPS.length - 1 ? (
                  <>
                    Next
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                ) : (
                  "Let's go!"
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Slim 1-line dismissible tip shown once per user on non-obvious pages.
 */
export function ContextualPageTip({ userId }: { userId?: string }) {
  const { pathname } = useLocation();
  const tip = CONTEXTUAL_TIPS[pathname];
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (!tip || !userId) {
      setDismissed(true);
      return;
    }
    try {
      setDismissed(localStorage.getItem(tipStorageKey(userId, pathname)) === "1");
    } catch {
      setDismissed(false);
    }
  }, [pathname, tip, userId]);

  if (!tip || dismissed) return null;
  const Icon = tip.icon;

  const dismiss = () => {
    setDismissed(true);
    if (userId) {
      try {
        localStorage.setItem(tipStorageKey(userId, pathname), "1");
      } catch {
        // ignore storage errors
      }
    }
  };

  return (
    <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-teal/25 bg-teal-soft/60 px-3.5 py-2.5 text-xs text-ink">
      <div className="flex items-start gap-2">
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
        <p className="leading-relaxed text-ink-muted">{tip.text}</p>
      </div>
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold text-teal transition-colors hover:bg-white/70"
      >
        Got it
      </button>
    </div>
  );
}
