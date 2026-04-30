import { useEffect, useState } from "react";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import { adminApi } from "../../services/api";
import ConfirmDialog from "../../components/ConfirmDialog";

function ResultsSubmissionsPage() {
  const [results, setResults] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [interviewFilter, setInterviewFilter] = useState("");
  const [candidateFilter, setCandidateFilter] = useState("");
  const [confirmResult, setConfirmResult] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadInterviews = async () => {
    const res = await adminApi.getInterviews({ page: 1, limit: 100 });
    const payload = res?.data?.data || {};
    setInterviews(payload.interviews || []);
  };

  const loadResults = async (targetPage = page, interviewId = interviewFilter) => {
    try {
      setLoading(true);
      const params = { page: targetPage, limit: 20 };
      if (interviewId) params.interview_id = Number(interviewId);
      const res = await adminApi.getResults(params);
      const payload = res?.data?.data || {};
      setResults(payload.results || payload.items || []);
      setPage(payload.page || targetPage);
      setTotalPages(payload.total_pages || 1);
    } catch (error) {
      toast.error(error.message || "Failed to load results");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        await Promise.all([loadInterviews(), loadResults(1, "")]);
      } catch (error) {
        toast.error(error.message || "Failed to load data");
      }
    })();
  }, []);

  const deleteResult = async () => {
    if (!confirmResult) return;
    try {
      setActionLoading(true);
      await adminApi.deleteResult(confirmResult.id);
      toast.success("Result deleted");
      setConfirmResult(null);
      await loadResults(page, interviewFilter);
    } catch (error) {
      toast.error(error.message || "Failed to delete result");
    } finally {
      setActionLoading(false);
    }
  };

  const visibleResults = results.filter((row) => {
    if (!candidateFilter) return true;
    const value = String(candidateFilter).toLowerCase();
    return (
      String(row.user_name || row.candidate_name || "").toLowerCase().includes(value) ||
      String(row.user_email || row.email || "").toLowerCase().includes(value)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Results</h2>
      </div>

      <div className="page-card">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            className="input-field w-72"
            value={interviewFilter}
            onChange={async (e) => {
              setInterviewFilter(e.target.value);
              await loadResults(1, e.target.value);
            }}
          >
            <option value="">All interviews</option>
            {interviews.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
          {candidateFilter && (
            <button type="button" className="btn-ghost" onClick={() => setCandidateFilter("")}>
              <X size={14} />
              Clear candidate filter
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-[var(--text-muted)]">
                <th className="pb-3 font-medium">Candidate</th>
                <th className="pb-3 font-medium">Email</th>
                <th className="pb-3 font-medium">Interview</th>
                <th className="pb-3 font-medium">Total Score</th>
                <th className="pb-3 font-medium">Avg Score</th>
                <th className="pb-3 font-medium">Pass/Fail</th>
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 text-right font-medium">Delete</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="py-8 text-center text-[var(--text-secondary)]">Loading results...</td></tr>
              ) : visibleResults.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-[var(--text-secondary)]">No results found.</td></tr>
              ) : (
                visibleResults.map((r) => (
                  <tr key={r.id} className="table-row">
                    <td className="py-3">
                      <button
                        type="button"
                        className="text-left text-blue-400 hover:text-blue-300"
                        onClick={() => setCandidateFilter(r.user_name || r.candidate_name || "")}
                      >
                        {r.user_name || r.candidate_name || "-"}
                      </button>
                    </td>
                    <td className="py-3 text-[var(--text-secondary)]">{r.user_email || r.email || "-"}</td>
                    <td className="py-3 text-[var(--text-secondary)]">{r.interview_title || "-"}</td>
                    <td className="py-3 text-[var(--text-secondary)]">{r.total_score ?? "-"}</td>
                    <td className="py-3 text-[var(--text-secondary)]">{r.average_score ?? r.avg_score ?? "-"}</td>
                    <td className="py-3">
                      <span className={String(r.result_status || "").toLowerCase() === "pass" ? "badge badge-green" : "badge badge-red"}>
                        {r.result_status || "-"}
                      </span>
                    </td>
                    <td className="py-3 text-[var(--text-secondary)]">
                      {r.completed_at ? new Date(r.completed_at).toLocaleDateString() : "-"}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        className="inline-flex items-center rounded-lg border border-red-400/30 px-2 py-2 text-red-400 transition-colors hover:bg-red-500/10"
                        onClick={() => setConfirmResult(r)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-4">
          <button className="btn-ghost" onClick={() => loadResults(page - 1, interviewFilter)} disabled={page <= 1 || loading} type="button">
            Prev
          </button>
          <p className="text-sm text-[var(--text-secondary)]">Page {page} of {totalPages}</p>
          <button className="btn-ghost" onClick={() => loadResults(page + 1, interviewFilter)} disabled={page >= totalPages || loading} type="button">
            Next
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmResult}
        title="Delete result?"
        message="This result record will be permanently removed."
        confirmText="Delete"
        danger
        loading={actionLoading}
        onCancel={() => setConfirmResult(null)}
        onConfirm={deleteResult}
      />
    </div>
  );
}

export default ResultsSubmissionsPage;
