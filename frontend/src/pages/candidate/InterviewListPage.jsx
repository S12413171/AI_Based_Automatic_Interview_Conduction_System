import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { candidateApi } from "../../services/api";
import { useNavigate } from "react-router-dom";

function InterviewListPage() {
  const [interviews, setInterviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDomain, setSelectedDomain] = useState("all");
  const navigate = useNavigate();

  const loadInterviews = async () => {
    try {
      setLoading(true);
      const data = await candidateApi.getInterviews({ page: 1, per_page: 50 });
      setInterviews(data?.interviews || []);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInterviews();
  }, []);

  const handleRegister = async (id) => {
    try {
      await candidateApi.registerInterview({ interview_id: id });
      toast.success("Registered successfully!");
      setInterviews((prev) =>
        prev.map((interview) =>
          interview.id === id
            ? { ...interview, is_registered: true }
            : interview
        )
      );
    } catch (error) {
      toast.error(error.message);
    }
  };

  const handleStart = async (id) => {
    try {
      await candidateApi.startInterview({ interview_id: Number(id) });
      navigate(`/candidate/session/${id}`);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const canStartNow = (interview) => {
    if (!interview?.is_registered) return false;
    const status = String(interview.status || "").toLowerCase();
    return status === "scheduled" || status === "active";
  };

  const domainOptions = useMemo(() => {
    const unique = new Set(
      interviews.map((interview) => interview.domain_name || "General")
    );
    return ["all", ...Array.from(unique)];
  }, [interviews]);

  const filteredInterviews = useMemo(() => {
    if (selectedDomain === "all") return interviews;
    return interviews.filter(
      (interview) => (interview.domain_name || "General") === selectedDomain
    );
  }, [interviews, selectedDomain]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Available Interviews</h2>
        <select
          className="input-field w-auto min-w-[180px]"
          value={selectedDomain}
          onChange={(e) => setSelectedDomain(e.target.value)}
        >
          {domainOptions.map((domain) => (
            <option key={domain} value={domain}>
              {domain === "all" ? "All Domains" : domain}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex h-32 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent"></div>
        </div>
      ) : filteredInterviews.length === 0 ? (
        <div className="page-card flex h-32 items-center justify-center text-[var(--text-secondary)]">
          No interviews available at the moment.
        </div>
      ) : (
        <div className="page-card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-[var(--text-muted)]">
                <th className="pb-3 font-medium">Title</th>
                <th className="pb-3 font-medium">Domain</th>
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 font-medium">Time</th>
                <th className="pb-3 font-medium">Duration</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredInterviews.map((interview) => (
                <tr key={interview.id} className="table-row">
                  <td className="py-3 text-[var(--text-primary)]">{interview.title}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{interview.domain_name || "General"}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{interview.interview_date || "-"}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{interview.start_time || "-"} - {interview.end_time || "-"}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{interview.duration_minutes || 60} min</td>
                  <td className="py-3">
                    <span
                      className={
                        String(interview.status || "").toLowerCase() === "completed"
                          ? "badge badge-green"
                          : "badge badge-blue"
                      }
                    >
                      {interview.status || "scheduled"}
                    </span>
                  </td>
                  <td className="py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        className="btn-ghost"
                        type="button"
                        onClick={() => navigate(`/candidate/interviews/${interview.id}`)}
                      >
                        View Details
                      </button>
                      {String(interview.status || "").toLowerCase() === "completed" ? (
                        <button
                          className="btn-ghost"
                          type="button"
                          onClick={() => navigate(`/candidate/submissions/${interview.id}`)}
                        >
                          View Results
                        </button>
                      ) : interview.is_registered ? (
                        <button
                          className="btn-primary"
                          type="button"
                          onClick={() => handleStart(interview.id)}
                          disabled={!canStartNow(interview)}
                        >
                          Start
                        </button>
                      ) : (
                        <button className="btn-primary" type="button" onClick={() => handleRegister(interview.id)}>
                          Register
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default InterviewListPage;
