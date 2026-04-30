import { useEffect, useState } from "react";
import { Edit2, Eye, ListChecks, Plus, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { adminApi } from "../../services/api";
import ConfirmDialog from "../../components/ConfirmDialog";

const initialForm = {
  title: "",
  domain_id: "",
  interview_date: "",
  start_time: "",
  end_time: "",
  duration_minutes: 60,
  total_questions: 5,
};

function InterviewManagementPage() {
  const [domains, setDomains] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(initialForm);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [currentInterview, setCurrentInterview] = useState(null);
  const [assignModal, setAssignModal] = useState({ open: false, interview: null });
  const [questions, setQuestions] = useState([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState([]);
  const [submissionModal, setSubmissionModal] = useState({ open: false, interview: null, data: [], loading: false });
  const [confirmInterview, setConfirmInterview] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [actionLoading, setActionLoading] = useState(false);

  const loadDomains = async () => {
    const res = await adminApi.getDomains();
    const payload = res?.data;
    const list = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.domains)
          ? payload.domains
          : [];
    setDomains(list);
  };

  const loadInterviews = async (targetPage = page) => {
    setLoading(true);
    try {
      const res = await adminApi.getInterviews({ page: targetPage, limit: 20 });
      const payload = res?.data?.data || {};
      setInterviews(payload.interviews || payload.items || []);
      setPage(payload.page || targetPage);
      setTotalPages(payload.total_pages || 1);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        await loadDomains();
        await loadInterviews(1);
      } catch (error) {
        toast.error(error.message || "Failed to load interviews");
      }
    })();
  }, []);

  const openCreateModal = () => {
    setIsEditMode(false);
    setCurrentInterview(null);
    setForm(initialForm);
    setIsModalOpen(true);
  };

  const openEditModal = (item) => {
    setIsEditMode(true);
    setCurrentInterview(item);
    setForm({
      title: item.title || "",
      domain_id: String(item.domain_id || ""),
      interview_date: (item.interview_date || "").slice(0, 10),
      start_time: String(item.start_time || "").slice(0, 5),
      end_time: String(item.end_time || "").slice(0, 5),
      duration_minutes: item.duration_minutes || 60,
      total_questions: item.total_questions || 5,
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setForm(initialForm);
  };

  const saveInterview = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      const payload = {
        ...form,
        domain_id: Number(form.domain_id),
        duration_minutes: Number(form.duration_minutes),
        total_questions: Number(form.total_questions),
        start_time: form.start_time?.length === 5 ? `${form.start_time}:00` : form.start_time,
        end_time: form.end_time?.length === 5 ? `${form.end_time}:00` : form.end_time,
      };
      if (isEditMode && currentInterview?.id) {
        await adminApi.updateInterview(currentInterview.id, payload);
        toast.success("Interview updated");
      } else {
        await adminApi.createInterview(payload);
        toast.success("Interview created");
      }
      closeModal();
      await loadInterviews(page);
    } catch (error) {
      toast.error(error.message || "Failed to save interview");
    } finally {
      setActionLoading(false);
    }
  };

  const openAssignModal = async (interview) => {
    try {
      setAssignModal({ open: true, interview });
      const res = await adminApi.getQuestions({ domain_id: interview.domain_id });
      const payload = res?.data;
      const all = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.questions) ? payload.questions : [];
      setQuestions(all);
      const details = await adminApi.getInterview(interview.id);
      const detailData = details?.data?.data || {};
      const assigned = detailData.questions || detailData.assigned_questions || [];
      setSelectedQuestionIds(assigned.map((q) => Number(q.id || q.question_id)).filter(Boolean));
    } catch (error) {
      toast.error(error.message || "Failed to load assignment data");
    }
  };

  const toggleQuestion = (qid) => {
    setSelectedQuestionIds((prev) =>
      prev.includes(qid) ? prev.filter((id) => id !== qid) : [...prev, qid]
    );
  };

  const saveAssignments = async () => {
    if (!assignModal.interview) return;
    try {
      setActionLoading(true);
      await adminApi.assignQuestions({
        interview_id: Number(assignModal.interview.id),
        question_ids: selectedQuestionIds,
      });
      toast.success("Assignments saved");
      setAssignModal({ open: false, interview: null });
    } catch (error) {
      toast.error(error.message || "Failed to save assignments");
    } finally {
      setActionLoading(false);
    }
  };

  const openSubmissions = async (interview) => {
    setSubmissionModal({ open: true, interview, data: [], loading: true });
    try {
      const res = await adminApi.getInterviewSubmissions(interview.id);
      const payload = res?.data?.data || {};
      setSubmissionModal({ open: true, interview, data: payload.submissions || [], loading: false });
    } catch (error) {
      toast.error(error.message || "Failed to load submissions");
      setSubmissionModal({ open: true, interview, data: [], loading: false });
    }
  };

  const deleteInterview = async () => {
    if (!confirmInterview) return;
    try {
      setActionLoading(true);
      await adminApi.deleteInterview(confirmInterview.id);
      toast.success("Interview deleted");
      setConfirmInterview(null);
      await loadInterviews(page);
    } catch (error) {
      toast.error(error.message || "Failed to delete interview");
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Interviews</h2>
        <button className="btn-primary" type="button" onClick={openCreateModal}>
          <Plus size={16} />
          Create Interview
        </button>
      </div>

      <div className="page-card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-[var(--text-muted)]">
              <th className="pb-3 font-medium">Title</th>
              <th className="pb-3 font-medium">Domain</th>
              <th className="pb-3 font-medium">Date</th>
              <th className="pb-3 font-medium">Time</th>
              <th className="pb-3 font-medium">Duration</th>
              <th className="pb-3 font-medium">Questions</th>
              <th className="pb-3 font-medium">Status</th>
              <th className="pb-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-[var(--text-secondary)]">Loading interviews...</td>
              </tr>
            ) : interviews.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-[var(--text-secondary)]">No interviews found.</td>
              </tr>
            ) : (
              interviews.map((item) => (
                <tr key={item.id} className="table-row">
                  <td className="py-3 text-[var(--text-primary)]">{item.title}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{item.domain_name || "-"}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{item.interview_date || "-"}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{item.start_time} - {item.end_time}</td>
                  <td className="py-3 text-[var(--text-secondary)]">{item.duration_minutes} min</td>
                  <td className="py-3 text-[var(--text-secondary)]">{item.total_questions ?? "-"}</td>
                  <td className="py-3">
                    <span className={item.status === "completed" ? "badge badge-green" : "badge badge-blue"}>
                      {item.status || "scheduled"}
                    </span>
                  </td>
                  <td className="py-3">
                    <div className="flex justify-end gap-2">
                      <button className="btn-ghost px-2" type="button" onClick={() => openEditModal(item)} title="Edit"><Edit2 size={15} /></button>
                      <button className="btn-ghost px-2" type="button" onClick={() => openAssignModal(item)} title="Assign Questions"><ListChecks size={15} /></button>
                      <button className="btn-ghost px-2" type="button" onClick={() => openSubmissions(item)} title="View Submissions"><Eye size={15} /></button>
                      <button
                        className="inline-flex items-center rounded-lg border border-red-400/30 px-2 py-2 text-red-400 transition-colors hover:bg-red-500/10"
                        type="button"
                        onClick={() => setConfirmInterview(item)}
                        title="Delete"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-4">
          <button className="btn-ghost" onClick={() => loadInterviews(page - 1)} disabled={page <= 1 || loading} type="button">Prev</button>
          <p className="text-sm text-[var(--text-secondary)]">Page {page} of {totalPages}</p>
          <button className="btn-ghost" onClick={() => loadInterviews(page + 1)} disabled={page >= totalPages || loading} type="button">Next</button>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                {isEditMode ? "Edit Interview" : "Create Interview"}
              </h3>
              <button className="btn-ghost px-2" type="button" onClick={closeModal}><X size={16} /></button>
            </div>
            <form className="grid gap-3 p-5 md:grid-cols-2" onSubmit={saveInterview}>
              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Title</label>
                <input className="input-field" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Domain</label>
                <select className="input-field" value={form.domain_id} onChange={(e) => setForm((p) => ({ ...p, domain_id: e.target.value }))} required>
                  <option value="">Select domain</option>
                  {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Interview Date</label>
                <input className="input-field" type="date" value={form.interview_date} onChange={(e) => setForm((p) => ({ ...p, interview_date: e.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Start Time</label>
                <input className="input-field" type="time" value={form.start_time} onChange={(e) => setForm((p) => ({ ...p, start_time: e.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">End Time</label>
                <input className="input-field" type="time" value={form.end_time} onChange={(e) => setForm((p) => ({ ...p, end_time: e.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Duration (minutes)</label>
                <input className="input-field" type="number" min="1" value={form.duration_minutes} onChange={(e) => setForm((p) => ({ ...p, duration_minutes: e.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Total Questions</label>
                <input className="input-field" type="number" min="1" value={form.total_questions} onChange={(e) => setForm((p) => ({ ...p, total_questions: e.target.value }))} required />
              </div>
              <div className="md:col-span-2 flex justify-end gap-2 pt-2">
                <button className="btn-ghost" type="button" onClick={closeModal}>Cancel</button>
                <button className="btn-primary" type="submit" disabled={actionLoading}>
                  {actionLoading ? "Saving..." : isEditMode ? "Update Interview" : "Create Interview"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {assignModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Assign Questions</h3>
              <button className="btn-ghost px-2" type="button" onClick={() => setAssignModal({ open: false, interview: null })}><X size={16} /></button>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-sm text-[var(--text-secondary)]">
                {assignModal.interview?.title} ({assignModal.interview?.domain_name || "Selected domain"})
              </p>
              <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-white/10 p-3">
                {questions.map((q) => (
                  <label key={q.id} className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
                    <input type="checkbox" checked={selectedQuestionIds.includes(Number(q.id))} onChange={() => toggleQuestion(Number(q.id))} />
                    <span>{q.question_text}</span>
                  </label>
                ))}
                {questions.length === 0 && (
                  <p className="text-sm text-[var(--text-muted)]">No questions found for this domain.</p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button className="btn-ghost" type="button" onClick={() => setAssignModal({ open: false, interview: null })}>Cancel</button>
                <button className="btn-primary" type="button" onClick={saveAssignments} disabled={actionLoading}>
                  {actionLoading ? "Saving..." : "Save Assignments"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {submissionModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-xl border border-white/10 bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Interview Submissions</h3>
              <button className="btn-ghost px-2" type="button" onClick={() => setSubmissionModal({ open: false, interview: null, data: [], loading: false })}><X size={16} /></button>
            </div>
            <div className="p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-[var(--text-muted)]">
                      <th className="pb-3 font-medium">Candidate</th>
                      <th className="pb-3 font-medium">Score</th>
                      <th className="pb-3 font-medium">Pass/Fail</th>
                      <th className="pb-3 font-medium">Completed at</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submissionModal.loading ? (
                      <tr><td colSpan={4} className="py-6 text-center text-[var(--text-secondary)]">Loading submissions...</td></tr>
                    ) : submissionModal.data.length === 0 ? (
                      <tr><td colSpan={4} className="py-6 text-center text-[var(--text-secondary)]">No submissions found.</td></tr>
                    ) : (
                      submissionModal.data.map((row, idx) => (
                        <tr key={`${row.user_id}-${idx}`} className="table-row">
                          <td className="py-3 text-[var(--text-primary)]">{row.user_name || row.candidate_name || `User ${row.user_id || "-"}`}</td>
                          <td className="py-3 text-[var(--text-secondary)]">{row.total_score ?? row.score ?? "-"}</td>
                          <td className="py-3">
                            <span className={String(row.result_status || "").toLowerCase() === "pass" ? "badge badge-green" : "badge badge-red"}>
                              {row.result_status || "-"}
                            </span>
                          </td>
                          <td className="py-3 text-[var(--text-secondary)]">{row.completed_at || row.created_at || "-"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmInterview}
        title="Delete interview?"
        message={`This will permanently delete "${confirmInterview?.title || "this interview"}".`}
        confirmText="Delete"
        danger
        loading={actionLoading}
        onCancel={() => setConfirmInterview(null)}
        onConfirm={deleteInterview}
      />
    </div>
  );
}

export default InterviewManagementPage;
