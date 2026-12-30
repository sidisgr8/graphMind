import { useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Compass,
  FileText,
  FlaskConical,
  FolderKanban,
  GitFork,
  LayoutDashboard,
  Lightbulb,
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
import { Button } from "@/components/ui/Button";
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
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link to="/">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link to="/login" className="text-ink-muted hover:text-ink">
              Sign in
            </Link>
            <Link to="/register">
              <Button size="sm">Create account</Button>
            </Link>
          </div>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 py-12">{children}</main>
    </div>
  );
}

function SidebarContent({
  onNavigate,
  onClose,
  onLogout,
  user,
  pathname,
}: {
  onNavigate?: () => void;
  onClose: () => void;
  onLogout: () => void;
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
            className="ml-2 shrink-0 rounded p-1.5 text-ink-subtle transition-colors hover:bg-paper hover:text-ink"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceLayout() {
  const { user, clearSession } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  // Desktop uses a smooth push sidebar (no haze, right side adjusts & stays fully clickable).
  // Mobile (< lg) uses a slide-over drawer so small phone screens don't get squished.
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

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

  const toggleMenu = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopOpen((v) => !v);
    } else {
      setMobileOpen((v) => !v);
    }
  };

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } finally {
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
            <Link
              to="/settings"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-surface transition-transform hover:scale-105"
              title={user?.full_name || "Settings"}
              aria-label="Account settings"
            >
              {userInitials(user?.full_name)}
            </Link>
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
    </div>
  );
}
