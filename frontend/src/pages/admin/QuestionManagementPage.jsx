import { useEffect, useMemo, useState } from "react";
import { Edit2, Plus, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { adminApi } from "../../services/api";
import ConfirmDialog from "../../components/ConfirmDialog";

const initialForm = {
  question_text: "",
  domain_id: "",
  question_type: "text",
  difficulty: "easy",
  keywords: "",
  correct_answer: "",
  option_a: "",
  option_b: "",
  option_c: "",
  option_d: "",
  correct_option: "A",
  code_snippet: "",
  expected_output: "",
};

const typeBadgeClass = {
  text: "badge badge-blue",
  mcq: "badge badge-amber",
  coding: "badge badge-green",
};

const difficultyBadgeClass = {
  easy: "badge badge-green",
  medium: "badge badge-amber",
  hard: "badge badge-red",
};

function QuestionManagementPage() {
  const [domains, setDomains] = useState([]);
  const [domainId, setDomainId] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [currentQuestionId, setCurrentQuestionId] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [confirmQuestion, setConfirmQuestion] = useState(null);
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

  const loadQuestions = async (did) => {
    setLoading(true);
    try {
      const res = await adminApi.getQuestions(did ? { domain_id: Number(did) } : {});
      const payload = res?.data;
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.questions)
            ? payload.questions
            : [];
      setQuestions(list);
    } finally {
      setLoading(false);
    }
  };

  const filteredQuestions = useMemo(() => {
    return questions.filter((item) => (typeFilter === "all" ? true : item.question_type === typeFilter));
  }, [questions, typeFilter]);

  useEffect(() => {
    (async () => {
      try {
        await loadDomains();
        await loadQuestions();
      } catch (error) {
        toast.error(error.message);
      }
    })();
  }, []);

  const openCreateModal = () => {
    setIsEditMode(false);
    setCurrentQuestionId(null);
    setForm(initialForm);
    setIsModalOpen(true);
  };

  const openEditModal = (question) => {
    setIsEditMode(true);
    setCurrentQuestionId(question.id);
    setForm({
      question_text: question.question_text || "",
      domain_id: String(question.domain_id || ""),
      question_type: question.question_type || "text",
      difficulty: question.difficulty || "easy",
      keywords: question.keywords || "",
      correct_answer: question.correct_answer || "",
      option_a: question.option_a || "",
      option_b: question.option_b || "",
      option_c: question.option_c || "",
      option_d: question.option_d || "",
      correct_option: question.correct_option || "A",
      code_snippet: question.code_snippet || "",
      expected_output: question.expected_output || "",
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setForm(initialForm);
  };

  const buildPayload = () => {
    const payload = {
      question_text: form.question_text.trim(),
      domain_id: Number(form.domain_id),
      question_type: form.question_type,
      difficulty: form.difficulty,
    };
    if (form.question_type === "text") {
      payload.keywords = form.keywords;
      payload.correct_answer = form.correct_answer;
    }
    if (form.question_type === "mcq") {
      payload.option_a = form.option_a;
      payload.option_b = form.option_b;
      payload.option_c = form.option_c;
      payload.option_d = form.option_d;
      payload.correct_option = form.correct_option;
    }
    if (form.question_type === "coding") {
      payload.code_snippet = form.code_snippet;
      payload.expected_output = form.expected_output;
    }
    return payload;
  };

  const submitQuestion = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      const payload = buildPayload();
      if (isEditMode) {
        await adminApi.updateQuestion(currentQuestionId, payload);
        toast.success("Question updated");
      } else {
        await adminApi.createQuestion(payload);
        toast.success("Question created");
      }
      closeModal();
      await loadQuestions(domainId);
    } catch (error) {
      toast.error(error.message || "Failed to save question");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmQuestion) return;
    try {
      setActionLoading(true);
      await adminApi.deleteQuestion(confirmQuestion.id);
      toast.success("Question deleted");
      setConfirmQuestion(null);
      await loadQuestions(domainId);
    } catch (error) {
      toast.error(error.message || "Failed to delete question");
    } finally {
      setActionLoading(false);
    }
  };

  const truncate = (text, max = 60) => {
    const value = String(text || "");
    return value.length > max ? `${value.slice(0, max)}...` : value;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Questions</h2>
        <button className="btn-primary" onClick={openCreateModal} type="button">
          <Plus size={16} />
          Add Question
        </button>
      </div>

      <div className="page-card">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            className="input-field w-56"
            value={domainId}
            onChange={async (e) => {
              setDomainId(e.target.value);
              await loadQuestions(e.target.value);
            }}
          >
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select className="input-field w-48" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">All Types</option>
            <option value="text">Text</option>
            <option value="mcq">MCQ</option>
            <option value="coding">Coding</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-[var(--text-muted)]">
                <th className="pb-3 font-medium">#</th>
                <th className="pb-3 font-medium">Question</th>
                <th className="pb-3 font-medium">Type</th>
                <th className="pb-3 font-medium">Difficulty</th>
                <th className="pb-3 font-medium">Domain</th>
                <th className="pb-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--text-secondary)]">Loading questions...</td>
                </tr>
              ) : filteredQuestions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--text-secondary)]">No questions found.</td>
                </tr>
              ) : (
                filteredQuestions.map((q, index) => (
                  <tr key={q.id} className="table-row">
                    <td className="py-3 text-[var(--text-secondary)]">{index + 1}</td>
                    <td className="py-3 text-[var(--text-primary)]">{truncate(q.question_text)}</td>
                    <td className="py-3">
                      <span className={typeBadgeClass[q.question_type] || "badge badge-slate"}>
                        {q.question_type || "-"}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={difficultyBadgeClass[q.difficulty] || "badge badge-slate"}>
                        {q.difficulty || "-"}
                      </span>
                    </td>
                    <td className="py-3 text-[var(--text-secondary)]">{q.domain_name || q.domain || "-"}</td>
                    <td className="py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(q)}
                          className="inline-flex items-center rounded-lg border border-white/10 p-2 text-[var(--text-secondary)] transition-colors hover:bg-white/5 hover:text-[var(--text-primary)]"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmQuestion(q)}
                          className="inline-flex items-center rounded-lg border border-red-400/30 p-2 text-red-400 transition-colors hover:bg-red-500/10"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-xl border border-white/10 bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                {isEditMode ? "Edit Question" : "Add Question"}
              </h3>
              <button type="button" className="btn-ghost px-2" onClick={closeModal}>
                <X size={16} />
              </button>
            </div>

            <form className="space-y-4 p-5" onSubmit={submitQuestion}>
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Question Text</label>
                <textarea
                  className="input-field min-h-24"
                  value={form.question_text}
                  onChange={(e) => setForm((p) => ({ ...p, question_text: e.target.value }))}
                  required
                />
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--text-primary)]">Domain</label>
                  <select
                    className="input-field"
                    value={form.domain_id}
                    onChange={(e) => setForm((p) => ({ ...p, domain_id: e.target.value }))}
                    required
                  >
                    <option value="">Select domain</option>
                    {domains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--text-primary)]">Question Type</label>
                  <select
                    className="input-field"
                    value={form.question_type}
                    onChange={(e) => setForm((p) => ({ ...p, question_type: e.target.value }))}
                  >
                    <option value="text">text</option>
                    <option value="mcq">mcq</option>
                    <option value="coding">coding</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--text-primary)]">Difficulty</label>
                  <select
                    className="input-field"
                    value={form.difficulty}
                    onChange={(e) => setForm((p) => ({ ...p, difficulty: e.target.value }))}
                  >
                    <option value="easy">easy</option>
                    <option value="medium">medium</option>
                    <option value="hard">hard</option>
                  </select>
                </div>
              </div>

              {form.question_type === "text" && (
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[var(--text-primary)]">Keywords</label>
                    <input
                      className="input-field"
                      placeholder="comma,separated,keywords"
                      value={form.keywords}
                      onChange={(e) => setForm((p) => ({ ...p, keywords: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[var(--text-primary)]">Correct Answer</label>
                    <textarea
                      className="input-field min-h-24"
                      value={form.correct_answer}
                      onChange={(e) => setForm((p) => ({ ...p, correct_answer: e.target.value }))}
                    />
                  </div>
                </div>
              )}

              {form.question_type === "mcq" && (
                <div className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    {["a", "b", "c", "d"].map((opt) => (
                      <div className="space-y-2" key={opt}>
                        <label className="text-sm font-medium uppercase text-[var(--text-primary)]">Option {opt}</label>
                        <input
                          className="input-field"
                          value={form[`option_${opt}`]}
                          onChange={(e) => setForm((p) => ({ ...p, [`option_${opt}`]: e.target.value }))}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[var(--text-primary)]">Correct Option</label>
                    <div className="flex gap-4 text-sm text-[var(--text-secondary)]">
                      {["A", "B", "C", "D"].map((value) => (
                        <label key={value} className="inline-flex items-center gap-2">
                          <input
                            type="radio"
                            checked={form.correct_option === value}
                            onChange={() => setForm((p) => ({ ...p, correct_option: value }))}
                          />
                          {value}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {form.question_type === "coding" && (
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[var(--text-primary)]">Code Snippet</label>
                    <textarea
                      className="input-field min-h-28 font-mono"
                      value={form.code_snippet}
                      onChange={(e) => setForm((p) => ({ ...p, code_snippet: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[var(--text-primary)]">Expected Output</label>
                    <textarea
                      className="input-field min-h-28 font-mono"
                      value={form.expected_output}
                      onChange={(e) => setForm((p) => ({ ...p, expected_output: e.target.value }))}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className="btn-ghost" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={actionLoading}>
                  {actionLoading ? "Saving..." : isEditMode ? "Update Question" : "Create Question"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmQuestion}
        title="Delete question?"
        message="This question will be permanently removed."
        confirmText="Delete"
        danger
        loading={actionLoading}
        onCancel={() => setConfirmQuestion(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

export default QuestionManagementPage;
