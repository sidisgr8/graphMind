import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";

export function OnboardingPage() {
  const navigate = useNavigate();
  const { user, setSession } = useAuthStore();
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState("");
  const [question, setQuestion] = useState("");
  const [citationStyle, setCitationStyle] = useState<"apa" | "ieee" | "mla" | "bibtex">("apa");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async (skipProject: boolean) => {
    setError(null);
    setLoading(true);
    try {
      const updatedUser = await api.users.updateMe({
        citation_style: citationStyle,
        onboarding_completed: true,
      });
      setSession(updatedUser);

      if (!skipProject && title.trim().length >= 2) {
        const project = await api.projects.create({
          title: title.trim(),
          domain: domain.trim() || undefined,
          research_question: question.trim() || undefined,
        });
        navigate(`/projects/${project.id}`, { replace: true });
        return;
      }
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save onboarding settings.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-6 py-12">
      <div className="mb-8">
        <BrandMark />
      </div>
      <Card className="w-full max-w-xl p-8">
        <p className="font-mono text-xs uppercase tracking-widest text-teal">Workspace setup</p>
        <h1 className="mt-2 font-serif text-2xl font-semibold text-ink">
          Welcome, {user?.full_name.split(" ")[0]}
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Choose your default citation style and optionally create your first research project.
        </p>

        {error && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6 space-y-5">
          <div>
            <Label htmlFor="onb-cite">Preferred citation style</Label>
            <select
              id="onb-cite"
              value={citationStyle}
              onChange={(e) => setCitationStyle(e.target.value as typeof citationStyle)}
              className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="apa">APA 7th</option>
              <option value="ieee">IEEE</option>
              <option value="mla">MLA</option>
              <option value="bibtex">BibTeX</option>
            </select>
          </div>

          <div className="border-t border-line pt-5 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              First research project (optional)
            </p>
            <div>
              <Label htmlFor="onb-title">Project title</Label>
              <Input
                id="onb-title"
                placeholder="e.g., Retrieval-Augmented Generation for Grounded QA"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="onb-domain">Research domain</Label>
              <Input
                id="onb-domain"
                placeholder="e.g., Natural Language Processing"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="onb-question">Core research question</Label>
              <Textarea
                id="onb-question"
                placeholder="What question are you investigating across papers?"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button variant="ghost" onClick={() => finish(true)} disabled={loading}>
              Skip for now
            </Button>
            <Button onClick={() => finish(false)} disabled={loading}>
              {loading ? "Setting up…" : title.trim() ? "Create project & continue" : "Continue"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
