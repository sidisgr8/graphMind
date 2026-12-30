import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  FlaskConical,
  GitFork,
  Lightbulb,
  Menu,
  MessageSquareText,
  Network,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface TourStep {
  id: string;
  title: string;
  description: string;
  route?: string;
  routeLabel?: string;
  targetSelector?: string;
  icon: typeof Compass;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to GraphMind",
    description:
      "A quick 30-second guide to the features that save the most time. You can skip anytime or reopen this from Guide in the top bar.",
    icon: Sparkles,
  },
  {
    id: "menu",
    title: "All tools live in the menu",
    description:
      "Click the three-bar menu to switch between Workspace, Research, Synthesis, Discovery, and Reports. It stays tucked away so your canvas has full width.",
    targetSelector: '[data-tour="menu-button"]',
    icon: Menu,
  },
  {
    id: "discover",
    title: "Discover papers & upload PDFs",
    description:
      "Search 5 free scholarly APIs at once (OpenAlex, Crossref, Europe PMC, Semantic Scholar, arXiv) with DOI deduplication, or drop private PDFs straight into a project.",
    route: "/discover",
    routeLabel: "Open Discover",
    icon: Compass,
  },
  {
    id: "chat",
    title: "Ask questions with verified citations",
    description:
      "Research Chat automatically picks keyword, hybrid, or multi-hop graph search depending on your question. Click any [S#] pill to jump straight to the source excerpt.",
    route: "/chat",
    routeLabel: "Open Research Chat",
    icon: MessageSquareText,
  },
  {
    id: "graph",
    title: "Interactive, collision-free Knowledge Graph",
    description:
      "Switch between Tree, Flow, Radial, and Network layouts. Drag cards to rearrange, click to resize wider or read full findings, and connect ideas manually with auto-save.",
    route: "/graph",
    routeLabel: "Open Knowledge Graph",
    icon: GitFork,
  },
  {
    id: "discovery",
    title: "Gaps, Hypotheses, Study Planner & Exports",
    description:
      "Turn mapped literature into research gaps, editable hypotheses, and structured study protocols. Deep Audit gives a plain-English summary, and Reports export to PDF, Markdown, CSV, or JSON.",
    route: "/gaps",
    routeLabel: "Explore Gaps",
    icon: FlaskConical,
  },
];

const CONTEXTUAL_TIPS: Record<string, { icon: typeof GitFork; text: string }> = {
  "/graph": {
    icon: GitFork,
    text: "Tip: Switch between Tree, Flow, Radial, and Network layouts in the toolbar. Drag cards to rearrange, resize selected cards wider to read full text, or click Connect to link ideas.",
  },
  "/chat": {
    icon: MessageSquareText,
    text: "Tip: Choose a project scope for sharper answers. Adaptive search routes simple questions to fast lookup and complex comparisons to multi-hop graph reasoning.",
  },
  "/compare": {
    icon: Compass,
    text: "Tip: Select 2–6 papers to build a side-by-side matrix. Upload full PDFs to populate datasets, metrics, and page citations automatically.",
  },
  "/gaps": {
    icon: Lightbulb,
    text: "Tip: Follow the pipeline above — Find gaps → Form hypotheses → Plan study. Every gap lists supporting and contradicting evidence from your workspace.",
  },
  "/agents": {
    icon: Network,
    text: "Tip: Deep Audit shows a readable brief of your research runs. Expand 'Technical trace log' only when you want raw execution JSON.",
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
  const Icon = step.icon;

  // Reset to step 0 whenever reopened
  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  // Measure target element bounding box for spotlight cutout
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
      if (el) {
        setRect(el.getBoundingClientRect());
      } else {
        setRect(null);
      }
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

  // Keyboard shortcuts: Esc to skip, ArrowLeft/ArrowRight to step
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
      aria-label={`Product tour step ${stepIdx + 1} of ${TOUR_STEPS.length}`}
    >
      {/* Dimmed backdrop with optional crisp SVG spotlight cutout */}
      <svg
        className="pointer-events-none fixed inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <mask id="gm-tour-mask">
            <rect width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={spotX}
                y={spotY}
                width={spotW}
                height={spotH}
                rx="10"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(19, 24, 32, 0.56)"
          mask="url(#gm-tour-mask)"
        />
      </svg>

      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-[10px] border-2 border-teal-bright shadow-[0_0_0_4px_rgba(92,179,179,0.22)] transition-all duration-300"
          style={{ left: spotX, top: spotY, width: spotW, height: spotH }}
        />
      )}

      {/* Clickable overlay area behind card to let user click Skip or stay focused */}
      <div
        className="fixed inset-0"
        onClick={finish}
        aria-hidden="true"
      />

      {/* Tour Card */}
      <div
        key={step.id}
        className="gm-page-enter relative z-10 w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-elevated"
        style={
          rect
            ? {
                position: "fixed",
                width: "min(28rem, calc(100vw - 2rem))",
                top: Math.max(16, Math.min(window.innerHeight - 300, rect.bottom + 18)),
                left: Math.max(
                  16,
                  Math.min(rect.left, window.innerWidth - Math.min(448, window.innerWidth - 32) - 16)
                ),
              }
            : undefined
        }
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-surface">
              <Icon className="h-4 w-4 text-teal-bright" />
            </div>
            <div>
              <p className="font-mono text-[10px] font-medium uppercase tracking-widest text-teal">
                Quick guide · {stepIdx + 1} / {TOUR_STEPS.length}
              </p>
              <h2 className="font-serif text-lg font-semibold leading-snug text-ink">
                {step.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={finish}
            className="rounded p-1 text-ink-subtle transition-colors hover:bg-paper hover:text-ink"
            aria-label="Skip tour"
            title="Skip tour (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-ink-muted">{step.description}</p>

        {step.route && (
          <button
            type="button"
            onClick={() => {
              navigate(step.route!);
              finish();
            }}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
          >
            {step.routeLabel || "Open page"}
            <ArrowRight className="h-3 w-3" />
          </button>
        )}

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                tabIndex={-1}
                onClick={() => setStepIdx(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIdx ? "w-5 bg-accent" : "w-1.5 bg-line hover:bg-ink-subtle"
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
                "Done"
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Slim 1-line dismissible tip shown once per user ONLY on complex power pages.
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
