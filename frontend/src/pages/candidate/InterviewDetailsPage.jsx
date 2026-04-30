import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import { candidateApi } from "../../services/api";

const STATUS_CLASS = {
  scheduled: "badge badge-blue",
  completed: "badge badge-green",
};

const normalizeType = (question) => {
  const raw = String(question?.question_type || question?.type || "").toLowerCase();
  if (raw.includes("mcq") || raw.includes("choice")) return "mcq";
  if (raw.includes("code") || raw.includes("coding") || raw.includes("program")) return "coding";
  return "text";
};

const normalizeDifficulty = (question) => {
  const raw = String(question?.difficulty || question?.level || "").toLowerCase();
  if (raw === "hard") return "hard";
  if (raw === "medium") return "medium";
  return "easy";
};

function InterviewDetailsPage() {
  const { id, interviewId: routeInterviewId } = useParams();
  const interviewId = routeInterviewId || id;
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [interview, setInterview] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [registered, setRegistered] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const fetchInterviewDetails = async () => {
      if (!interviewId) {
        setFetchError("Invalid interview id.");
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setFetchError("");
        const data = await candidateApi.interviewDetails(interviewId);

        const interviewData = data?.interview || data || {};
        const questionList = Array.isArray(data?.questions)
          ? data.questions
          : Array.isArray(interviewData?.questions)
          ? interviewData.questions
          : [];

        setInterview(interviewData);
        setQuestions(questionList);
        setRegistered(Boolean(interviewData?.is_registered || data?.is_registered));
      } catch (error) {
        setFetchError(error.message || "Failed to load interview details.");
        toast.error(error.message || "Failed to load interview details.");
      } finally {
        setLoading(false);
      }
    };

    fetchInterviewDetails();
  }, [interviewId]);

  const status = String(interview?.status || "scheduled").toLowerCase();
  const statusClass = STATUS_CLASS[status] || "badge badge-slate";

  const counts = useMemo(() => {
    return questions.reduce(
      (acc, question) => {
        acc.types[normalizeType(question)] += 1;
        acc.difficulty[normalizeDifficulty(question)] += 1;
        return acc;
      },
      {
        types: { text: 0, mcq: 0, coding: 0 },
        difficulty: { easy: 0, medium: 0, hard: 0 },
      }
    );
  }, [questions]);

  const formattedDate =
    interview?.interview_date || interview?.date || (interview?.scheduled_at ? String(interview.scheduled_at) : "-");
  const duration = interview?.duration_minutes || interview?.duration || 0;
  const domain = interview?.domain_name || interview?.domain || "General";

  const handleRegister = async () => {
    if (!interviewId || registering || starting) return;

    setRegistering(true);
    setRegistered(true);
    try {
      await candidateApi.registerInterview({ interview_id: Number(interviewId) });
      toast.success("Registered successfully");
    } catch (error) {
      setRegistered(false);
      toast.error(error.message || "Registration failed");
    } finally {
      setRegistering(false);
    }
  };

  const handleStart = async () => {
    if (!interviewId || registering || starting) return;

    try {
      setStarting(true);
      await candidateApi.startInterview({ interview_id: Number(interviewId) });
      navigate(`/candidate/session/${interviewId}`);
    } catch (error) {
      toast.error(error.message || "Failed to start interview");
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-56 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  if (fetchError || !interview) {
    return (
      <div className="space-y-4">
        <button type="button" className="btn-ghost" onClick={() => navigate("/candidate/interviews")}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div className="page-card">
          <p className="text-[var(--text-secondary)]">{fetchError || "Interview not found."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <button type="button" className="btn-ghost" onClick={() => navigate("/candidate/interviews")}>
          <ArrowLeft className="h-4 w-4" />
          Back to Interviews
        </button>
      </div>

      <section className="page-card space-y-5">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            {interview?.title || `Interview #${interviewId}`}
          </h1>
          <span className={statusClass}>{status}</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="input-field">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Domain</p>
            <p className="mt-1 font-medium text-[var(--text-primary)]">{domain}</p>
          </div>
          <div className="input-field">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Date</p>
            <p className="mt-1 font-medium text-[var(--text-primary)]">{formattedDate}</p>
          </div>
          <div className="input-field">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Duration</p>
            <p className="mt-1 font-medium text-[var(--text-primary)]">{duration} min</p>
          </div>
          <div className="input-field">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Total Questions</p>
            <p className="mt-1 font-medium text-[var(--text-primary)]">{questions.length}</p>
          </div>
        </div>
      </section>

      <section className="page-card space-y-3">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Before You Begin</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-[var(--text-secondary)]">
          <li>Ensure stable internet connection</li>
          <li>Camera and microphone will be requested</li>
          <li>Do not switch tabs - all activity is monitored</li>
          <li>Copy/paste and keyboard shortcuts are disabled</li>
          <li>Interview auto-submits when timer reaches zero</li>
          <li>Answers are auto-saved as you type</li>
        </ul>
      </section>

      <section className="page-card space-y-3">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Question Preview</h2>
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-slate">{counts.types.text} Text questions</span>
          <span className="badge badge-slate">{counts.types.mcq} MCQ questions</span>
          <span className="badge badge-slate">{counts.types.coding} Coding questions</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-green">{counts.difficulty.easy} Easy</span>
          <span className="badge badge-amber">{counts.difficulty.medium} Medium</span>
          <span className="badge badge-red">{counts.difficulty.hard} Hard</span>
        </div>
      </section>

      <section className="page-card">
        {!registered ? (
          <button
            type="button"
            className="btn-primary w-full justify-center"
            disabled={registering || starting}
            onClick={handleRegister}
          >
            {registering && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/60 border-t-white" />}
            {registering ? "Registering..." : "Register for this Interview"}
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary w-full justify-center bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700"
            disabled={registering || starting}
            onClick={handleStart}
          >
            {starting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/60 border-t-white" />}
            {starting ? "Starting..." : "Start Interview ->"}
          </button>
        )}
      </section>
    </div>
  );
}

export default InterviewDetailsPage;
