import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { adminApi } from "../../services/api";

const eventBadgeClass = {
  tab_switch: "badge badge-amber",
  copy_paste: "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset bg-amber-600/15 text-amber-300 ring-amber-600/30",
  window_blur: "badge badge-slate",
  fullscreen_exit: "badge badge-red",
  camera_disabled: "badge badge-red",
};

function CheatingLogsPage() {
  const [filters, setFilters] = useState({ user_id: "", interview_id: "", event_type: "" });
  const [interviews, setInterviews] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await adminApi.getInterviews({ page: 1, limit: 100 });
        const payload = res?.data?.data || {};
        setInterviews(payload.interviews || []);
      } catch (error) {
        toast.error(error.message || "Failed to load interviews");
      }
    })();
  }, []);

  const loadLogs = async () => {
    try {
      setLoading(true);
      const params = {};
      if (filters.user_id) params.user_id = Number(filters.user_id);
      if (filters.interview_id) params.interview_id = Number(filters.interview_id);
      if (filters.event_type) params.event_type = filters.event_type;
      const res = await adminApi.getCheatingLogs(params);
      const payload = res?.data?.data || {};
      setLogs(payload.logs || payload.items || []);
    } catch (error) {
      toast.error(error.message || "Failed to fetch cheating logs");
    } finally {
      setLoading(false);
    }
  };

  const grouped = useMemo(() => {
    const map = new Map();
    logs.forEach((item) => {
      const key = item.user_id || item.email || item.candidate_name || "unknown";
      const prev = map.get(key) || {
        user_id: item.user_id,
        candidate_name: item.candidate_name || item.user_name || "Unknown",
        email: item.email || item.user_email || "-",
        count: 0,
      };
      prev.count += 1;
      map.set(key, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [logs]);

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Cheating Logs</h2>

      <div className="page-card">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            className="input-field w-72"
            value={filters.interview_id}
            onChange={(e) => setFilters((p) => ({ ...p, interview_id: e.target.value }))}
          >
            <option value="">All interviews</option>
            {interviews.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
          <input
            className="input-field w-44"
            placeholder="User ID"
            value={filters.user_id}
            onChange={(e) => setFilters((p) => ({ ...p, user_id: e.target.value }))}
          />
          <select
            className="input-field w-52"
            value={filters.event_type}
            onChange={(e) => setFilters((p) => ({ ...p, event_type: e.target.value }))}
          >
            <option value="">All event types</option>
            <option value="tab_switch">tab_switch</option>
            <option value="copy_paste">copy_paste</option>
            <option value="window_blur">window_blur</option>
            <option value="fullscreen_exit">fullscreen_exit</option>
            <option value="camera_disabled">camera_disabled</option>
          </select>
          <button className="btn-primary" onClick={loadLogs} type="button">Filter</button>
        </div>

        <div className="mb-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-[var(--text-muted)]">
                <th className="pb-3 font-medium">Candidate</th>
                <th className="pb-3 font-medium">Email</th>
                <th className="pb-3 font-medium">Violations</th>
              </tr>
            </thead>
            <tbody>
              {grouped.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-5 text-center text-[var(--text-secondary)]">
                    No grouped violations yet.
                  </td>
                </tr>
              ) : (
                grouped.map((item, idx) => (
                  <tr key={`${item.user_id}-${idx}`} className="table-row">
                    <td className="py-3 text-[var(--text-primary)]">{item.candidate_name}</td>
                    <td className="py-3 text-[var(--text-secondary)]">{item.email}</td>
                    <td className="py-3"><span className="badge badge-red">{item.count}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-[var(--text-muted)]">
                <th className="pb-3 font-medium">Candidate</th>
                <th className="pb-3 font-medium">Email</th>
                <th className="pb-3 font-medium">Interview</th>
                <th className="pb-3 font-medium">Event Type</th>
                <th className="pb-3 font-medium">Details</th>
                <th className="pb-3 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="py-8 text-center text-[var(--text-secondary)]">Loading logs...</td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-[var(--text-secondary)]">No cheating logs found.</td></tr>
              ) : (
                logs.map((log, idx) => (
                  <tr key={`${log.id || idx}`} className="table-row">
                    <td className="py-3 text-[var(--text-primary)]">{log.candidate_name || log.user_name || `User ${log.user_id || "-"}`}</td>
                    <td className="py-3 text-[var(--text-secondary)]">{log.email || log.user_email || "-"}</td>
                    <td className="py-3 text-[var(--text-secondary)]">{log.interview_title || `#${log.interview_id || "-"}`}</td>
                    <td className="py-3">
                      <span className={eventBadgeClass[log.event_type] || "badge badge-slate"}>
                        {log.event_type || "-"}
                      </span>
                    </td>
                    <td className="py-3 text-[var(--text-secondary)]">{log.details || "-"}</td>
                    <td className="py-3 text-[var(--text-secondary)]">
                      {log.created_at ? new Date(log.created_at).toLocaleString() : "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default CheatingLogsPage;
