import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Compass,
  FileText,
  FolderKanban,
  GitFork,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  MessageSquareText,
  Network,
  Scale,
  SearchCode,
  Settings,
  FlaskConical,
  X,
} from "lucide-react";
import { useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/utils/helpers";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, phase: 1 },
  { to: "/projects", label: "Projects", icon: FolderKanban, phase: 1 },
  { to: "/discover", label: "Discover Papers", icon: Compass, phase: 2 },
  { to: "/library", label: "Research Library", icon: BookOpen, phase: 2 },
  { to: "/chat", label: "Research Chat", icon: MessageSquareText, phase: 4 },
  { to: "/graph", label: "Knowledge Graph", icon: GitFork, phase: 5 },
  { to: "/reviews", label: "Literature Review", icon: FileText, phase: 8 },
  { to: "/compare", label: "Paper Comparison", icon: Scale, phase: 4 },
  { to: "/gaps", label: "Research Gaps", icon: SearchCode, phase: 8 },
  { to: "/hypotheses", label: "Hypotheses", icon: Lightbulb, phase: 8 },
  { to: "/experiments", label: "Experiment Planner", icon: FlaskConical, phase: 8 },
  { to: "/agents", label: "Agent Traces", icon: Network, phase: 7 },
  { to: "/reports", label: "Reports", icon: FileText, phase: 8 },
];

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
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } finally {
      clearSession();
      navigate("/");
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <Link to="/dashboard" onClick={() => setMobileOpen(false)}>
          <BrandMark />
        </Link>
        <button
          type="button"
          className="lg:hidden text-ink-muted"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Workspace navigation">
        <div className="space-y-0.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, phase }) => {
            const active =
              location.pathname === to ||
              (to !== "/dashboard" && location.pathname.startsWith(`${to}/`));
            return (
              <Link
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
                  active
                    ? "bg-accent-soft text-accent"
                    : "text-ink-muted hover:bg-paper hover:text-ink"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </span>
                {phase > 8 && (
                  <span className="font-mono text-[10px] text-ink-subtle">P{phase}</span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-line p-3 space-y-1">
        <Link
          to="/settings"
          onClick={() => setMobileOpen(false)}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
            location.pathname === "/settings"
              ? "bg-accent-soft text-accent"
              : "text-ink-muted hover:bg-paper hover:text-ink"
          )}
        >
          <Settings className="h-4 w-4" />
          Settings
        </Link>
        <div className="flex items-center justify-between rounded-md px-2.5 py-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-ink">{user?.full_name}</p>
            <p className="truncate text-[11px] text-ink-subtle">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="ml-2 rounded p-1.5 text-ink-muted hover:bg-paper hover:text-ink"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-paper">
      <aside className="hidden w-60 shrink-0 border-r border-line bg-surface lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/30"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 border-r border-line bg-surface">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded p-1.5 text-ink-muted hover:bg-paper"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandMark />
          <div className="w-8" />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
