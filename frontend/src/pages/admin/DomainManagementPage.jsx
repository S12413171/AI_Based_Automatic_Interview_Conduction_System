import { useEffect, useState } from "react";
import { Edit2, Plus, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { adminApi } from "../../services/api";
import ConfirmDialog from "../../components/ConfirmDialog";

function DomainManagementPage() {
  const [domains, setDomains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [currentDomainId, setCurrentDomainId] = useState(null);
  const [formData, setFormData] = useState({ name: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDomain, setConfirmDomain] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => {
    loadDomains();
  }, []);

  const loadDomains = async () => {
    try {
      setLoading(true);
      const res = await adminApi.getDomains();
      const data = res?.data;
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.domains)
        ? data.domains
        : Array.isArray(data?.data)
        ? data.data
        : [];
      setDomains(list);
    } catch (error) {
      toast.error(error.message || "Failed to load domains");
    } finally {
      setLoading(false);
    }
  };

  const openAddModal = () => {
    setIsEditMode(false);
    setFormData({ name: "" });
    setCurrentDomainId(null);
    setIsModalOpen(true);
  };

  const openEditModal = (domain) => {
    setIsEditMode(true);
    setFormData({ name: domain.name || "" });
    setCurrentDomainId(domain.id);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFormData({ name: "" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Name is required");
      return;
    }

    try {
      setIsSubmitting(true);
      if (isEditMode) {
        await adminApi.updateDomain(currentDomainId, { name: formData.name.trim() });
        toast.success("Domain updated successfully");
      } else {
        await adminApi.createDomain({ name: formData.name.trim() });
        toast.success("Domain created successfully");
      }
      closeModal();
      await loadDomains();
    } catch (error) {
      toast.error(error.message || "An error occurred");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDomain) return;
    try {
      setDeleteLoading(true);
      await adminApi.deleteDomain(confirmDomain.id);
      toast.success("Domain deleted successfully");
      setConfirmDomain(null);
      await loadDomains();
    } catch (error) {
      toast.error(error.message || "Failed to delete domain");
    } finally {
      setDeleteLoading(false);
    }
  };

  const formatDate = (value) => {
    if (!value) return "✅ Done";
    try {
      return new Date(value).toLocaleDateString();
    } catch {
      return "✅ Done";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Domains</h2>
        <button
          onClick={openAddModal}
          className="btn-primary"
          type="button"
        >
          <Plus size={16} />
          Add Domain
        </button>
      </div>

      <div className="page-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-[var(--text-secondary)]">Loading domains...</div>
        ) : domains.length === 0 ? (
          <div className="p-8 text-center text-[var(--text-secondary)]">No domains found. Add one to get started.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[var(--text-muted)]">
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {domains.map((domain) => (
                  <tr key={domain.id ?? domain._id ?? domain.name} className="table-row">
                    <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">{domain.id ?? "-"}</td>
                    <td className="px-4 py-3 text-[var(--text-primary)]">{domain.name}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {formatDate(domain.created_at || domain.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditModal(domain)}
                          className="inline-flex items-center rounded-lg border border-white/10 p-2 text-[var(--text-secondary)] transition-colors hover:bg-white/5 hover:text-[var(--text-primary)]"
                          title="Edit"
                          type="button"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={() => setConfirmDomain(domain)}
                          className="inline-flex items-center rounded-lg border border-red-400/30 p-2 text-red-400 transition-colors hover:bg-red-500/10"
                          title="Delete"
                          type="button"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                {isEditMode ? "Edit Domain" : "Add Domain"}
              </h3>
              <button
                onClick={closeModal}
                className="rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-white/5 hover:text-[var(--text-primary)]"
                type="button"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              <div className="space-y-2">
                <label htmlFor="name" className="text-sm font-medium text-[var(--text-primary)]">Name</label>
                <input
                  id="name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="input-field"
                  placeholder="e.g. Frontend Development"
                  autoFocus
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary"
                >
                  {isSubmitting ? "Saving..." : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDomain}
        title="Delete domain?"
        message={`This will remove "${confirmDomain?.name || "this domain"}".`}
        confirmText="Delete"
        danger
        loading={deleteLoading}
        onCancel={() => setConfirmDomain(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

export default DomainManagementPage;
