import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Archive, BookOpen, Compass, Trash2 } from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { formatDate } from "@/utils/helpers";

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState("");
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: project, isLoading, isError } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => api.projects.get(projectId!),
    enabled: Boolean(projectId),
  });

  const { data: projectPapers } = useQuery({
    queryKey: ["library", "project", projectId],
    queryFn: () => api.library.list({ project_id: projectId }),
    enabled: Boolean(projectId),
  });

  const updateMutation = useMutation({
    mutationFn: (body: Parameters<typeof api.projects.update>[1]) =>
      api.projects.update(projectId!, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setEditing(false);
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Update failed."),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.projects.remove(projectId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      navigate("/projects", { replace: true });
    },
  });

  if (isLoading) {
    return <p className="text-sm text-ink-muted">Loading project…</p>;
  }
  if (isError || !project) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-ink">Project not found or you do not have access.</p>
        <Link to="/projects" className="mt-4 inline-block text-xs text-accent hover:underline">
          Back to projects
        </Link>
      </Card>
    );
  }

  const startEdit = () => {
    setTitle(project.title);
    setDomain(project.domain || "");
    setQuestion(project.research_question || "");
    setDescription(project.description || "");
    setEditing(true);
  };

  return (
    <div className="space-y-6">
      <Link to="/projects" className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" />
        All projects
      </Link>

      <div className="flex flex-col justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-start">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2.5">
            <Badge tone={project.status === "active" ? "teal" : "neutral"}>{project.status}</Badge>
            {project.domain && <span className="text-xs text-ink-subtle">{project.domain}</span>}
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-ink">{project.title}</h1>
          {project.research_question && (
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {project.research_question}
            </p>
          )}
          <p className="mt-3 font-mono text-[11px] text-ink-subtle">
            Created {formatDate(project.created_at)} · Updated {formatDate(project.updated_at)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={startEdit}>
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              updateMutation.mutate({
                status: project.status === "active" ? "archived" : "active",
              })
            }
          >
            <Archive className="h-3.5 w-3.5" />
            {project.status === "active" ? "Archive" : "Reactivate"}
          </Button>
          <Button
            variant="dangerOutline"
            size="sm"
            onClick={() => {
              if (window.confirm(`Delete project "${project.title}"?`)) {
                deleteMutation.mutate();
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>

      {editing && (
        <Card className="p-6 space-y-4">
          <h2 className="font-serif text-lg font-medium">Edit project details</h2>
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <Label>Domain</Label>
              <Input value={domain} onChange={(e) => setDomain(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Research question</Label>
            <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              disabled={updateMutation.isPending}
              onClick={() =>
                updateMutation.mutate({
                  title,
                  domain: domain || undefined,
                  research_question: question || undefined,
                  description: description || undefined,
                })
              }
            >
              Save changes
            </Button>
          </div>
        </Card>
      )}

      {project.description && (
        <Card className="p-6">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            Project notes
          </h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">
            {project.description}
          </p>
        </Card>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-medium text-ink">
            Attached papers ({project.paper_count})
          </h2>
          <Link to={`/discover?project=${project.id}`}>
            <Button size="sm">
              <Compass className="h-3.5 w-3.5" />
              Discover &amp; add papers
            </Button>
          </Link>
        </div>

        {projectPapers && projectPapers.items.length > 0 ? (
          <div className="space-y-2.5">
            {projectPapers.items.map((entry) => (
              <Card key={entry.id} className="p-4">
                <Link
                  to={`/papers/${entry.paper.id}`}
                  className="text-sm font-semibold text-ink hover:text-accent hover:underline"
                >
                  {entry.paper.title}
                </Link>
                <p className="mt-1 text-xs text-ink-muted">
                  {entry.paper.authors
                    .slice(0, 4)
                    .map((a) => a.author_name)
                    .join(", ")}
                  {entry.paper.publication_year ? ` · ${entry.paper.publication_year}` : ""}
                  {entry.paper.venue ? ` · ${entry.paper.venue}` : ""}
                </p>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <BookOpen className="h-8 w-8 text-ink-subtle" />
            <h3 className="mt-3 text-sm font-semibold text-ink">No papers attached yet</h3>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
              Use Discover Papers to search OpenAlex, Semantic Scholar, and arXiv and import
              relevant literature directly into this project.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}
