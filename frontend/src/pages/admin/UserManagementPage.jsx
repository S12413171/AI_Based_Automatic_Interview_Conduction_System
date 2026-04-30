import { useEffect, useMemo, useState } from "react";
import { Check, Search, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { adminApi } from "../../services/api";
import ConfirmDialog from "../../components/ConfirmDialog";
import { useAuth } from "../../hooks/useAuth";

function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [confirmUser, setConfirmUser] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadUsers = async (targetPage = page) => {
    try {
      setLoading(true);
      const res = await adminApi.getUsers({ page: targetPage, limit: 20 });
      const payload = res?.data?.data || {};
      const list = payload.users || payload.items || [];
      setUsers(list);
      setPage(payload.page || targetPage);
      setTotalPages(payload.total_pages || 1);
      setTotalUsers(payload.total || list.length);
    } catch (error) {
      toast.error(error.message || "Failed to fetch users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers(1);
  }, []);

  const filtered = useMemo(() => {
    return users.filter((user) => {
      const roleMatch =
        tab === "all"
          ? user.role !== "admin"
          : user.role === "candidate";
      const query = search.trim().toLowerCase();
      const searchMatch =
        !query ||
        String(user.name || "").toLowerCase().includes(query) ||
        String(user.email || "").toLowerCase().includes(query);
      return roleMatch && searchMatch && user.id !== currentUser?.id;
    });
  }, [users, tab, search, currentUser?.id]);

  const handleVerifyToggle = async (user) => {
    try {
      await adminApi.verifyUser(user.id, { is_verified: !user.is_verified });
      toast.success(user.is_verified ? "User marked unverified" : "User verified");
      await loadUsers(page);
    } catch (error) {
      toast.error(error.message || "Failed to update verification");
    }
  };

  const handleDelete = async () => {
    if (!confirmUser) return;
    try {
      setActionLoading(true);
      await adminApi.deleteUser(confirmUser.id);
      toast.success("User deleted");
      setConfirmUser(null);
      await loadUsers(page);
    } catch (error) {
      toast.error(error.message || "Failed to delete user");
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Users</h2>
          <span className="badge badge-slate">{totalUsers} total</span>
        </div>
      </div>

      <div className="page-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {[
              { id: "all", label: "All" },
              { id: "candidates", label: "Candidates" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={tab === item.id ? "btn-primary px-3 py-2" : "btn-ghost px-3 py-2"}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-9"
              placeholder="Search name or email"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-[var(--text-muted)]">
                <th className="pb-3 font-medium">#</th>
                <th className="pb-3 font-medium">Name</th>
                <th className="pb-3 font-medium">Email</th>
                <th className="pb-3 font-medium">Role</th>
                <th className="pb-3 font-medium">Verified</th>
                <th className="pb-3 font-medium">Joined</th>
                <th className="pb-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[var(--text-secondary)]">Loading users...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[var(--text-secondary)]">No users found.</td>
                </tr>
              ) : (
                filtered.map((user, idx) => (
                  <tr key={user.id} className="table-row">
                    <td className="py-3 text-[var(--text-secondary)]">{(page - 1) * 20 + idx + 1}</td>
                    <td className="py-3 text-[var(--text-primary)]">{user.name || "-"}</td>
                    <td className="py-3 text-[var(--text-secondary)]">{user.email || "-"}</td>
                    <td className="py-3">
                      <span className={user.role === "admin" ? "badge badge-blue" : "badge badge-slate"}>
                        {user.role || "-"}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={user.is_verified ? "badge badge-green" : "badge badge-amber"}>
                        {user.is_verified ? "Verified" : "Pending"}
                      </span>
                    </td>
                    <td className="py-3 text-[var(--text-secondary)]">
                      {user.created_at ? new Date(user.created_at).toLocaleDateString() : "-"}
                    </td>
                    <td className="py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleVerifyToggle(user)}
                          className={`inline-flex items-center rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                            user.is_verified
                              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400"
                              : "border-white/10 text-[var(--text-secondary)] hover:bg-white/5"
                          }`}
                          title="Toggle verification"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUser(user)}
                          className="inline-flex items-center rounded-lg border border-red-400/30 px-2.5 py-2 text-red-400 transition-colors hover:bg-red-500/10"
                          title="Delete user"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-white/5 pt-4">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => loadUsers(page - 1)}
            disabled={page <= 1 || loading}
          >
            Prev
          </button>
          <p className="text-sm text-[var(--text-secondary)]">
            Page {page} of {totalPages}
          </p>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => loadUsers(page + 1)}
            disabled={page >= totalPages || loading}
          >
            Next
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmUser}
        title="Delete user?"
        message={`This action will permanently remove ${confirmUser?.name || "this user"}.`}
        confirmText="Delete"
        danger
        loading={actionLoading}
        onCancel={() => setConfirmUser(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

export default UserManagementPage;
