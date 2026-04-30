import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { candidateApi } from "../../services/api";

function formatTime(seconds) {
  if (!seconds || seconds < 0) return "00:00:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function CandidateResultsPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [results, setResults] = useState([]);

  useEffect(() => {
    const loadResults = async () => {
      try {
        setLoading(true);
        const data = await candidateApi.getResults();
        const list = Array.isArray(data?.results)
          ? data.results
          : Array.isArray(data?.data?.results)
          ? data.data.results
          : Array.isArray(data)
          ? data
          : [];
        setResults(list);
      } catch (error) {
        toast.error(error.message || "Failed to load results");
      } finally {
        setLoading(false);
      }
    };
    loadResults();
  }, []);

  const sortedResults = useMemo(() => {
    return [...results].sort((a, b) => {
      const da = new Date(a.created_at || a.completed_at || 0).getTime();
      const db = new Date(b.created_at || b.completed_at || 0).getTime();
      return db - da;
    });
  }, [results]);

  if (loading) {
    return (
      <div className="page-card space-y-3">
        <div className="h-6 w-40 animate-pulse rounded bg-white/10" />
        <div className="space-y-2">
          <div className="h-10 animate-pulse rounded bg-white/5" />
          <div className="h-10 animate-pulse rounded bg-white/5" />
          <div className="h-10 animate-pulse rounded bg-white/5" />
        </div>
      </div>
    );
  }

  if (sortedResults.length === 0) {
    return (
      <div className="page-card text-center">
        <p className="text-[var(--text-primary)]">No interviews completed yet.</p>
        <button
          type="button"
          className="mt-3 text-sm text-blue-400 hover:text-blue-300"
          onClick={() => navigate("/candidate/interviews")}
        >
          Browse Interviews →
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Results</h2>

      <div className="page-card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-[var(--text-muted)]">
              <th className="pb-3 font-medium">Interview</th>
              <th className="pb-3 font-medium">Domain</th>
              <th className="pb-3 font-medium">Total Score</th>
              <th className="pb-3 font-medium">Avg Score</th>
              <th className="pb-3 font-medium">Pass/Fail</th>
              <th className="pb-3 font-medium">Date</th>
              <th className="pb-3 font-medium">Time Taken</th>
            </tr>
          </thead>
          <tbody>
            {sortedResults.map((row, idx) => (
              <tr
                key={row.id || idx}
                className="table-row cursor-pointer"
                onClick={() => navigate(`/candidate/submissions/${row.interview_id}`)}
              >
                <td className="py-3 text-[var(--text-primary)]">
                  {row.interview_title || row.title || row.interview_name || `Interview #${row.interview_id || "-"}`}
                </td>
                <td className="py-3 text-[var(--text-secondary)]">{row.domain_name || "-"}</td>
                <td className="py-3 text-[var(--text-secondary)]">{row.total_score ?? "-"}</td>
                <td className="py-3 text-[var(--text-secondary)]">{row.average_score ?? row.avg_score ?? "-"}</td>
                <td className="py-3">
                  <span className={String(row.result_status || "").toLowerCase() === "pass" ? "badge badge-green" : "badge badge-red"}>
                    {row.result_status || "-"}
                  </span>
                </td>
                <td className="py-3 text-[var(--text-secondary)]">
                  {row.completed_at || row.created_at
                    ? new Date(row.completed_at || row.created_at).toLocaleDateString()
                    : "-"}
                </td>
                <td className="py-3 text-[var(--text-secondary)]">
                  {row.time_taken_seconds ? formatTime(row.time_taken_seconds) : "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default CandidateResultsPage;
