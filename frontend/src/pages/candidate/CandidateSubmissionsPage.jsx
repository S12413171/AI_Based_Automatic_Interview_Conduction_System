import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { candidateApi } from "../../services/api";

const difficultyToMax = { easy: 5, medium: 10, hard: 15 };
const difficultyBadgeClass = { easy: "badge badge-green", medium: "badge badge-amber", hard: "badge badge-red" };
const typeBadgeClass = { text: "badge badge-blue", mcq: "badge badge-amber", coding: "badge badge-green" };

function CandidateSubmissionsPage() {
  const { interviewId } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    interview_title: "",
    domain_name: "",
    total_score: 0,
    average_score: 0,
    result_status: "fail",
  });

  useEffect(() => {
    const loadSubmissions = async () => {
      try {
        setLoading(true);
        const data = await candidateApi.getSubmissions(interviewId).catch(() =>
          candidateApi.candidateSubmissions(interviewId)
        );
        const list = Array.isArray(data?.submissions) ? data.submissions : Array.isArray(data) ? data : [];
        setItems(list);

        const top = list[0] || {};
        const totalScoreFromRows = list.reduce((sum, row) => sum + Number(row.score_earned ?? row.ai_score ?? 0), 0);
        const avg = list.length ? (totalScoreFromRows / list.length).toFixed(2) : 0;
        setSummary({
          interview_title: data?.interview_title || top.interview_title || `Interview #${interviewId}`,
          domain_name: data?.domain_name || top.domain_name || "-",
          total_score: Number(data?.total_score ?? top.total_score ?? totalScoreFromRows ?? 0),
          average_score: Number(data?.average_score ?? top.average_score ?? avg ?? 0),
          result_status: String(data?.result_status || top.result_status || "fail").toLowerCase(),
        });
      } catch (error) {
        toast.error(error.message || "Failed to load submissions");
      } finally {
        setLoading(false);
      }
    };
    loadSubmissions();
  }, [interviewId]);

  const normalized = useMemo(() => {
    return items.map((row, idx) => {
      const difficulty = String(row.difficulty || "medium").toLowerCase();
      const maxScore = difficultyToMax[difficulty] || 10;
      const similarityRaw = Number(row.similarity_score ?? row.similarity ?? 0);
      const similarityPercent = similarityRaw <= 1 ? Math.round(similarityRaw * 100) : Math.round(similarityRaw);
      const scoreEarned = Number(row.score_earned ?? row.ai_score ?? 0);
      return {
        id: row.id || row.answer_id || idx,
        question_text: row.question_text || `Question ${idx + 1}`,
        question_type: row.question_type || "text",
        difficulty,
        maxScore,
        answer: row.answer_text || row.selected_option || "No answer provided",
        scoreEarned,
        similarityPercent: Number.isFinite(similarityPercent) ? Math.max(0, Math.min(100, similarityPercent)) : 0,
        feedback: row.ai_feedback || row.feedback || null,
        word_count: row.word_count || null,
      };
    });
  }, [items]);

  if (loading) {
    return (
      <div className="page-card">
        <p className="text-sm text-[var(--text-secondary)]">Loading submissions...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button type="button" className="btn-ghost" onClick={() => navigate("/candidate/results")}>
          ← Back
        </button>
      </div>

      <section className="page-card">
        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">{summary.interview_title}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
            <p className="text-xs text-[var(--text-muted)]">Interview</p>
            <p className="mt-1 text-sm text-[var(--text-primary)]">{summary.interview_title}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
            <p className="text-xs text-[var(--text-muted)]">Domain</p>
            <p className="mt-1 text-sm text-[var(--text-primary)]">{summary.domain_name || "-"}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
            <p className="text-xs text-[var(--text-muted)]">Total Score</p>
            <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{summary.total_score}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
            <p className="text-xs text-[var(--text-muted)]">Avg Score</p>
            <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{summary.average_score}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
            <p className="text-xs text-[var(--text-muted)]">Status</p>
            <span className={summary.result_status === "pass" ? "badge badge-green mt-1" : "badge badge-red mt-1"}>
              {summary.result_status}
            </span>
          </div>
        </div>
      </section>

      <div className="space-y-4">
        {normalized.map((row, idx) => (
          <section key={row.id} className="page-card">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">Question {idx + 1}</p>
              <span className={typeBadgeClass[row.question_type] || "badge badge-slate"}>{row.question_type}</span>
              <span className={difficultyBadgeClass[row.difficulty] || "badge badge-slate"}>{row.difficulty}</span>
              <span className="badge badge-slate">Max {row.maxScore}</span>
            </div>

            <p className="mt-3 text-sm leading-6 text-[var(--text-primary)]">{row.question_text}</p>

            <div className="mt-4 rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
              <p className="text-xs text-[var(--text-muted)]">Candidate Answer</p>
              <p className={`mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)] ${row.question_type === "coding" ? "font-mono" : ""}`}>
                {row.answer}
              </p>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Score Earned</p>
                <p className="mt-2 font-mono text-emerald-400">{row.scoreEarned} / {row.maxScore} pts</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Similarity Score</p>
                <div className="mt-2 h-2 rounded-full bg-black/30">
                  <div
                    className={`h-2 rounded-full ${
                      row.similarityPercent > 70
                        ? "bg-emerald-500"
                        : row.similarityPercent >= 40
                        ? "bg-amber-500"
                        : "bg-red-500"
                    }`}
                    style={{ width: `${row.similarityPercent}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{row.similarityPercent}%</p>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
              <p className="text-xs text-[var(--text-muted)]">AI Feedback</p>
              {row.feedback ? (
                <p className="mt-2 text-sm italic text-slate-400">{row.feedback}</p>
              ) : (
                <p className="mt-2 text-sm italic text-[var(--text-muted)]">Pending AI evaluation...</p>
              )}
            </div>

            {row.question_type === "text" && row.word_count && (
              <div className="mt-3 rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Speech Analysis</p>
                <div className="mt-2 flex gap-4 text-sm">
                  <span className="text-[var(--text-secondary)]">
                    Words: <strong className="text-[var(--text-primary)]">{row.word_count}</strong>
                  </span>
                </div>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

export default CandidateSubmissionsPage;
