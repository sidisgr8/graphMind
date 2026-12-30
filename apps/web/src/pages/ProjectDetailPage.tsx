import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Compass,
  FileText,
  GitFork,
  Loader2,
  MessageSquare,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { formatDate } from "@/utils/helpers";

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState("");
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const { data: project, isLoading, isError } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => api.projects.get(projectId!),
    enabled: Boolean(projectId),
  });

  const { data: projectPapers, isLoading: papersLoading } = useQuery({
    queryKey: ["library", "project", projectId],
    queryFn: () => api.library.list({ project_id: projectId }),
    enabled: Boolean(projectId),
  });

  const uploadMutation = useMutation({
    mutationFn: (files: File[]) => api.library.uploadPdfs(files, projectId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["library", "project", projectId] });
      queryClient.invalidateQueries({ queryKey: ["library"] });
      queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["graph"] });
      setUploadError(null);
      setUploadNotice(
        `Queued ${res.uploaded_count} PDF${res.uploaded_count === 1 ? "" : "s"} for extraction, indexing, and graph construction${
          res.duplicate_count > 0 ? ` (${res.duplicate_count} duplicate skipped)` : ""
        }. Click a paper below to track its processing status.`
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (err) => {
      setUploadNotice(null);
      setUploadError(err instanceof ApiError ? err.message : "PDF upload failed.");
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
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

  const handleSelectedFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (files.length === 0) {
      setUploadNotice(null);
      setUploadError("Please select one or more PDF files (.pdf).");
      return;
    }
    uploadMutation.mutate(files);
  };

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
      <Link
        to="/projects"
        className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink"
      >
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
          <Link to={`/chat?project=${project.id}`}>
            <Button variant="secondary" size="sm">
              <MessageSquare className="h-3.5 w-3.5" />
              Chat
            </Button>
          </Link>
          <Link to={`/graph?project=${project.id}`}>
            <Button variant="secondary" size="sm">
              <GitFork className="h-3.5 w-3.5" />
              Graph
            </Button>
          </Link>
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
        <Card className="space-y-4 p-6">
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-medium text-ink">
            Attached papers ({projectPapers?.items.length ?? project.paper_count})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleSelectedFiles(e.target.files);
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={uploadMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading…
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  Upload PDFs
                </>
              )}
            </Button>
            <Link to={`/discover?project=${project.id}`}>
              <Button size="sm">
                <Compass className="h-3.5 w-3.5" />
                Discover &amp; add papers
              </Button>
            </Link>
          </div>
        </div>

        {/* Drag-and-drop PDF upload zone scoped directly to this project */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer.files?.length) {
              handleSelectedFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => !uploadMutation.isPending && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !uploadMutation.isPending) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center transition-colors ${
            dragActive
              ? "border-accent bg-accent-soft/50"
              : "border-line bg-paper/60 hover:border-accent/60 hover:bg-surface"
          }`}
        >
          {uploadMutation.isPending ? (
            <Loader2 className="h-5 w-5 animate-spin text-accent" />
          ) : (
            <Upload className="h-5 w-5 text-ink-subtle" />
          )}
          <p className="mt-1.5 text-xs font-medium text-ink">
            {uploadMutation.isPending
              ? "Uploading & queuing PDFs for processing…"
              : "Drag & drop PDFs here, or click to upload into this project"}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-subtle">
            PDFs are validated, stored privately, parsed for text &amp; tables, searchable, and
            linked inside your Knowledge Graph.
          </p>
        </div>

        {uploadNotice && (
          <div className="flex items-center gap-2 rounded-md border border-teal/30 bg-teal-soft px-4 py-3 text-xs text-teal">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{uploadNotice}</span>
          </div>
        )}
        {uploadError && (
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {papersLoading ? (
          <Card className="p-8 text-center text-sm text-ink-muted">Loading attached papers…</Card>
        ) : projectPapers && projectPapers.items.length > 0 ? (
          <div className="space-y-2.5">
            {projectPapers.items.map((entry) => (
              <Card key={entry.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link
                    to={`/papers/${entry.paper.id}`}
                    className="text-sm font-semibold text-ink hover:text-accent hover:underline"
                  >
                    {entry.paper.title}
                  </Link>
                  <Badge tone={entry.paper.is_private_upload ? "teal" : "neutral"}>
                    {entry.paper.is_private_upload ? (
                      <span className="inline-flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        Uploaded PDF
                      </span>
                    ) : (
                      "Discovered"
                    )}
                  </Badge>
                </div>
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
              Drop your own PDFs above or use Discover Papers to search OpenAlex, Semantic Scholar,
              and arXiv and import literature directly into this project.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}
