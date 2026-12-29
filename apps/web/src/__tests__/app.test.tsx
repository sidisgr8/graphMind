import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { App } from "@/App";
import { useAuthStore } from "@/store/authStore";

function renderApp(initialRoute = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("GraphMind App", () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, initialized: false });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: "UNAUTHORIZED", message: "Auth required" } }),
      })
    );
  });

  it("renders the landing page with academic value proposition", async () => {
    renderApp("/");
    expect(
      screen.getByText(/From a research topic to a connected understanding/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create research workspace/i })).toBeInTheDocument();
    await waitFor(() => expect(useAuthStore.getState().initialized).toBe(true));
  });

  it("redirects unauthenticated visitors from /dashboard to /login", async () => {
    renderApp("/dashboard");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Sign in to GraphMind/i })).toBeInTheDocument();
    });
  });

  it("renders dashboard with live counts when authenticated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/users/me")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: "u1",
              email: "ada@example.edu",
              full_name: "Ada Lovelace",
              institution: "Oxford",
              avatar_url: null,
              role: "user",
              is_email_verified: true,
              created_at: "2026-01-01T00:00:00Z",
              preferences: {
                default_llm_provider: "none",
                default_retrieval_mode: "adaptive",
                citation_style: "apa",
                onboarding_completed: true,
                theme: "light",
              },
            }),
          };
        }
        if (url.includes("/dashboard/summary")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              counts: {
                projects: 1,
                papers_collected: 0,
                investigations: 0,
                literature_reviews: 0,
                reports: 0,
              },
              recent_projects: [
                {
                  id: "p1",
                  owner_id: "u1",
                  title: "GraphRAG Precision Study",
                  description: null,
                  research_question: "How does adaptive routing reduce latency?",
                  domain: "NLP",
                  status: "active",
                  paper_count: 0,
                  created_at: "2026-01-01T00:00:00Z",
                  updated_at: "2026-01-02T00:00:00Z",
                },
              ],
              platform_phase: 1,
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );

    renderApp("/dashboard");
    await waitFor(() => {
      expect(screen.getByText(/Welcome back, Ada/i)).toBeInTheDocument();
      expect(screen.getByText("GraphRAG Precision Study")).toBeInTheDocument();
    });
  });

  it("renders Discover Papers page with provider controls when authenticated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/users/me")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: "u1",
              email: "ada@example.edu",
              full_name: "Ada Lovelace",
              institution: null,
              avatar_url: null,
              role: "user",
              is_email_verified: true,
              created_at: "2026-01-01T00:00:00Z",
              preferences: null,
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ items: [], total: 0, page: 1, page_size: 20 }),
        };
      })
    );

    renderApp("/discover");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Discover papers/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Search literature/i })).toBeInTheDocument();
    });
  });
});
