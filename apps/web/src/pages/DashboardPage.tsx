import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Compass, FolderKanban, Plus } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { formatDate } from "@/utils/helpers";

const PIPELINE_STEPS = [
  { step: "Step 1", label: "Find gaps", hint: "Inspect sparse graph intersections", to: "/gaps" },
  { step: "Step 2", label: "Form hypotheses", hint: "Ground claims in [S#] evidence", to: "/hypotheses" },
  { step: "Step 3", label: "Plan study", hint: "Define variables, controls & metrics", to: "/experiments" },
  { step: "Step 4", label: "Export report", hint: "PDF, Markdown, CSV, or JSON", to: "/reports" },
];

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
      note: "Active & archived",
    },
    {
      label: "Papers collected",
      value: data?.counts.papers_collected ?? 0,
      note: "Imported & uploaded",
    },
    {
      label: "AI investigations",
      value: data?.counts.investigations ?? 0,
      note: "GraphRAG & Deep Audits",
    },
    {
      label: "Reports & reviews",
      value: (data?.counts.literature_reviews ?? 0) + (data?.counts.reports ?? 0),
      note: "Draft syntheses saved",
    },
  ];

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-end">
        <div className="min-w-0 max-w-xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal">
            Research Workspace
          </p>
          <h1 className="mt-1.5 font-serif text-[30px] font-semibold leading-tight tracking-tight text-ink">
            Welcome back, {user?.full_name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {user?.institution
              ? `${user.institution} · Continue mapping literature, inspecting provenance graphs, or drafting your next study plan.`
              : "Continue mapping literature, inspecting provenance graphs, or drafting your next study plan."}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
          <Link to="/discover">
            <Button variant="secondary">
              <Compass className="h-4 w-4 text-ink-muted" />
              Discover papers
            </Button>
          </Link>
          <Link to="/projects?new=1" data-tour="new-project">
            <Button>
              <Plus className="h-4 w-4" />
              New project
            </Button>
          </Link>
        </div>
      </header>

      {isError && (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Failed to load dashboard summary. Check that the backend API is running.
        </Card>
      )}

      <section
        aria-label="Workspace metrics"
        className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        {stats.map(({ label, value, note }) => (
          <div key={label} className="px-5 py-4 sm:px-6">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
              {label}
            </p>
            <p className="mt-1.5 font-serif text-[28px] font-semibold tabular-nums text-ink">
              {isLoading ? "—" : value}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">{note}</p>
          </div>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-semibold text-ink">Recent research projects</h2>
          <Link to="/projects" className="text-xs font-medium text-accent hover:text-accent-hover">
            View all projects →
          </Link>
        </div>

        {isLoading ? (
          <Card className="p-8 text-center text-sm text-ink-muted">Loading projects…</Card>
        ) : data && data.recent_projects.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.recent_projects.map((project) => (
              <article
                key={project.id}
                className="gm-card-hover flex flex-col justify-between rounded-lg border border-line bg-surface p-5 hover:border-accent/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    {project.domain ? (
                      <Badge tone={project.status === "active" ? "teal" : "neutral"}>
                        {project.domain}
                      </Badge>
                    ) : (
                      <Badge tone={project.status === "active" ? "teal" : "neutral"}>
                        {project.status}
                      </Badge>
                    )}
                    <span className="font-mono text-[11px] text-ink-subtle">
                      {formatDate(project.updated_at)}
                    </span>
                  </div>
                  <Link to={`/projects/${project.id}`} className="block">
                    <h3 className="mt-3 font-serif text-[17px] font-semibold leading-snug text-ink hover:text-accent line-clamp-2">
                      {project.title}
                    </h3>
                  </Link>
                  {project.research_question && (
                    <p className="mt-2 text-[13px] leading-relaxed text-ink-muted line-clamp-2">
                      {project.research_question}
                    </p>
                  )}
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line pt-3.5 text-xs">
                  <span className="font-mono tabular-nums text-ink-muted">
                    {project.paper_count} paper{project.paper_count === 1 ? "" : "s"}
                  </span>
                  <div className="flex items-center gap-3">
                    <Link
                      to={`/graph?project=${project.id}`}
                      className="shrink-0 whitespace-nowrap font-medium text-ink-muted hover:text-accent"
                    >
                      Graph
                    </Link>
                    <Link
                      to={`/projects/${project.id}`}
                      className="shrink-0 whitespace-nowrap font-medium text-accent hover:text-accent-hover"
                    >
                      Open →
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <FolderKanban className="h-8 w-8 text-ink-subtle" />
            <h3 className="mt-3 text-sm font-semibold text-ink">No research projects yet</h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
              Create a project to organize your research question, imported papers, notes, and
              knowledge graph analyses.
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

      <section
        aria-labelledby="pipeline-heading"
        className="rounded-lg border border-line bg-surface p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3.5">
          <div>
            <h2 id="pipeline-heading" className="font-serif text-lg font-semibold text-ink">
              Next-step research pipeline
            </h2>
            <p className="text-xs text-ink-muted">
              Move from mapped literature to testable study designs and exportable briefs.
            </p>
          </div>
          <span className="font-mono text-[11px] text-ink-subtle">Discovery → Export</span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STEPS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="gm-card-hover group rounded-md border border-line bg-paper p-3.5 hover:border-accent/40 hover:bg-surface"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-teal">
                  {item.step}
                </span>
                <span className="text-xs text-ink-subtle transition-transform duration-150 group-hover:translate-x-1 group-hover:text-accent">
                  →
                </span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-ink">{item.label}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{item.hint}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
