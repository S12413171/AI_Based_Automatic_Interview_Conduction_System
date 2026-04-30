import { useEffect, useState } from "react";
import { MonitorPlay, UserCheck, Users } from "lucide-react";
import toast from "react-hot-toast";
import { adminApi } from "../../services/api";

function StatCard({ title, value, icon: Icon }) {
  return (
    <div className="page-card">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-[var(--text-secondary)]">{title}</p>
        <Icon className="h-4 w-4 text-blue-400" />
      </div>
      <p className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-56 animate-pulse rounded bg-white/10" />
      <div className="grid gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-28 animate-pulse rounded-xl border border-white/5 bg-white/5" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="h-80 animate-pulse rounded-xl border border-white/5 bg-white/5 lg:col-span-3" />
        <div className="h-80 animate-pulse rounded-xl border border-white/5 bg-white/5 lg:col-span-2" />
      </div>
    </div>
  );
}

function AdminDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState({
    total_candidates: 0,
    total_interviews: 0,
    pass_count: 0,
    fail_count: 0,
    pass_percentage: 0,
    top_candidates: [],
  });

  useEffect(() => {
    const loadDashboard = async () => {
      try {
        setLoading(true);
        const res = await adminApi.dashboard();
        const data = res?.data?.data || {};
        setMetrics({
          total_candidates: data.total_candidates || 0,
          total_interviews: data.total_interviews || 0,
          pass_count: data.pass_count || 0,
          fail_count: data.fail_count || 0,
          pass_percentage: Number(data.pass_percentage || 0),
          top_candidates: Array.isArray(data.top_candidates) ? data.top_candidates : [],
        });
      } catch (error) {
        toast.error(error.message || "Failed to load dashboard");
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, []);

  if (loading) return <DashboardSkeleton />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Admin Dashboard</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Overview of users, interview performance, and top candidates.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard title="Total Candidates" value={metrics.total_candidates} icon={UserCheck} />
        <StatCard title="Total Interviews" value={metrics.total_interviews} icon={MonitorPlay} />
        <StatCard title="Pass Rate %" value={`${metrics.pass_percentage}%`} icon={Users} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="page-card lg:col-span-3">
          <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Top Candidates</h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[var(--text-muted)]">
                  <th className="pb-3 font-medium">Name</th>
                  <th className="pb-3 font-medium">Email</th>
                  <th className="pb-3 font-medium">Score</th>
                  <th className="pb-3 font-medium">Passes</th>
                </tr>
              </thead>
              <tbody>
                {metrics.top_candidates.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[var(--text-muted)]">
                      No leaderboard data available.
                    </td>
                  </tr>
                ) : (
                  metrics.top_candidates.map((candidate, index) => (
                    <tr key={`${candidate.email}-${index}`} className="table-row">
                      <td className="py-3 text-[var(--text-primary)]">{candidate.name || "-"}</td>
                      <td className="py-3 text-[var(--text-secondary)]">{candidate.email || "-"}</td>
                      <td className="py-3 font-mono text-emerald-400">
                        {candidate.cumulative_total_score ?? candidate.best_single_attempt_score ?? 0}
                      </td>
                      <td className="py-3 text-[var(--text-secondary)]">{candidate.passes ?? 0}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="page-card lg:col-span-2">
          <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Pass vs Fail</h3>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-4">
              <p className="text-xs uppercase tracking-wider text-emerald-300">Pass</p>
              <p className="mt-2 text-3xl font-bold text-emerald-400">{metrics.pass_count}</p>
            </div>
            <div className="rounded-lg border border-red-400/20 bg-red-400/10 p-4">
              <p className="text-xs uppercase tracking-wider text-red-300">Fail</p>
              <p className="mt-2 text-3xl font-bold text-red-400">{metrics.fail_count}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default AdminDashboardPage;
