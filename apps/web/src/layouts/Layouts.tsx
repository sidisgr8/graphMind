import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  Compass,
  FileText,
  FlaskConical,
  FolderKanban,
  GitFork,
  LayoutDashboard,
  Lightbulb,
  Loader2,
  LogOut,
  Menu,
  MessageSquareText,
  Network,
  PanelLeftClose,
  Scale,
  SearchCode,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { ContextualPageTip, ProductTour, tourStorageKey } from "@/components/ProductTour";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/utils/helpers";

const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, tip: "Overview & recent projects" },
      { to: "/projects", label: "Projects", icon: FolderKanban, tip: "Group papers by research topic" },
    ],
  },
  {
    label: "Research",
    items: [
      { to: "/discover", label: "Discover Papers", icon: Compass, tip: "Search 5 scholarly APIs at once" },
      { to: "/library", label: "Research Library", icon: BookOpen, tip: "Saved papers & uploaded PDFs" },
      { to: "/chat", label: "Research Chat", icon: MessageSquareText, tip: "Ask questions with real citations" },
      { to: "/graph", label: "Knowledge Graph", icon: GitFork, tip: "Visual map of ideas & links" },
    ],
  },
  {
    label: "Synthesis",
    items: [
      { to: "/reviews", label: "Literature Review", icon: FileText, tip: "Draft multi-paper synthesis" },
      { to: "/compare", label: "Paper Comparison", icon: Scale, tip: "Side-by-side paper matrix" },
    ],
  },
  {
    label: "Discovery",
    items: [
      { to: "/gaps", label: "Research Gaps", icon: SearchCode, tip: "Spot what papers skipped or debated" },
      { to: "/hypotheses", label: "Hypotheses", icon: Lightbulb, tip: "Turn gaps into testable guesses" },
      { to: "/experiments", label: "Study Planner", icon: FlaskConical, tip: "Step-by-step study blueprint" },
    ],
  },
  {
    label: "Audit & Export",
    items: [
      { to: "/agents", label: "Deep Audit", icon: Network, tip: "Multi-step fact-check & contradiction hunt" },
      { to: "/reports", label: "Reports", icon: FileText, tip: "Download PDF, Markdown, CSV, JSON" },
    ],
  },
];

function userInitials(name?: string | null): string {
  if (!name) return "GM";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function ProtectedRoute() {
  const { user, initialized } = useAuthStore();
  const location = useLocation();

  if (!initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper text-sm text-ink-muted">
        Loading workspace…
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <Outlet />;
}

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-paper">
      {/* Left editorial panel (Oxford Navy Monograph) */}
      <aside
        aria-hidden="false"
        className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0D1E2E] via-[#153149] to-[#1A4B52] p-10 text-white lg:flex xl:w-[48%] xl:p-14"
      >
        <div className="gm-hero-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <div
          className="gm-float-slow pointer-events-none -right-24 -top-24 absolute h-72 w-72 rounded-full bg-teal-bright/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="gm-float-alt pointer-events-none -bottom-24 -left-16 absolute h-80 w-80 rounded-full bg-sky-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="transition-opacity hover:opacity-85">
            <BrandMark inverted />
          </Link>
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-teal-bright">
            Research Intelligence
          </span>
        </div>

        <div className="relative z-10 my-10 space-y-7">
          <div className="space-y-3">
            <h2 className="max-w-md font-serif text-3xl font-semibold leading-[1.16] tracking-tight text-white xl:text-[38px]">
              From raw literature to defensible insight.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              Search live academic indexes, map concepts into an editable knowledge graph, and verify
              every synthesis against cited source pages.
            </p>
          </div>

          {/* Animated miniature Knowledge Graph preview */}
          <div className="relative max-w-md rounded-xl border border-white/15 bg-white/[0.06] p-4 backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-widest text-teal-bright">
                Live provenance graph
              </span>
              <span className="flex items-center gap-1.5 font-mono text-[10px] text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Grounded
              </span>
            </div>
            <svg viewBox="0 0 360 156" className="h-36 w-full" aria-hidden="true">
              {/* Flowing dashed edges */}
              <path
                d="M90 38 C140 38, 130 78, 180 78"
                fill="none"
                stroke="#5CB3B3"
                strokeWidth="1.5"
                className="gm-dash-flow"
                opacity="0.75"
              />
              <path
                d="M90 118 C140 118, 130 78, 180 78"
                fill="none"
                stroke="#9AC0CE"
                strokeWidth="1.5"
                className="gm-dash-flow"
                opacity="0.65"
              />
              <path
                d="M180 78 C225 78, 220 38, 274 38"
                fill="none"
                stroke="#F6C177"
                strokeWidth="1.5"
                className="gm-dash-flow"
                opacity="0.8"
              />
              <path
                d="M180 78 C225 78, 220 118, 274 118"
                fill="none"
                stroke="#5CB3B3"
                strokeWidth="1.5"
                className="gm-dash-flow"
                opacity="0.7"
              />

              {/* Pulsing center hub */}
              <circle cx="180" cy="78" r="22" fill="#5CB3B3" opacity="0.2" className="gm-pulse-ring" />
              <rect x="132" y="59" width="96" height="38" rx="8" fill="#1C3D5A" stroke="#5CB3B3" strokeWidth="1.5" />
              <text x="180" y="75" textAnchor="middle" fill="#9AE6E6" fontSize="8" fontFamily="monospace">
                SYNTHESIS
              </text>
              <text x="180" y="88" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="600">
                Core Finding
              </text>

              {/* Left source nodes */}
              <rect x="14" y="20" width="84" height="36" rx="7" fill="rgba(255,255,255,0.09)" stroke="rgba(255,255,255,0.22)" />
              <text x="56" y="35" textAnchor="middle" fill="#9AC0CE" fontSize="7.5" fontFamily="monospace">
                PAPER [S1]
              </text>
              <text x="56" y="48" textAnchor="middle" fill="#F1F5F9" fontSize="9.5" fontWeight="500">
                Methodology
              </text>

              <rect x="14" y="100" width="84" height="36" rx="7" fill="rgba(255,255,255,0.09)" stroke="rgba(255,255,255,0.22)" />
              <text x="56" y="115" textAnchor="middle" fill="#9AC0CE" fontSize="7.5" fontFamily="monospace">
                PAPER [S2]
              </text>
              <text x="56" y="128" textAnchor="middle" fill="#F1F5F9" fontSize="9.5" fontWeight="500">
                Limitation
              </text>

              {/* Right outcome nodes */}
              <rect x="262" y="20" width="86" height="36" rx="7" fill="rgba(246,193,119,0.14)" stroke="rgba(246,193,119,0.45)" />
              <text x="305" y="35" textAnchor="middle" fill="#F6C177" fontSize="7.5" fontFamily="monospace">
                GAP
              </text>
              <text x="305" y="48" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="500">
                Open Question
              </text>

              <rect x="262" y="100" width="86" height="36" rx="7" fill="rgba(92,179,179,0.14)" stroke="rgba(92,179,179,0.4)" />
              <text x="305" y="115" textAnchor="middle" fill="#9AE6E6" fontSize="7.5" fontFamily="monospace">
                HYPOTHESIS
              </text>
              <text x="305" y="128" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="500">
                Study Plan
              </text>
            </svg>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-4 border-t border-white/15 pt-6 text-xs">
          <div>
            <p className="font-mono text-base font-semibold text-white">5 APIs</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-300">
              OpenAlex, Crossref, Europe PMC, S2 &amp; arXiv
            </p>
          </div>
          <div>
            <p className="font-mono text-base font-semibold text-white">[S#] Cited</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-300">
              Every claim linked to its source page
            </p>
          </div>
          <div>
            <p className="font-mono text-base font-semibold text-white">Private</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-300">
              Isolated PDFs &amp; encrypted sessions
            </p>
          </div>
        </div>
      </aside>

      {/* Right form column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-6 lg:border-b-0 lg:bg-transparent lg:px-10 lg:pt-2">
          <Link to="/" className="lg:hidden">
            <BrandMark />
          </Link>
          <div className="ml-auto flex items-center gap-4 text-xs font-medium text-ink-muted">
            <Link to="/" className="transition-colors hover:text-ink">
              ← Back to home
            </Link>
            <Link
              to="/register"
              className="rounded-md border border-line bg-surface px-3 py-1.5 text-ink transition-colors hover:border-accent/40 hover:bg-accent-soft/40 lg:hidden"
            >
              Sign up
            </Link>
          </div>
        </header>

        <main className="gm-page-enter flex flex-1 items-center justify-center px-4 py-8 sm:px-10 sm:py-10">
          <div className="flex w-full max-w-md flex-col items-center">
            {children}
            <p className="mt-6 text-center text-[11px] text-ink-subtle">
              Academic integrity first · Verify synthesized findings against primary sources.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}

function SidebarContent({
  onNavigate,
  onClose,
  onLogout,
  signingOut,
  user,
  pathname,
}: {
  onNavigate?: () => void;
  onClose: () => void;
  onLogout: () => void;
  signingOut: boolean;
  user: ReturnType<typeof useAuthStore.getState>["user"];
  pathname: string;
}) {
  return (
    <div className="flex h-full w-[252px] flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
        <Link to="/dashboard" onClick={onNavigate} className="transition-opacity hover:opacity-85">
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-paper hover:text-ink"
          aria-label="Collapse navigation"
          title="Collapse menu"
        >
          <PanelLeftClose className="hidden h-4 w-4 lg:block" />
          <X className="h-4 w-4 lg:hidden" />
        </button>
      </div>

      <nav
        className="gm-thin-scroll flex-1 space-y-3.5 overflow-y-auto px-3 py-3"
        aria-label="Workspace navigation"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-2.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-widest text-ink-subtle">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon, tip }) => {
                const active =
                  pathname === to || (to !== "/dashboard" && pathname.startsWith(`${to}/`));
                return (
                  <Link
                    key={to}
                    to={to}
                    title={tip}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-all duration-150",
                      active
                        ? "bg-accent-soft font-semibold text-accent shadow-[inset_2px_0_0_#1C3D5A]"
                        : "font-medium text-ink-muted hover:translate-x-0.5 hover:bg-paper hover:text-ink"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110" />
                    <span className="truncate">{label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-1 border-t border-line p-2.5">
        <Link
          to="/settings"
          onClick={onNavigate}
          aria-current={pathname === "/settings" ? "page" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
            pathname === "/settings"
              ? "bg-accent-soft font-semibold text-accent"
              : "font-medium text-ink-muted hover:bg-paper hover:text-ink"
          )}
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span>Settings</span>
        </Link>
        <div className="flex items-center justify-between rounded-md px-2.5 py-1.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-surface">
              {userInitials(user?.full_name)}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-medium text-ink">{user?.full_name}</p>
              <p className="truncate text-[11px] text-ink-subtle">
                {user?.institution || user?.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            disabled={signingOut}
            className="ml-2 shrink-0 rounded p-1.5 text-ink-subtle transition-colors hover:bg-paper hover:text-ink disabled:cursor-wait disabled:opacity-60"
            aria-label={signingOut ? "Signing out" : "Sign out"}
            title={signingOut ? "Signing out…" : "Sign out"}
          >
            {signingOut ? (
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
            ) : (
              <LogOut className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceLayout() {
  const { user, clearSession } = useAuthStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  // Desktop uses a smooth push sidebar (no haze, right side adjusts & stays fully clickable).
  // Mobile (< lg) uses a slide-over drawer so small phone screens don't get squished.
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  // Auto-open the quick tour once for first-time users (never repeats once skipped or completed)
  useEffect(() => {
    if (!user?.id) return;
    try {
      const done = localStorage.getItem(tourStorageKey(user.id));
      if (!done) {
        const timer = setTimeout(() => setTourOpen(true), 450);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, [user?.id]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  // Close account dropdown on outside click or Escape
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!accountMenuRef.current?.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [accountOpen]);

  const toggleMenu = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopOpen((v) => !v);
    } else {
      setMobileOpen((v) => !v);
    }
  };

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setAccountOpen(false);
    setMobileOpen(false);
    try {
      await api.auth.logout();
    } catch {
      // Clear local session even if the network request fails
    } finally {
      queryClient.clear();
      clearSession();
      navigate("/");
    }
  };

  return (
    <div className="flex min-h-screen bg-paper">
      {/* Desktop: smooth collapsible push sidebar (NO haze, NO overlay, right side stays 100% sharp & clickable) */}
      <aside
        aria-label="Desktop sidebar"
        aria-hidden={!desktopOpen}
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 overflow-hidden bg-surface transition-[width,border-color,visibility] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block",
          desktopOpen
            ? "visible w-[252px] border-r border-line"
            : "invisible w-0 border-r-0"
        )}
      >
        <SidebarContent
          user={user}
          pathname={location.pathname}
          onClose={() => setDesktopOpen(false)}
          onLogout={handleLogout}
          signingOut={signingOut}
        />
      </aside>

      {/* Mobile (< lg): smooth slide-over drawer */}
      <div
        className={cn(
          "fixed inset-0 z-50 transition-[opacity,visibility] duration-200 lg:hidden",
          mobileOpen ? "pointer-events-auto visible opacity-100" : "pointer-events-none invisible opacity-0"
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          className="fixed inset-0 bg-ink/30"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
        <aside
          className={cn(
            "relative z-10 h-full w-[252px] max-w-[85vw] border-r border-line bg-surface shadow-elevated transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <SidebarContent
            user={user}
            pathname={location.pathname}
            onNavigate={() => setMobileOpen(false)}
            onClose={() => setMobileOpen(false)}
            onLogout={handleLogout}
            signingOut={signingOut}
          />
        </aside>
      </div>

      {/* Main Column — smoothly reflows alongside desktop sidebar */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-tour="menu-button"
              onClick={toggleMenu}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-transparent text-ink-muted transition-all duration-150 hover:border-line hover:bg-paper hover:text-ink active:scale-95"
              aria-label="Toggle navigation menu"
              aria-expanded={desktopOpen || mobileOpen}
              title="Toggle menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              to="/dashboard"
              className={cn(
                "transition-opacity hover:opacity-85",
                desktopOpen && "lg:hidden"
              )}
            >
              <BrandMark />
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-tour="guide-button"
              onClick={() => {
                setMobileOpen(false);
                setTourOpen(true);
              }}
              className="gm-btn-shimmer inline-flex h-8 items-center gap-1.5 rounded-full border border-teal/35 bg-gradient-to-r from-teal-soft to-accent-soft px-3 text-xs font-semibold text-accent shadow-sm transition-all hover:-translate-y-0.5 hover:border-teal hover:shadow"
              title="Open the interactive GraphMind guide"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal" />
              <span>Guide</span>
            </button>
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                aria-label="Open account menu"
                title={user?.full_name || "Account"}
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-surface transition-all hover:scale-105 hover:bg-accent-hover",
                  accountOpen && "ring-2 ring-teal/50 ring-offset-2 ring-offset-surface"
                )}
              >
                {userInitials(user?.full_name)}
              </button>

              {accountOpen && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="gm-tour-pop absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-surface shadow-elevated"
                >
                  <div className="border-b border-line px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-surface">
                        {userInitials(user?.full_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {user?.full_name}
                        </p>
                        <p className="truncate text-xs text-ink-subtle">{user?.email}</p>
                      </div>
                    </div>
                    {user?.is_email_verified && (
                      <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-teal-soft px-2 py-0.5 text-[10px] font-semibold text-teal">
                        <CheckCircle2 className="h-3 w-3" />
                        Email verified
                      </div>
                    )}
                  </div>

                  <div className="p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        navigate("/settings");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-paper"
                    >
                      <Settings className="h-3.5 w-3.5 text-ink-muted" />
                      Profile &amp; settings
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setTourOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-paper"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-teal" />
                      Interactive guide
                    </button>
                  </div>

                  <div className="border-t border-line p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={signingOut}
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      {signingOut ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <LogOut className="h-3.5 w-3.5" />
                      )}
                      {signingOut ? "Signing out…" : "Sign out"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <ContextualPageTip userId={user?.id} />
          <div key={location.pathname} className="gm-page-enter">
            <Outlet />
          </div>
        </main>
      </div>

      <ProductTour open={tourOpen} onClose={() => setTourOpen(false)} userId={user?.id} />

      {signingOut && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-paper/75 backdrop-blur-[2px]"
        >
          <div className="gm-tour-pop flex items-center gap-3 rounded-xl border border-line bg-surface px-5 py-3.5 shadow-elevated">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            <div>
              <p className="text-sm font-semibold text-ink">Signing out…</p>
              <p className="text-[11px] text-ink-subtle">Clearing your session securely</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
