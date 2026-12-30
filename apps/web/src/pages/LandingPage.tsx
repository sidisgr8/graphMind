import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/Button";
import { useAuthStore } from "@/store/authStore";

const PROVIDERS = ["OpenAlex", "Crossref", "Europe PMC", "Semantic Scholar", "arXiv"];

const WORKFLOW_STAGES = [
  {
    stage: "STAGE 01",
    title: "Discover & Upload PDFs",
    body: "Query five open scholarly indexes in parallel with DOI deduplication, or upload private PDFs for PyMuPDF extraction and isolated indexing.",
    footer: "Discover · Research Library",
  },
  {
    stage: "STAGE 02",
    title: "Map the Knowledge Graph",
    body: "Inspect typed entities — Papers, Concepts, Methods, Datasets, Metrics, Findings, and Limitations — connected by provenance-backed edges.",
    footer: "Knowledge Graph · Ego-Network",
  },
  {
    stage: "STAGE 03",
    title: "Grounded Q&A & Synthesis",
    body: "Interrogate your corpus via Adaptive GraphRAG, generate draft literature reviews, and compare methodologies side-by-side.",
    footer: "Research Chat · Reviews · Compare",
  },
  {
    stage: "STAGE 04",
    title: "Gaps, Hypotheses & Study Planner",
    body: "Surface under-explored intersections, formulate testable hypotheses, structure study plans, run a Deep Audit brief, and export PDF, Markdown, CSV, or JSON.",
    footer: "Gaps · Hypotheses · Deep Audit · Export",
  },
];

const RIGOR_ITEMS = [
  {
    title: "Strict User-Level Isolation",
    body: "Your uploaded PDFs, extracted chunks, and knowledge graphs are isolated per user across API boundaries, PostgreSQL, and Azure Blob Storage.",
  },
  {
    title: "Untrusted-Document Handling",
    body: "Retrieved abstracts and PDF text are treated strictly as untrusted data — preventing prompt-injection instructions inside papers from altering synthesis behavior.",
  },
  {
    title: "Verifiable [S#] Source Links",
    body: "Clickable citation keys link directly to the underlying paper, page number, and retrieved excerpt, alongside APA, IEEE, and BibTeX exports.",
  },
  {
    title: "Honest Draft-Synthesis Labeling",
    body: "Automated literature reviews are explicitly marked as Draft synthesis — never misrepresented as a formal PRISMA systematic review.",
  },
];

export function LandingPage() {
  const user = useAuthStore((s) => s.user);

  return (
    <div className="min-h-screen bg-paper text-ink selection:bg-accent-soft selection:text-accent">
      {/* Commanding Oxford Navy Monograph Hero Band */}
      <div className="relative overflow-hidden bg-accent text-surface">
        {/* Restrained Geometric Constellation / Graph SVG Linework */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          viewBox="0 0 1440 640"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <line x1="120" y1="90" x2="290" y2="175" stroke="#9AC0CE" strokeWidth="1" />
          <line x1="290" y1="175" x2="180" y2="320" stroke="#9AC0CE" strokeWidth="1" />
          <line
            x1="120"
            y1="90"
            x2="180"
            y2="320"
            stroke="#9AC0CE"
            strokeWidth="0.75"
            strokeDasharray="4 4"
          />
          <circle cx="120" cy="90" r="3.5" fill="#E8F1F4" />
          <circle cx="290" cy="175" r="4" fill="#5CB3B3" />
          <circle cx="180" cy="320" r="3" fill="#9AC0CE" />

          <line x1="1140" y1="80" x2="1280" y2="155" stroke="#9AC0CE" strokeWidth="1" />
          <line x1="1280" y1="155" x2="1210" y2="295" stroke="#9AC0CE" strokeWidth="1" />
          <line
            x1="1210"
            y1="295"
            x2="1360"
            y2="250"
            stroke="#9AC0CE"
            strokeWidth="0.75"
            strokeDasharray="4 4"
          />
          <circle cx="1140" cy="80" r="3.5" fill="#E8F1F4" />
          <circle cx="1280" cy="155" r="4.5" fill="#5CB3B3" />
          <circle cx="1210" cy="295" r="3" fill="#E8F1F4" />
          <circle cx="1360" cy="250" r="3" fill="#9AC0CE" />
        </svg>

        <header className="relative z-10 border-b border-surface/15">
          <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-6 lg:px-10">
            <Link to="/">
              <BrandMark inverted />
            </Link>

            <nav
              className="hidden items-center gap-8 text-sm font-medium text-graph-node/85 md:flex"
              aria-label="Primary"
            >
              <a href="#preview" className="transition-colors hover:text-surface">
                Product
              </a>
              <a href="#workflow" className="transition-colors hover:text-surface">
                Workflow
              </a>
              <a href="#rigor" className="transition-colors hover:text-surface">
                Rigor
              </a>
            </nav>

            <div className="flex items-center gap-2.5">
              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-paper px-4 text-sm font-medium text-accent transition-colors hover:bg-surface"
                >
                  Open workspace
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="inline-flex h-9 items-center justify-center rounded-md border border-surface/25 px-3.5 text-sm font-medium text-surface transition-colors hover:bg-surface/10"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className="hidden h-9 items-center justify-center rounded-md bg-paper px-4 text-sm font-medium text-accent transition-colors hover:bg-surface sm:inline-flex"
                  >
                    Get started
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        <section className="relative z-10 mx-auto max-w-[1280px] px-6 pb-44 pt-14 sm:pb-52 sm:pt-16 lg:px-10">
          <div className="mx-auto max-w-[820px] text-center">
            <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal-bright">
              Research Intelligence Workspace
            </p>
            <h1 className="mt-4 font-serif text-4xl font-semibold leading-tight tracking-tight text-surface sm:text-[48px]">
              From a research topic to a connected understanding of existing literature.
            </h1>
            <p className="mx-auto mt-5 max-w-[660px] text-base leading-relaxed text-graph-node/90 sm:text-[17px]">
              GraphMind unifies parallel scholarly discovery and your private uploaded PDFs with an
              inspectable knowledge graph and citation-grounded GraphRAG — built for students, PhD
              scholars, academics, and R&amp;D teams.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link to={user ? "/dashboard" : "/register"}>
                <Button
                  size="lg"
                  className="bg-paper text-accent shadow-none hover:bg-surface"
                >
                  {user ? "Go to dashboard" : "Create research workspace"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              {!user && (
                <Link
                  to="/login"
                  className="inline-flex h-10 items-center justify-center rounded-md border border-surface/30 px-5 text-sm font-medium text-surface transition-colors hover:bg-surface/10"
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>

      <main>
        {/* Floating Warm-Paper Product Preview Straddling Navy → Paper Transition */}
        <section
          id="preview"
          className="relative z-20 mx-auto -mt-32 max-w-[1280px] px-6 pb-14 sm:-mt-36 lg:px-10"
        >
          <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-elevated">
            {/* Preview Chrome */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper px-5 py-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                  Illustrative Preview
                </span>
                <span className="text-line">|</span>
                <span className="text-sm font-medium text-ink">
                  Atmospheric Biosignatures on Temperate Exoplanets
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-accent" />
                  Papers
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-teal" />
                  Concepts
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-ink" />
                  Limitations
                </span>
              </div>
            </div>

            {/* Split Workspace View */}
            <div className="grid divide-y divide-line lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              {/* Left: Knowledge Graph Slice */}
              <div className="bg-paper p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                    Knowledge Graph · Ego-Network Focus
                  </span>
                  <span className="rounded border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                    Provenance-backed edges
                  </span>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <div className="relative h-[340px] min-w-[600px] rounded-md border border-line bg-paper">
                    <svg
                      className="absolute inset-0 h-full w-full"
                      viewBox="0 0 640 340"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      aria-label="Illustrative exoplanet atmospheric biosignatures knowledge graph"
                    >
                      <defs>
                        <pattern
                          id="gm-dot-grid"
                          width="24"
                          height="24"
                          patternUnits="userSpaceOnUse"
                        >
                          <circle cx="1" cy="1" r="1" fill="#E4E2DC" />
                        </pattern>
                      </defs>
                      <rect width="640" height="340" fill="url(#gm-dot-grid)" />
                      <path d="M 185 84 L 305 138" stroke="#9AC0CE" strokeWidth="1.5" />
                      <path d="M 185 242 L 305 174" stroke="#9AC0CE" strokeWidth="1.5" />
                      <path d="M 355 138 L 475 84" stroke="#9AC0CE" strokeWidth="1.5" />
                      <path
                        d="M 355 174 L 475 242"
                        stroke="#D97706"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                      />
                      <path d="M 330 190 L 330 272" stroke="#9AC0CE" strokeWidth="1.5" />

                      <rect
                        x="210"
                        y="96"
                        width="66"
                        height="18"
                        rx="3"
                        fill="#FAF9F7"
                        stroke="#E4E2DC"
                      />
                      <text
                        x="243"
                        y="108"
                        textAnchor="middle"
                        fill="#525D6E"
                        fontFamily="IBM Plex Mono, monospace"
                        fontSize="9.5"
                      >
                        EVALUATES
                      </text>

                      <rect
                        x="208"
                        y="200"
                        width="68"
                        height="18"
                        rx="3"
                        fill="#FAF9F7"
                        stroke="#E4E2DC"
                      />
                      <text
                        x="242"
                        y="212"
                        textAnchor="middle"
                        fill="#525D6E"
                        fontFamily="IBM Plex Mono, monospace"
                        fontSize="9.5"
                      >
                        OBSERVES
                      </text>

                      <rect
                        x="385"
                        y="96"
                        width="76"
                        height="18"
                        rx="3"
                        fill="#FAF9F7"
                        stroke="#E4E2DC"
                      />
                      <text
                        x="423"
                        y="108"
                        textAnchor="middle"
                        fill="#525D6E"
                        fontFamily="IBM Plex Mono, monospace"
                        fontSize="9.5"
                      >
                        CONSTRAINED
                      </text>

                      <rect
                        x="384"
                        y="200"
                        width="78"
                        height="18"
                        rx="3"
                        fill="#FAF9F7"
                        stroke="#E4E2DC"
                      />
                      <text
                        x="423"
                        y="212"
                        textAnchor="middle"
                        fill="#92400E"
                        fontFamily="IBM Plex Mono, monospace"
                        fontSize="9.5"
                      >
                        CONFOUNDS
                      </text>
                    </svg>

                    <div className="absolute left-5 top-10 w-[176px] rounded-md border border-line bg-surface p-2.5 shadow-hairline">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-accent">
                          Paper · [S1]
                        </span>
                        <span className="h-2 w-2 rounded-full bg-accent" />
                      </div>
                      <p className="mt-1 text-xs font-semibold leading-snug text-ink">
                        Meadows et al. (2018)
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">Astrobiology · M-dwarf O₂</p>
                    </div>

                    <div className="absolute bottom-14 left-5 w-[176px] rounded-md border border-line bg-surface p-2.5 shadow-hairline">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-accent">
                          Paper · [S2]
                        </span>
                        <span className="h-2 w-2 rounded-full bg-accent" />
                      </div>
                      <p className="mt-1 text-xs font-semibold leading-snug text-ink">
                        Madhusudhan et al. (2023)
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">ApJL · K2-18b NIRSpec</p>
                    </div>

                    <div className="absolute left-1/2 top-32 w-[184px] -translate-x-1/2 rounded-md border border-teal bg-surface p-3 shadow-hairline">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-teal">
                          Concept · Focal
                        </span>
                        <span className="h-2 w-2 rounded-full bg-teal" />
                      </div>
                      <p className="mt-1 font-serif text-sm font-semibold text-ink">
                        O₂ / CH₄ Disequilibrium
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        Thermodynamic biosignature pair
                      </p>
                    </div>

                    <div className="absolute right-5 top-10 w-[172px] rounded-md border border-line bg-surface p-2.5 shadow-hairline">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-teal">
                          Concept · Method
                        </span>
                        <span className="h-2 w-2 rounded-full bg-teal" />
                      </div>
                      <p className="mt-1 text-xs font-semibold leading-snug text-ink">
                        JWST Transmission
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        NIRSpec G395H · 2.8–5.2 µm
                      </p>
                    </div>

                    <div className="absolute bottom-14 right-5 w-[172px] rounded-md border border-line bg-surface p-2.5 shadow-hairline">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-teal">
                          Concept
                        </span>
                        <span className="h-2 w-2 rounded-full bg-teal" />
                      </div>
                      <p className="mt-1 text-xs font-semibold leading-snug text-ink">
                        False Positives
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">Abiotic CO₂ photolysis</p>
                    </div>

                    <div className="absolute bottom-4 left-1/2 w-[196px] -translate-x-1/2 rounded-md border border-amber-ink/30 bg-amber-soft/60 px-3 py-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-amber-ink">
                          Limitation
                        </span>
                        <span className="h-2 w-2 rounded-full bg-amber-ink" />
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-ink">
                        Haze &amp; stellar contamination
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Grounded Adaptive GraphRAG Answer Card */}
              <div className="flex flex-col justify-between bg-surface p-5 sm:p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between border-b border-line pb-3">
                    <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                      Adaptive GraphRAG
                    </span>
                    <span className="rounded border border-accent/20 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
                      Multi-hop search
                    </span>
                  </div>

                  <div className="mt-4 rounded-md border border-line bg-paper px-3.5 py-2.5">
                    <p className="text-[11px] font-medium text-ink-subtle">Example question</p>
                    <p className="mt-0.5 text-sm font-medium text-ink">
                      How do abiotic false positives affect O₂/CH₄ biosignature interpretation in
                      JWST spectra?
                    </p>
                  </div>

                  <div className="mt-4 space-y-3 text-[13.5px] leading-relaxed text-ink">
                    <p>
                      Abiotic O₂ accumulation via CO₂ photolysis on M-dwarf planets can mimic
                      biogenic oxygen unless paired with CH₄ detection and CO/O₄ diagnostics{" "}
                      <span className="inline-flex items-center rounded border border-teal/30 bg-teal-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-teal">
                        [S1 · p. 4]
                      </span>
                      .
                    </p>
                    <p>
                      In temperate sub-Neptune targets such as K2-18b, JWST NIRSpec transmission
                      spectra constrain CH₄ and CO₂ abundances while highlighting stellar spot
                      contamination as a primary retrieval limitation{" "}
                      <span className="inline-flex items-center rounded border border-teal/30 bg-teal-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-teal">
                        [S2 · p. 11]
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <div className="mt-5 space-y-2 border-t border-line pt-4">
                  <p className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                    Verified Source Provenance
                  </p>
                  <div className="flex items-start gap-2 rounded border border-line bg-paper px-3 py-2 text-xs">
                    <span className="font-mono font-medium text-teal">[S1]</span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        Meadows et al. (2018) — Astrobiology
                      </p>
                      <p className="truncate text-ink-muted">
                        Source excerpt · p. 4, Sec 3.2 &ldquo;Photochemical O₂ False Positives&rdquo;
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 rounded border border-line bg-paper px-3 py-2 text-xs">
                    <span className="font-mono font-medium text-teal">[S2]</span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        Madhusudhan et al. (2023) — ApJL
                      </p>
                      <p className="truncate text-ink-muted">
                        Source excerpt · p. 11, &ldquo;NIRSpec G395H Retrieval&rdquo;
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Quiet 5-Provider Scholarly Strip */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-10">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                5 Live Scholarly Providers
              </span>
              <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-ink">
                {PROVIDERS.map((name, i) => (
                  <span key={name} className="inline-flex items-center gap-3">
                    {i > 0 && <span className="text-line">/</span>}
                    <span>{name}</span>
                  </span>
                ))}
              </div>
            </div>
            <p className="font-mono text-xs text-ink-muted">
              DOI deduplication · Quality-weighted BM25F ranking
            </p>
          </div>
        </section>

        {/* End-to-End Research Workflow Showcase */}
        <section id="workflow" className="mx-auto max-w-[1280px] px-6 py-16 lg:px-10 lg:py-20">
          <div className="max-w-[640px]">
            <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal">
              End-to-End Workflow
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[32px]">
              Structured from initial literature search to exportable research brief.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STAGES.map((item) => (
              <div
                key={item.stage}
                className="flex flex-col justify-between rounded-lg border border-line bg-surface p-6"
              >
                <div>
                  <span className="font-mono text-xs font-medium text-accent">{item.stage}</span>
                  <h3 className="mt-3 font-serif text-xl font-semibold leading-snug text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.body}</p>
                </div>
                <div className="mt-6 border-t border-line pt-3 font-mono text-[11px] text-ink-subtle">
                  {item.footer}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Academic Rigor & Privacy Section */}
        <section id="rigor" className="border-t border-line bg-surface">
          <div className="mx-auto max-w-[1280px] px-6 py-16 lg:px-10 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-5">
                <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-teal">
                  Academic Rigor &amp; Privacy
                </p>
                <h2 className="mt-2 font-serif text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[32px]">
                  Built for verifiable scholarship, not unattributed summaries.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                  Every claim generated in GraphMind is anchored to retrieved source passages and
                  labeled honestly for what it is — an assistive draft synthesis rather than a
                  substitute for human peer review.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
                {RIGOR_ITEMS.map((item) => (
                  <div key={item.title} className="rounded-lg border border-line bg-paper p-5">
                    <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center lg:px-10">
          <div className="flex flex-wrap items-center gap-2.5">
            <BrandMark />
            <span className="text-xs text-ink-subtle">·</span>
            <span className="text-xs text-ink-muted">
              Research Intelligence &amp; Adaptive GraphRAG
            </span>
          </div>

          <nav
            className="flex flex-wrap items-center gap-6 text-xs font-medium text-ink-muted"
            aria-label="Footer"
          >
            <a href="#preview" className="hover:text-ink">
              Product
            </a>
            <a href="#workflow" className="hover:text-ink">
              Workflow
            </a>
            <a href="#rigor" className="hover:text-ink">
              Rigor
            </a>
            <Link to="/login" className="hover:text-ink">
              Sign in
            </Link>
            <Link to="/register" className="text-accent hover:text-accent-hover">
              Create workspace
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
