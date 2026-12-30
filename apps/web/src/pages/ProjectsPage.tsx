import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { FolderKanban, Plus, Search, X } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { formatDate } from "@/utils/helpers";

const projectSchema = z.object({
  title: z.string().min(2, "Title must be at least 2 characters.").max(200),
  domain: z.string().max(120).optional(),
  research_question: z.string().max(2000).optional(),
  description: z.string().max(2000).optional(),
});

export function ProjectsPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [showCreate, setShowCreate] = useState(() => searchParams.get("new") === "1");
  const [createError, setCreateError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["projects", statusFilter, search],
    queryFn: () =>
      api.projects.list({
        status: statusFilter || undefined,
        search: search || undefined,
      }),
  });

  const form = useForm<z.infer<typeof projectSchema>>({
    resolver: zodResolver(projectSchema),
  });

  const createMutation = useMutation({
    mutationFn: api.projects.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      form.reset();
      setShowCreate(false);
      setCreateError(null);
    },
    onError: (err) => {
      setCreateError(err instanceof ApiError ? err.message : "Could not create project.");
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    createMutation.mutate({
      title: values.title,
      domain: values.domain || undefined,
      research_question: values.research_question || undefined,
      description: values.description || undefined,
    });
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Workspace</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Research projects</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Organize papers, questions, and investigations inside isolated project workspaces.
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showCreate ? "Close form" : "New project"}
        </Button>
      </div>

      {showCreate && (
        <Card className="p-6">
          <h2 className="font-serif text-lg font-medium text-ink">Create research project</h2>
          <form onSubmit={onSubmit} className="mt-4 space-y-4">
            {createError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {createError}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="proj-title">Title</Label>
                <Input
                  id="proj-title"
                  placeholder="e.g., Atmospheric Biosignatures on Exoplanets"
                  {...form.register("title")}
                />
                {form.formState.errors.title && (
                  <p className="mt-1 text-xs text-red-600">{form.formState.errors.title.message}</p>
                )}
              </div>
              <div>
                <Label htmlFor="proj-domain">Domain (optional)</Label>
                <Input
                  id="proj-domain"
                  placeholder="e.g., Astrophysics, Neuroscience, Climate Science, CS"
                  {...form.register("domain")}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="proj-rq">Research question (optional)</Label>
              <Textarea
                id="proj-rq"
                placeholder="What specific question are you investigating across these papers?"
                {...form.register("research_question")}
              />
            </div>
            <div>
              <Label htmlFor="proj-desc">Description (optional)</Label>
              <Textarea id="proj-desc" {...form.register("description")} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating…" : "Create project"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects by title or domain…"
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {isLoading ? (
        <Card className="p-8 text-center text-sm text-ink-muted">Loading projects…</Card>
      ) : data && data.items.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-paper text-xs font-medium text-ink-muted">
              <tr>
                <th className="px-4 py-3">Project</th>
                <th className="hidden px-4 py-3 md:table-cell">Domain</th>
                <th className="px-4 py-3">Status</th>
                <th className="hidden px-4 py-3 sm:table-cell">Papers</th>
                <th className="hidden px-4 py-3 lg:table-cell">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((p) => (
                <tr key={p.id} className="hover:bg-paper/60 transition-colors">
                  <td className="px-4 py-3.5">
                    <Link to={`/projects/${p.id}`} className="font-medium text-ink hover:text-accent">
                      {p.title}
                    </Link>
                    {p.research_question && (
                      <p className="mt-0.5 text-xs text-ink-subtle line-clamp-1">
                        {p.research_question}
                      </p>
                    )}
                  </td>
                  <td className="hidden px-4 py-3.5 text-xs text-ink-muted md:table-cell">
                    {p.domain || "—"}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={p.status === "active" ? "teal" : "neutral"}>{p.status}</Badge>
                  </td>
                  <td className="hidden px-4 py-3.5 font-mono text-xs text-ink-muted sm:table-cell">
                    {p.paper_count}
                  </td>
                  <td className="hidden px-4 py-3.5 text-xs text-ink-subtle lg:table-cell">
                    {formatDate(p.updated_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <FolderKanban className="h-8 w-8 text-ink-subtle" />
          <h3 className="mt-3 text-sm font-semibold text-ink">No matching projects</h3>
          <p className="mt-1 text-xs text-ink-muted">
            Create a new research project to begin structuring your literature study.
          </p>
        </Card>
      )}
    </div>
  );
}
