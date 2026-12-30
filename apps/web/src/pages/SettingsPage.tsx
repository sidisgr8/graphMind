import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Badge, Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { api, ApiError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { formatDate } from "@/utils/helpers";

function formatDeviceLabel(raw?: string | null): string {
  if (!raw) return "Browser session";
  const browser = raw.includes("Edg/")
    ? "Edge"
    : raw.includes("Chrome/")
      ? "Chrome"
      : raw.includes("Firefox/")
        ? "Firefox"
        : raw.includes("Safari/")
          ? "Safari"
          : "Browser";
  const os = raw.includes("Windows")
    ? "Windows"
    : raw.includes("Mac OS")
      ? "macOS"
      : raw.includes("Android")
        ? "Android"
        : raw.includes("iPhone") || raw.includes("iPad")
          ? "iOS"
          : raw.includes("Linux")
            ? "Linux"
            : "";
  if (raw.length < 40 && !raw.includes("Mozilla/")) return raw;
  return os ? `${browser} on ${os}` : browser;
}

export function SettingsPage() {
  const { user, setSession, clearSession } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [institution, setInstitution] = useState(user?.institution || "");
  const [citationStyle, setCitationStyle] = useState(user?.preferences?.citation_style || "apa");
  const [retrievalMode, setRetrievalMode] = useState(
    user?.preferences?.default_retrieval_mode || "adaptive"
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: sessions } = useQuery({
    queryKey: ["auth", "sessions"],
    queryFn: api.auth.listSessions,
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      api.users.updateMe({
        full_name: fullName,
        institution,
        citation_style: citationStyle,
        default_retrieval_mode: retrievalMode,
      }),
    onSuccess: (updated) => {
      setSession(updated);
      setNotice("Profile and research preferences saved.");
      setError(null);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Could not save changes.");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.auth.revokeSession(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] }),
  });

  const handleDeleteAccount = async () => {
    if (!window.confirm("Schedule your GraphMind account for deletion and sign out?")) return;
    await api.users.deleteMe();
    clearSession();
    navigate("/");
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-subtle">Account</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Profile &amp; settings</h1>
      </div>

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-medium text-ink">Researcher profile</h2>
          <Badge tone={user?.is_email_verified ? "teal" : "amber"}>
            {user?.is_email_verified ? "Email verified" : "Verification pending"}
          </Badge>
        </div>

        {notice && (
          <div className="rounded-md border border-teal/30 bg-teal-soft px-3 py-2 text-xs text-teal">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="set-name">Full name</Label>
            <Input id="set-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="set-inst">Institution / team</Label>
            <Input
              id="set-inst"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="set-cite">Default citation style</Label>
            <select
              id="set-cite"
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
          <div>
            <Label htmlFor="set-mode">Default retrieval strategy</Label>
            <select
              id="set-mode"
              value={retrievalMode}
              onChange={(e) => setRetrievalMode(e.target.value as typeof retrievalMode)}
              className="flex h-9 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="adaptive">Smart synthesis (auto)</option>
              <option value="hybrid">Hybrid (keyword + meaning)</option>
              <option value="vector">Conceptual similarity</option>
              <option value="graph">Multi-hop (connections)</option>
            </select>
          </div>
        </div>
        <div className="flex justify-end pt-2">
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving…" : "Save preferences"}
          </Button>
        </div>
      </Card>

      <Card className="p-6 space-y-4">
        <h2 className="font-serif text-lg font-medium text-ink">Active sessions</h2>
        <div className="divide-y divide-line">
          {(sessions || []).map((s) => (
            <div key={s.id} className="flex items-center justify-between py-3 text-xs">
              <div>
                <p className="font-medium text-ink" title={s.device_info || undefined}>
                  {formatDeviceLabel(s.device_info)}{" "}
                  {s.is_current && <Badge tone="accent" className="ml-1.5">Current</Badge>}
                </p>
                <p className="mt-0.5 text-ink-subtle">
                  IP {s.ip_address || "unknown"} · Started {formatDate(s.created_at)}
                </p>
              </div>
              {!s.is_current && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => revokeMutation.mutate(s.id)}
                >
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card className="border-red-200 p-6">
        <h2 className="font-serif text-lg font-medium text-red-800">Delete account</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          Soft-deletes your account, revokes all active sessions immediately, and schedules private
          data removal.
        </p>
        <Button variant="dangerOutline" size="sm" className="mt-4" onClick={handleDeleteAccount}>
          Delete my account
        </Button>
      </Card>
    </div>
  );
}
