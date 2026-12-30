import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  FileText,
  FlaskConical,
  GitFork,
  Lightbulb,
  MessageSquareText,
  Network,
  SearchCode,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface TourStep {
  id: string;
  route: string;
  targetSelector: string;
  fallbackSelector?: string;
  chip: string;
  title: string;
  body: string;
  demo?: ReactNode;
  accentClass: string;
}

/** Tiny inline live demos shown inside the tooltip for non-obvious workflows. */
function MiniGraphDemo() {
  return (
    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-[11px]">
      <div className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-accent" />
        <span className="font-mono text-[10px] text-ink-muted">Tree</span>
        <ArrowRight className="h-2.5 w-2.5 text-ink-subtle" />
        <span className="font-mono text-[10px] text-ink-muted">Flow</span>
        <ArrowRight className="h-2.5 w-2.5 text-ink-subtle" />
        <span className="font-mono text-[10px] font-semibold text-teal">Radial</span>
        <ArrowRight className="h-2.5 w-2.5 text-ink-subtle" />
        <span className="font-mono text-[10px] text-ink-muted">Network</span>
      </div>
      <span className="rounded bg-teal-soft px-1.5 py-0.5 font-mono text-[9px] font-semibold text-teal">
        Auto-layout
      </span>
    </div>
  );
}

function MiniGapsDemo() {
  return (
    <div className="mt-2.5 space-y-1.5 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px]">
      <div className="flex items-center justify-between text-[10px] font-semibold text-amber-900">
        <span>Sample scan result</span>
        <span className="rounded bg-amber-200/70 px-1.5 py-0.5 font-mono text-[9px]">GAP FOUND</span>
      </div>
      <p className="text-[11px] leading-snug text-amber-950/85">
        4 papers test short-term recall; <strong>0 test 2-night recovery.</strong>
      </p>
    </div>
  );
}

function MiniHypothesisDemo() {
  return (
    <div className="mt-2.5 rounded-lg border border-violet-200/80 bg-violet-50/70 px-3 py-2 text-[11px] leading-snug text-violet-950">
      <span className="rounded bg-violet-200/80 px-1 py-0.5 font-mono text-[9px] font-bold">IF</span>{" "}
      recovery lasts 48h,{" "}
      <span className="rounded bg-teal-soft px-1 py-0.5 font-mono text-[9px] font-bold text-teal">
        THEN
      </span>{" "}
      connectivity rebounds before recall scores do.
    </div>
  );
}

function MiniPlannerDemo() {
  return (
    <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
      {[
        { k: "Variables", v: "Sleep hrs" },
        { k: "Control", v: "Baseline" },
        { k: "Metrics", v: "Recall %" },
      ].map((x) => (
        <div
          key={x.k}
          className="rounded-md border border-emerald-200/80 bg-emerald-50/70 px-1.5 py-1.5"
        >
          <p className="font-mono text-[8.5px] uppercase text-emerald-700">{x.k}</p>
          <p className="text-[10.5px] font-semibold text-emerald-950">{x.v}</p>
        </div>
      ))}
    </div>
  );
}

function MiniAuditDemo() {
  return (
    <div className="mt-2.5 flex items-center justify-between gap-1 rounded-lg border border-teal/25 bg-teal-soft/50 px-2.5 py-2 font-mono text-[9.5px] font-semibold text-accent">
      <span>Search</span>
      <ArrowRight className="h-2.5 w-2.5 text-teal" />
      <span>Graph</span>
      <ArrowRight className="h-2.5 w-2.5 text-teal" />
      <span>Verify</span>
      <ArrowRight className="h-2.5 w-2.5 text-teal" />
      <span className="text-teal">Brief</span>
    </div>
  );
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "menu",
    route: "/dashboard",
    targetSelector: '[data-tour="menu-button"]',
    chip: "Navigation",
    title: "Workspace Menu",
    body: "Toggle the left rail from here whenever you want to jump between pages. Keep it closed for a full-width canvas.",
    accentClass: "bg-accent text-surface",
  },
  {
    id: "project",
    route: "/dashboard",
    targetSelector: '[data-tour="new-project"]',
    chip: "Workspace",
    title: "Start with a Project",
    body: "Group papers, notes, chat threads, and graph maps by topic so every search and citation stays neatly scoped.",
    accentClass: "bg-accent text-surface",
  },
  {
    id: "discover",
    route: "/discover",
    targetSelector: '[data-tour="discover-search"]',
    chip: "Research",
    title: "Search 5 Scholarly APIs",
    body: "Type any topic and click here to query OpenAlex, Crossref, Europe PMC, Semantic Scholar, and arXiv at once with duplicate DOIs merged automatically.",
    accentClass: "bg-sky-700 text-surface",
  },
  {
    id: "graph",
    route: "/graph",
    targetSelector: '[data-tour="graph-layout"]',
    fallbackSelector: '[data-tour="graph-actions"]',
    chip: "Knowledge Graph",
    title: "Interactive Literature Map",
    body: "Drag cards to organize your thinking, resize to read full text, connect ideas manually, and switch layouts to untangle large graphs.",
    demo: <MiniGraphDemo />,
    accentClass: "bg-teal text-surface",
  },
  {
    id: "chat",
    route: "/chat",
    targetSelector: '[data-tour="chat-ask"]',
    chip: "Research Chat",
    title: "Evidence-Grounded Q&A",
    body: "Ask a question across one paper or a whole project. Adaptive GraphRAG routes to keyword, hybrid, or multi-hop search and attaches clickable [S#] citations.",
    accentClass: "bg-teal text-surface",
  },
  {
    id: "gaps",
    route: "/gaps",
    targetSelector: '[data-tour="gaps-analyze"]',
    chip: "Discovery · 1/3",
    title: "Research Gaps",
    body: "Click here to scan your papers for unanswered questions, repeated caveats, and conflicting results across studies.",
    demo: <MiniGapsDemo />,
    accentClass: "bg-amber-600 text-surface",
  },
  {
    id: "hypotheses",
    route: "/hypotheses",
    targetSelector: '[data-tour="hypotheses-generate"]',
    chip: "Discovery · 2/3",
    title: "Hypotheses",
    body: "Turns your identified gaps into editable, testable predictions linked to supporting papers. Edit any statement or convert it straight into a study plan.",
    demo: <MiniHypothesisDemo />,
    accentClass: "bg-violet-700 text-surface",
  },
  {
    id: "planner",
    route: "/experiments",
    targetSelector: '[data-tour="planner-new"]',
    chip: "Discovery · 3/3",
    title: "Study Planner",
    body: "Build a structured protocol from any hypothesis — complete with independent variables, baselines, metrics, and expected pitfalls.",
    demo: <MiniPlannerDemo />,
    accentClass: "bg-emerald-700 text-surface",
  },
  {
    id: "audit",
    route: "/agents",
    targetSelector: '[data-tour="audit-run"]',
    chip: "Verification",
    title: "Deep Audit",
    body: "Runs a multi-step investigation across your library to hunt for contradictions and weak claims, returning a readable brief with optional raw trace logs.",
    demo: <MiniAuditDemo />,
    accentClass: "bg-teal text-surface",
  },
  {
    id: "reports",
    route: "/reports",
    targetSelector: '[data-tour="reports-generate"]',
    chip: "Export",
    title: "Reports & Exports",
    body: "Generate polished summaries of your literature reviews, comparisons, gaps, or study plans and download as PDF, Markdown, CSV, or JSON.",
    accentClass: "bg-rose-700 text-surface",
  },
];

const QUICK_JUMPS = [
  { id: "discover", label: "Discover" },
  { id: "graph", label: "Graph" },
  { id: "gaps", label: "Gaps" },
  { id: "hypotheses", label: "Hypotheses" },
  { id: "planner", label: "Planner" },
  { id: "audit", label: "Audit" },
  { id: "reports", label: "Reports" },
];

const CONTEXTUAL_TIPS: Record<string, { icon: typeof GitFork; text: string }> = {
  "/graph": {
    icon: GitFork,
    text: "Switch layouts in the toolbar to untangle big maps. Drag cards to save positions, resize selected cards wider for full text, or use Connect to draw new links.",
  },
  "/chat": {
    icon: MessageSquareText,
    text: "Scope to a project for sharper answers. Simple lookups run fast keyword/vector search; multi-paper comparisons switch to multi-hop graph reasoning.",
  },
  "/compare": {
    icon: Compass,
    text: "Pick 2 to 6 papers to compare side by side. Upload full PDFs to populate datasets, metrics, and page citations automatically.",
  },
  "/gaps": {
    icon: SearchCode,
    text: "Scans your library for blind spots, repeated limitations, and disagreements — then lets you turn any gap into a hypothesis.",
  },
  "/hypotheses": {
    icon: Lightbulb,
    text: "Turns gaps into editable IF / THEN predictions grounded in your papers. Convert any card straight into a Study Plan.",
  },
  "/experiments": {
    icon: FlaskConical,
    text: "Converts a hypothesis into a structured study protocol covering variables, baselines, evaluation metrics, and pitfalls.",
  },
  "/agents": {
    icon: Network,
    text: "Runs a multi-step checkup (Search → Graph → Fact-check → Ideas) and surfaces contradictions or weak evidence in plain English.",
  },
  "/reports": {
    icon: FileText,
    text: "Bundles your reviews, comparisons, gaps, or study plans into clean downloadable PDF, Markdown, CSV, or JSON files.",
  },
};

export function tourStorageKey(userId: string): string {
  return `gm_tour_done_${userId}`;
}

export function tipStorageKey(userId: string, path: string): string {
  return `gm_tip_done_${userId}_${path}`;
}

type Placement = "bottom" | "top" | "left" | "right" | "center";

interface PopoverPos {
  top: number;
  left: number;
  width: number;
  placement: Placement;
  arrowLeft?: number;
  arrowTop?: number;
}

function computePopoverPos(rect: DOMRect | null): PopoverPos {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardW = Math.min(370, vw - 24);
  const estH = 265;
  const gap = 16;

  if (!rect) {
    return {
      width: cardW,
      left: Math.max(12, (vw - cardW) / 2),
      top: Math.max(12, (vh - estH) / 2),
      placement: "center",
    };
  }

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  const spaceBelow = vh - rect.bottom;
  const spaceAbove = rect.top;
  const spaceRight = vw - rect.right;
  const spaceLeft = rect.left;

  let placement: Placement = "bottom";
  if (spaceBelow >= estH + gap) placement = "bottom";
  else if (spaceAbove >= estH + gap) placement = "top";
  else if (spaceRight >= cardW + gap + 12) placement = "right";
  else if (spaceLeft >= cardW + gap + 12) placement = "left";
  else placement = spaceBelow >= spaceAbove ? "bottom" : "top";

  if (placement === "bottom" || placement === "top") {
    const left = Math.max(12, Math.min(vw - cardW - 12, centerX - cardW / 2));
    const top =
      placement === "bottom"
        ? Math.min(vh - estH - 12, rect.bottom + gap)
        : Math.max(12, rect.top - estH - gap);
    const arrowLeft = Math.max(20, Math.min(cardW - 20, centerX - left));
    return { top, left, width: cardW, placement, arrowLeft };
  }

  const top = Math.max(12, Math.min(vh - estH - 12, centerY - estH / 2));
  const left = placement === "right" ? rect.right + gap : rect.left - cardW - gap;
  const arrowTop = Math.max(22, Math.min(estH - 22, centerY - top));
  return { top, left, width: cardW, placement, arrowTop };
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
  const location = useLocation();
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [cardHeight, setCardHeight] = useState(250);
  const cardRef = useRef<HTMLDivElement>(null);

  const step = TOUR_STEPS[stepIdx];
  const progressPct = ((stepIdx + 1) / TOUR_STEPS.length) * 100;

  const findTarget = useCallback((s: TourStep): Element | null => {
    const primary = document.querySelector(s.targetSelector);
    if (primary) {
      const r = primary.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return primary;
    }
    if (s.fallbackSelector) {
      const fb = document.querySelector(s.fallbackSelector);
      if (fb) {
        const r = fb.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return fb;
      }
    }
    return null;
  }, []);

  // Reset to step 0 when reopened
  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  // Navigate to the step's real page, scroll target into view, and track its rect live
  useEffect(() => {
    if (!open) {
      setRect(null);
      return;
    }

    if (location.pathname !== step.route) {
      navigate(step.route);
    }

    let cancelled = false;
    let attempts = 0;
    let pollTimer: number | undefined;
    let scrolledOnce = false;

    const measure = () => {
      if (cancelled) return;
      const el = findTarget(step);
      if (el) {
        if (!scrolledOnce) {
          scrolledOnce = true;
          try {
            el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
          } catch {
            // ignore in jsdom
          }
        }
        setRect(el.getBoundingClientRect());
      } else if (attempts < 25) {
        attempts += 1;
        setRect(null);
        pollTimer = window.setTimeout(measure, 80);
      } else {
        setRect(null);
      }
    };

    // Wait one tick so route transition paints before querying
    pollTimer = window.setTimeout(measure, 120);

    const onViewportChange = () => {
      const el = findTarget(step);
      if (el) setRect(el.getBoundingClientRect());
    };
    const settleTimer = window.setTimeout(onViewportChange, 450);

    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);

    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
      clearTimeout(settleTimer);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open, step, location.pathname, navigate, findTarget]);

  // Track actual card height so top-placed popovers never overlap their target
  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const h = cardRef.current.getBoundingClientRect().height;
    if (h > 0 && Math.abs(h - cardHeight) > 4) setCardHeight(h);
  }, [open, stepIdx, cardHeight]);

  const finish = useCallback(() => {
    if (userId) {
      try {
        localStorage.setItem(tourStorageKey(userId), "1");
      } catch {
        // ignore storage errors
      }
    }
    onClose();
  }, [userId, onClose]);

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
  }, [open, stepIdx, finish]);

  if (!open) return null;

  const pad = 7;
  const spotX = rect ? Math.max(2, rect.left - pad) : 0;
  const spotY = rect ? Math.max(2, rect.top - pad) : 0;
  const spotW = rect ? rect.width + pad * 2 : 0;
  const spotH = rect ? rect.height + pad * 2 : 0;

  const rawPos = computePopoverPos(rect);
  // Refine vertical position for "top" placement using measured cardHeight
  const top =
    rawPos.placement === "top" && rect
      ? Math.max(12, rect.top - cardHeight - 16)
      : Math.max(12, Math.min(window.innerHeight - cardHeight - 12, rawPos.top));

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-label={`Interactive walkthrough step ${stepIdx + 1} of ${TOUR_STEPS.length}`}
    >
      {/* Focused cutout backdrop leaving the live target button razor-sharp */}
      <svg className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <mask id="gm-walkthrough-mask">
            <rect width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={spotX}
                y={spotY}
                width={spotW}
                height={spotH}
                rx="10"
                fill="black"
                className="transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(13, 24, 38, 0.42)"
          mask="url(#gm-walkthrough-mask)"
        />
      </svg>

      {/* Clicking outside dismisses cleanly */}
      <div className="fixed inset-0" onClick={finish} aria-hidden="true" />

      {/* Animated spotlight ring + pulsing beacon pointing straight at the live control */}
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-[10px] border-2 border-teal-bright shadow-[0_0_0_5px_rgba(92,179,179,0.25),0_8px_28px_rgba(19,24,32,0.2)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ left: spotX, top: spotY, width: spotW, height: spotH }}
        >
          <span className="absolute -right-1.5 -top-1.5 flex h-3.5 w-3.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-bright opacity-75" />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-white bg-teal" />
          </span>
        </div>
      )}

      {/* Anchored Floating Popover Card with Directional Arrow */}
      <div
        ref={cardRef}
        key={step.id}
        className="gm-tour-pop fixed z-10 overflow-visible rounded-xl border border-line bg-surface shadow-elevated transition-[top,left] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ top, left: rawPos.left, width: rawPos.width }}
      >
        {/* Directional pointer arrow aimed at target */}
        {rect && rawPos.placement === "bottom" && (
          <div
            aria-hidden="true"
            className="absolute -top-[7px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-l border-t border-line bg-surface"
            style={{ left: rawPos.arrowLeft }}
          />
        )}
        {rect && rawPos.placement === "top" && (
          <div
            aria-hidden="true"
            className="absolute -bottom-[7px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-b border-r border-line bg-surface"
            style={{ left: rawPos.arrowLeft }}
          />
        )}
        {rect && rawPos.placement === "right" && (
          <div
            aria-hidden="true"
            className="absolute -left-[7px] h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-b border-l border-line bg-surface"
            style={{ top: rawPos.arrowTop }}
          />
        )}
        {rect && rawPos.placement === "left" && (
          <div
            aria-hidden="true"
            className="absolute -right-[7px] h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-r border-t border-line bg-surface"
            style={{ top: rawPos.arrowTop }}
          />
        )}

        {/* Slim top progress line */}
        <div className="h-[3px] w-full overflow-hidden rounded-t-xl bg-paper">
          <div
            className="h-full bg-gradient-to-r from-teal-bright via-teal to-accent transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider ${step.accentClass}`}
              >
                <Sparkles className="h-2.5 w-2.5" />
                {step.chip}
              </span>
              <span className="font-mono text-[10px] font-medium text-ink-subtle">
                {stepIdx + 1} / {TOUR_STEPS.length}
              </span>
            </div>
            <button
              type="button"
              onClick={finish}
              className="rounded-md p-1 text-ink-subtle transition-colors hover:bg-paper hover:text-ink"
              aria-label="Skip walkthrough"
              title="Skip (Esc)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <h3 className="mt-2.5 font-serif text-[17px] font-semibold leading-snug text-ink">
            {step.title}
          </h3>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted">{step.body}</p>

          {step.demo}

          {/* Quick-jump route pills */}
          <div className="mt-3 flex flex-wrap gap-1 border-t border-line pt-2.5">
            {QUICK_JUMPS.map((q) => {
              const targetIdx = TOUR_STEPS.findIndex((s) => s.id === q.id);
              const active = targetIdx === stepIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setStepIdx(targetIdx)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                    active
                      ? "bg-accent text-surface"
                      : "bg-paper text-ink-muted hover:bg-accent-soft hover:text-accent"
                  }`}
                >
                  {q.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={finish}
              className="text-[11.5px] font-medium text-ink-subtle transition-colors hover:text-ink"
            >
              Skip
            </button>
            <div className="flex items-center gap-1.5">
              {stepIdx > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft className="h-3 w-3" />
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
                    <ArrowRight className="h-3 w-3" />
                  </>
                ) : (
                  "Done"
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
