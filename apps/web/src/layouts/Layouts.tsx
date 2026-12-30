import { useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Compass,
  FileText,
  FlaskConical,
  FolderKanban,
  GitFork,
  HelpCircle,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  MessageSquareText,
  Network,
  Scale,
  SearchCode,
  Settings,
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
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { to: "/projects", label: "Projects", icon: FolderKanban },
    ],
  },
  {
    label: "Research",
    items: [
      { to: "/discover", label: "Discover Papers", icon: Compass },
      { to: "/library", label: "Research Library", icon: BookOpen },
      { to: "/chat", label: "Research Chat", icon: MessageSquareText },
      { to: "/graph", label: "Knowledge Graph", icon: GitFork },
    ],
  },
  {
    label: "Synthesis",
    items: [
      { to: "/reviews", label: "Literature Review", icon: FileText },
      { to: "/compare", label: "Paper Comparison", icon: Scale },
    ],
  },
  {
    label: "Discovery",
    items: [
      { to: "/gaps", label: "Research Gaps", icon: SearchCode },
      { to: "/hypotheses", label: "Hypotheses", icon: Lightbulb },
      { to: "/experiments", label: "Study Planner", icon: FlaskConical },
    ],
  },
  {
    label: "Audit & Export",
    items: [
      { to: "/agents", label: "Deep Audit", icon: Network },
      { to: "/reports", label: "Reports", icon: FileText },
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

export function WorkspaceLayout() {
  const { user, clearSession } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  // Close drawer with Escape key
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } finally {
      clearSession();
      navigate("/");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      {/* Slim sticky workspace bar — keeps the canvas wide and distraction-free */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-tour="menu-button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-transparent text-ink-muted transition-all duration-150 hover:border-line hover:bg-paper hover:text-ink active:scale-95"
            aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={drawerOpen}
            title="Menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/dashboard" className="transition-opacity hover:opacity-85">
            <BrandMark />
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-tour="guide-button"
            onClick={() => {
              setDrawerOpen(false);
              setTourOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-accent/40 hover:bg-paper hover:text-ink"
            title="Take quick interactive guide"
          >
            <HelpCircle className="h-3.5 w-3.5 text-teal" />
            <span className="hidden sm:inline">Guide</span>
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

      {/* Smooth Slide-Over Navigation Drawer (Desktop & Mobile) */}
      <div
        className={cn(
          "fixed inset-0 z-50 transition-[opacity,visibility] duration-200",
          drawerOpen ? "pointer-events-auto visible opacity-100" : "pointer-events-none invisible opacity-0"
        )}
        aria-hidden={!drawerOpen}
      >
        <div
          className="fixed inset-0 bg-ink/30 backdrop-blur-[1px]"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
        <aside
          className={cn(
            "relative z-10 flex h-full w-[264px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-elevated transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            drawerOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <div className="flex h-14 items-center justify-between border-b border-line px-4">
            <Link to="/dashboard" onClick={() => setDrawerOpen(false)}>
              <BrandMark />
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-paper hover:text-ink"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav
            className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
            aria-label="Workspace navigation"
          >
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-2.5 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-widest text-ink-subtle">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map(({ to, label, icon: Icon }) => {
                    const active =
                      location.pathname === to ||
                      (to !== "/dashboard" && location.pathname.startsWith(`${to}/`));
                    return (
                      <Link
                        key={to}
                        to={to}
                        onClick={() => setDrawerOpen(false)}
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

          <div className="space-y-1 border-t border-line p-3">
            <Link
              to="/settings"
              onClick={() => setDrawerOpen(false)}
              aria-current={location.pathname === "/settings" ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                location.pathname === "/settings"
                  ? "bg-accent-soft font-semibold text-accent"
                  : "font-medium text-ink-muted hover:bg-paper hover:text-ink"
              )}
            >
              <Settings className="h-4 w-4 shrink-0" />
              <span>Settings</span>
            </Link>
            <div className="flex items-center justify-between rounded-md px-2.5 py-2">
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
                onClick={handleLogout}
                className="ml-2 shrink-0 rounded p-1.5 text-ink-subtle transition-colors hover:bg-paper hover:text-ink"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <ContextualPageTip userId={user?.id} />
        <div key={location.pathname} className="gm-page-enter">
          <Outlet />
        </div>
      </main>

      <ProductTour open={tourOpen} onClose={() => setTourOpen(false)} userId={user?.id} />
    </div>
  );
}
