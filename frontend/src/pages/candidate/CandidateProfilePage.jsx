import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { candidateApi } from "../../services/api";
import { useAuth } from "../../hooks/useAuth";

function formatMemberSince(user) {
  const rawDate =
    user?.created_at ||
    user?.joined_at ||
    user?.member_since ||
    user?.registered_at ||
    null;

  if (!rawDate) return "N/A";
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed.toLocaleDateString();
}

function formatActivityDate(item) {
  const raw = item?.created_at || item?.completed_at || item?.submitted_at;
  if (!raw) return "N/A";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed.toLocaleDateString();
}

function CandidateProfilePage() {
  const { user, updateUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState(null);
  const [nameInput, setNameInput] = useState("");
  const [stats, setStats] = useState({
    completed_interviews: 0,
    passed: 0,
    failed: 0,
    average_score: 0,
  });
  const [recentResults, setRecentResults] = useState([]);

  useEffect(() => {
    const loadProfileData = async () => {
      try {
        setLoading(true);
        const [profileData, dashboardData, resultsData] = await Promise.all([
          candidateApi.getProfile(),
          candidateApi.dashboard(),
          candidateApi.getResults(),
        ]);
        setProfile(profileData || null);
        setNameInput(profileData?.name || "");

        setStats({
          completed_interviews: dashboardData?.completed_interviews || dashboardData?.attempts || 0,
          passed: dashboardData?.passed || dashboardData?.pass_count || 0,
          failed: dashboardData?.failed || dashboardData?.fail_count || 0,
          average_score: dashboardData?.average_score || dashboardData?.average_total_score || 0,
        });

        const list = Array.isArray(resultsData?.results)
          ? resultsData.results
          : Array.isArray(resultsData)
          ? resultsData
          : [];
        const sorted = [...list].sort((a, b) => {
          const da = new Date(a.created_at || a.completed_at || 0).getTime();
          const db = new Date(b.created_at || b.completed_at || 0).getTime();
          return db - da;
        });
        setRecentResults(sorted.slice(0, 3));
      } catch (error) {
        toast.error(error.message || "Failed to load profile");
      } finally {
        setLoading(false);
      }
    };

    loadProfileData();
  }, []);

  const storedUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user")) || null;
    } catch {
      return null;
    }
  }, []);

  const profileUser = profile || user || storedUser || {};
  const fullName = profileUser?.name || profileUser?.full_name || "Candidate";
  const email = profileUser?.email || "N/A";
  const role = String(profileUser?.role || "candidate").toLowerCase();
  const memberSince = formatMemberSince(profileUser);
  const accountVerified =
    profileUser?.is_verified === true ||
    String(profileUser?.verification_status || profileUser?.status || "").toLowerCase() === "verified";

  const handleProfileSave = async () => {
    if (saving || loading) return;
    try {
      setSaving(true);
      const updated = await candidateApi.updateProfile({ name: nameInput });
      const mergedUser = { ...(user || storedUser || {}), ...(profile || {}), ...updated };
      setProfile((prev) => ({ ...(prev || {}), ...updated }));
      updateUser(mergedUser);
      toast.success("Profile updated successfully");
    } catch (error) {
      toast.error(error.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="page-card">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-2xl font-bold text-white">
            {String(fullName).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold text-[var(--text-primary)]">{fullName}</h1>
            <p className="truncate text-sm text-[var(--text-secondary)]">{email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="badge badge-blue">{role}</span>
              <span className="text-xs text-[var(--text-muted)]">Member since {memberSince}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="page-card">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Stats</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-4">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Completed</p>
            <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">
              {loading ? "--" : stats.completed_interviews}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-4">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Passed</p>
            <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{loading ? "--" : stats.passed}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-4">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Failed</p>
            <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{loading ? "--" : stats.failed}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-4">
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Avg Score</p>
            <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">
              {loading ? "--" : `${stats.average_score}%`}
            </p>
          </div>
        </div>
      </section>

      <section className="page-card">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Account Info</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Full Name</p>
            <input
              className="input-field mt-1"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Enter your full name"
            />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Email</p>
            <div className="input-field mt-1">{email}</div>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Role</p>
            <div className="input-field mt-1">{role}</div>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Account Status</p>
            <div className="input-field mt-1">{accountVerified ? "Verified" : "Pending"}</div>
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="btn-primary"
            onClick={handleProfileSave}
            disabled={saving || loading || !nameInput.trim() || nameInput.trim() === fullName}
          >
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </section>

      <section className="page-card">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Recent Activity</h2>
        <div className="mt-4 space-y-2">
          {loading ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading activity...</p>
          ) : recentResults.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No recent activity yet.</p>
          ) : (
            recentResults.map((item, idx) => {
              const pass = String(item.result_status || "").toLowerCase() === "pass";
              return (
                <div
                  key={item.id || idx}
                  className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] px-4 py-3"
                >
                  <p className="font-medium text-[var(--text-primary)]">
                    {item.interview_title || item.interview_name || "Interview"}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Domain: {item.domain_name || "General"} | Score: {item.total_score ?? item.average_score ?? "-"} |{" "}
                    <span className={pass ? "text-emerald-400" : "text-red-400"}>
                      {pass ? "Pass" : "Fail"}
                    </span>{" "}
                    | {formatActivityDate(item)}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

export default CandidateProfilePage;
