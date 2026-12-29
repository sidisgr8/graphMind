import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, GitFork, SearchCheck, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/Button";
import { useAuthStore } from "@/store/authStore";

const CAPABILITIES = [
  {
    icon: BookOpen,
    title: "Real scholarly discovery",
    body: "Query OpenAlex, Semantic Scholar, and arXiv directly with DOI deduplication and explainable relevance ranking.",
  },
  {
    icon: GitFork,
    title: "Connected knowledge graphs",
    body: "Link papers, authors, methods, datasets, metrics, findings, and limitations with source-page provenance.",
  },
  {
    icon: SearchCheck,
    title: "Adaptive GraphRAG",
    body: "Route simple questions to fast vector lookup, filtered questions to hybrid BM25 + vector, and multi-hop queries to graph traversal.",
  },
  {
    icon: ShieldCheck,
    title: "Evidence-verified answers",
    body: "Every generated citation resolves to an authorized chunk or verified scholarly record — never invented references.",
  },
];

export function LandingPage() {
  const user = useAuthStore((s) => s.user);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <BrandMark />
          <div className="flex items-center gap-4 text-sm">
            {user ? (
              <Link to="/dashboard">
                <Button>
                  Open workspace
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login" className="text-ink-muted hover:text-ink font-medium">
                  Sign in
                </Link>
                <Link to="/register">
                  <Button>Get started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-20 pt-20">
          <div className="max-w-3xl">
            <p className="font-mono text-xs uppercase tracking-widest text-teal">
              Research Intelligence Workspace
            </p>
            <h1 className="mt-4 font-serif text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
              From a research topic to a connected understanding of existing literature.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted">
              GraphMind transforms scholarly papers and uploaded PDFs into a searchable,
              graph-connected research environment — designed for students, PhD scholars,
              academics, and R&amp;D teams who care about traceable evidence.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to={user ? "/dashboard" : "/register"}>
                <Button size="lg">
                  {user ? "Go to dashboard" : "Create research workspace"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button size="lg" variant="secondary">
                  Sign in to existing account
                </Button>
              </Link>
            </div>
          </div>

          <div className="mt-16 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-surface p-6">
                <Icon className="h-5 w-5 text-accent" />
                <h2 className="mt-4 text-sm font-semibold text-ink">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <div className="grid gap-10 lg:grid-cols-3">
              <div>
                <p className="font-mono text-xs text-ink-subtle">01 / Foundation</p>
                <h3 className="mt-2 font-serif text-xl font-medium">Built for academic rigor</h3>
              </div>
              <div className="space-y-4 text-sm leading-relaxed text-ink-muted lg:col-span-2">
                <p>
                  GraphMind separates globally shared scholarly metadata from your private PDF
                  uploads, notes, and generated reports. All user resources are isolated at the
                  API, database, storage, search index, and knowledge graph layers.
                </p>
                <p>
                  Retrieved documents are treated strictly as untrusted data. Multi-agent
                  workflows exchange typed schemas and run deterministic citation verification
                  before returning conclusions.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 py-8 text-xs text-ink-subtle sm:flex-row sm:items-center">
          <span>GraphMind — AI-Powered Research Intelligence Platform</span>
          <span className="font-mono">Phase 1 Foundation</span>
        </div>
      </footer>
    </div>
  );
}
