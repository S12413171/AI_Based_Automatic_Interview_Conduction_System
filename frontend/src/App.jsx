import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./layouts/DashboardLayout";

import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";

import AdminDashboardPage from "./pages/admin/AdminDashboardPage";
import UserManagementPage from "./pages/admin/UserManagementPage";
import DomainManagementPage from "./pages/admin/DomainManagementPage";
import QuestionManagementPage from "./pages/admin/QuestionManagementPage";
import InterviewManagementPage from "./pages/admin/InterviewManagementPage";
import ResultsSubmissionsPage from "./pages/admin/ResultsSubmissionsPage";
import CheatingLogsPage from "./pages/admin/CheatingLogsPage";
import CandidateDashboardPage from "./pages/candidate/CandidateDashboardPage";
import InterviewListPage from "./pages/candidate/InterviewListPage";
import CandidateResultsPage from "./pages/candidate/CandidateResultsPage";
import CandidateSubmissionsPage from "./pages/candidate/CandidateSubmissionsPage";
import InterviewSessionPage from "./pages/candidate/InterviewSessionPage";
import SpeechInputDemoPage from "./pages/candidate/SpeechInputDemoPage";
import InterviewDetailsPage from "./pages/candidate/InterviewDetailsPage";
import CandidateProfilePage from "./pages/candidate/CandidateProfilePage";
import SubmitPage from "./pages/candidate/SubmitPage";

const adminLinks = [{ to: "/admin", label: "Dashboard" }];
const candidateLinks = [{ to: "/candidate", label: "Dashboard" }];

function App() {
  return (
    <Routes>
      {/* PUBLIC ROUTES */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* ADMIN ROUTES */}
      <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
        <Route element={<DashboardLayout links={adminLinks} />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/users" element={<UserManagementPage />} />
          <Route path="/admin/domains" element={<DomainManagementPage />} />
          <Route path="/admin/questions" element={<QuestionManagementPage />} />
          <Route path="/admin/interviews" element={<InterviewManagementPage />} />
          <Route path="/admin/results" element={<ResultsSubmissionsPage />} />
          <Route path="/admin/cheating" element={<CheatingLogsPage />} />
        </Route>
      </Route>

      {/* CANDIDATE ROUTES */}
      <Route element={<ProtectedRoute allowedRoles={["candidate"]} />}>
        <Route element={<DashboardLayout links={candidateLinks} />}>
          <Route path="/candidate" element={<CandidateDashboardPage />} />
          <Route path="/candidate/interviews" element={<InterviewListPage />} />
          <Route path="/candidate/interviews/:id" element={<InterviewDetailsPage />} />
          <Route path="/candidate/profile" element={<CandidateProfilePage />} />
          <Route path="/candidate/submit/:interviewId" element={<SubmitPage />} />
          <Route path="/candidate/results" element={<CandidateResultsPage />} />
          <Route path="/candidate/submissions/:interviewId" element={<CandidateSubmissionsPage />} />
          <Route path="/candidate/speech" element={<SpeechInputDemoPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={["candidate"]} />}>
        <Route path="/candidate/session/:interviewId" element={<InterviewSessionPage />} />
      </Route>

      {/* FALLBACK */}
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}

export default App;
