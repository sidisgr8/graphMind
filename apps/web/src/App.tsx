import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute, WorkspaceLayout } from "@/layouts/Layouts";
import { LandingPage } from "@/pages/LandingPage";
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from "@/pages/AuthPages";
import { OnboardingPage } from "@/pages/OnboardingPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { ProjectDetailPage } from "@/pages/ProjectDetailPage";
import { DiscoverPage } from "@/pages/DiscoverPage";
import { LibraryPage } from "@/pages/LibraryPage";
import { PaperDetailPage } from "@/pages/PaperDetailPage";
import { ChatPage } from "@/pages/ChatPage";
import { ComparePage } from "@/pages/ComparePage";
import { GraphPage } from "@/pages/GraphPage";
import { ReviewsPage } from "@/pages/ReviewsPage";
import { GapsPage } from "@/pages/GapsPage";
import { HypothesesPage } from "@/pages/HypothesesPage";
import { ExperimentsPage } from "@/pages/ExperimentsPage";
import { AgentsPage } from "@/pages/AgentsPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { useAuthStore } from "@/store/authStore";

export function App() {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route element={<WorkspaceLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
          <Route path="/discover" element={<DiscoverPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/papers/:paperId" element={<PaperDetailPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/graph" element={<GraphPage />} />
          <Route path="/reviews" element={<ReviewsPage />} />
          <Route path="/gaps" element={<GapsPage />} />
          <Route path="/hypotheses" element={<HypothesesPage />} />
          <Route path="/experiments" element={<ExperimentsPage />} />
          <Route path="/agents" element={<AgentsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
