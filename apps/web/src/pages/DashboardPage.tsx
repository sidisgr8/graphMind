import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Compass, FileText, FolderKanban, Plus, Search } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { formatDate } from "@/utils/helpers";

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["dashboard", "summary"],
    queryFn: api.dashboard.summary,
  });

  const stats = [
    {
      label: "Research projects",
      value: data?.counts.projects ?? 0,
      icon: FolderKanban,
      note: "Active & archived",
    },
    {
      label: "Papers collected",
      value: data?.counts.papers_collected ?? 0,
      icon: BookOpen,
      note: "Imported & uploaded",
    },
    {
      label: "AI investigations",
      value: data?.counts.investigations ?? 0,
      icon: Search,
      note: "Grounded answers",
    },
    {
      label: "Reports & reviews",
      value: (data?.counts.literature_reviews ?? 0) + (data?.counts.reports ?? 0),
      icon: FileText,
      note: "Reviews & exports",
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Workspace</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            Welcome back, {user?.full_name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {user?.institution
              ? `${user.institution} · Live research workspace summary.`
              : "Live overview of your research projects and library."}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link to="/discover">
            <Button variant="secondary">
              <Compass className="h-4 w-4" />
              Discover papers
            </Button>
          </Link>
          <Link to="/projects?new=1">
            <Button>
              <Plus className="h-4 w-4" />
              New project
            </Button>
          </Link>
        </div>
      </div>

      {isError && (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Failed to load dashboard summary. Check that the backend API is running.
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, note }) => (
          <Card key={label} className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-muted">{label}</span>
              <Icon className="h-4 w-4 text-ink-subtle" />
            </div>
            <p className="mt-3 font-serif text-3xl font-semibold text-ink">
              {isLoading ? "—" : value}
            </p>
            <p className="mt-1 text-[11px] text-ink-subtle">{note}</p>
          </Card>
        ))}
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-medium text-ink">Recent research projects</h2>
          <Link to="/projects" className="text-xs font-medium text-accent hover:underline">
            View all projects
          </Link>
        </div>

        {isLoading ? (
          <Card className="p-8 text-center text-sm text-ink-muted">Loading projects…</Card>
        ) : data && data.recent_projects.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.recent_projects.map((project) => (
              <Link key={project.id} to={`/projects/${project.id}`}>
                <Card className="h-full p-5 transition-colors hover:border-accent/40">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink line-clamp-2">
                      {project.title}
                    </h3>
                    <Badge tone={project.status === "active" ? "teal" : "neutral"}>
                      {project.status}
                    </Badge>
                  </div>
                  {project.domain && (
                    <p className="mt-1.5 text-xs text-ink-subtle">{project.domain}</p>
                  )}
                  {project.research_question && (
                    <p className="mt-2.5 text-xs leading-relaxed text-ink-muted line-clamp-2">
                      {project.research_question}
                    </p>
                  )}
                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11px] text-ink-subtle">
                    <span>{project.paper_count} papers</span>
                    <span>Updated {formatDate(project.updated_at)}</span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <FolderKanban className="h-8 w-8 text-ink-subtle" />
            <h3 className="mt-3 text-sm font-semibold text-ink">No research projects yet</h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
              Create a project to organize your research question, imported papers, notes, and
              future graph analyses.
            </p>
            <Link to="/projects?new=1" className="mt-4">
              <Button size="sm">
                Create your first project
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </Card>
        )}
      </section>
    </div>
  );
}
