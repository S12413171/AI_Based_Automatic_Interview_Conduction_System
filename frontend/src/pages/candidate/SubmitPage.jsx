import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import { CheckCircle2 } from "lucide-react";
import { candidateApi } from "../../services/api";

function formatDuration(submission) {
  const seconds = submission?.time_taken_seconds || submission?.duration_seconds || null;

  if (!seconds || Number.isNaN(Number(seconds))) return "N/A";
  const totalSeconds = Math.max(0, Number(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const remSeconds = totalSeconds % 60;
  if (minutes === 0) return `${remSeconds}s`;
  return `${minutes}m ${String(remSeconds).padStart(2, "0")}s`;
}

function SubmitPage() {
  const { interviewId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submissions, setSubmissions] = useState([]);

  useEffect(() => {
    const loadSubmissionStats = async () => {
      try {
        const data = await candidateApi.getSubmissions(interviewId);
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.submissions)
          ? data.submissions
          : data
          ? [data]
          : [];
        setSubmissions(list);
      } catch (error) {
        toast.error(error.message || "Failed to load submission stats");
      } finally {
        setLoading(false);
      }
    };

    loadSubmissionStats();
  }, [interviewId]);

  const stats = useMemo(() => {
    const primary = submissions[0] || {};
    const totalAnswered =
      primary.total_answered
        ? primary.answered_questions
        : primary.time_taken_seconds
        ? primary.time_taken_seconds
        : primary.time_taken_seconds
        ? primary.time_taken_seconds
        : submissions.length;
    const timeTaken = formatDuration(primary?.time_taken_seconds || primary?.time_taken_seconds || primary?.duration_seconds || null);
    return {
      totalAnswered: loading ? "..." : totalAnswered || 0,
      timeTaken: loading ? "..." : timeTaken,
    };
  }, [submissions, loading]);

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center p-4 md:p-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="page-card w-full max-w-3xl"
      >
        <div className="space-y-7 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="h-11 w-11" />
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl font-bold text-[var(--text-primary)]">Interview Submitted!</h1>
            <p className="text-sm text-[var(--text-secondary)] md:text-base">
              Your responses have been recorded and are being evaluated by AI.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-4">
              <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Total Questions Answered</p>
              <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{stats.totalAnswered}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-4">
              <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Time Taken</p>
              <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{stats.timeTaken}</p>
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-5 text-left">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">What happens next?</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[var(--text-secondary)]">
              <li>AI evaluates each of your answers</li>
              <li>Similarity scores are calculated</li>
              <li>Results appear in your Results page</li>
            </ol>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button type="button" className="btn-primary justify-center" onClick={() => navigate("/candidate/results")}>
              View Results
            </button>
            <button type="button" className="btn-ghost justify-center" onClick={() => navigate("/candidate/interviews")}>
              Back to Interviews
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export default SubmitPage;
