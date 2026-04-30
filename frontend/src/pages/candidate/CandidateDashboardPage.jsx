import { useEffect, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { candidateApi } from "../../services/api";
import { Link } from "react-router-dom";
import { Calendar, CheckCircle, Mic, Search, TrendingUp, Trophy } from "lucide-react";
import toast from "react-hot-toast";

function CandidateDashboardPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    completed_interviews: 0,
    average_score: 0,
    upcoming_interviews: 0,
    passed: 0,
    failed: 0,
  });
  const [recentResults, setRecentResults] = useState([]);
  const [upcomingRegisteredInterviews, setUpcomingRegisteredInterviews] = useState([]);

  useEffect(() => {
    const loadDashboard = async () => {
      try {
        setLoading(true);
        const [dashboardData, resultsData, upcomingData] = await Promise.all([
          candidateApi.dashboard(),
          candidateApi.getResults(),
          candidateApi.getInterviews({ status: "scheduled", per_page: 5 }),
        ]);

        setStats({
          completed_interviews: dashboardData?.completed_interviews || dashboardData?.attempts || 0,
          average_score: dashboardData?.average_score || dashboardData?.average_total_score || 0,
          upcoming_interviews: dashboardData?.upcoming_interviews || 0,
          passed: dashboardData?.passed || dashboardData?.pass_count || 0,
          failed: dashboardData?.failed || dashboardData?.fail_count || 0,
        });

        const results = Array.isArray(resultsData?.results)
          ? resultsData.results
          : Array.isArray(resultsData)
            ? resultsData
            : [];
        const sorted = [...results].sort((a, b) => {
          const da = new Date(a.created_at || a.completed_at || 0).getTime();
          const db = new Date(b.created_at || b.completed_at || 0).getTime();
          return db - da;
        });
        setRecentResults(sorted.slice(0, 3));

        const upcomingList = Array.isArray(upcomingData?.interviews)
          ? upcomingData.interviews
          : Array.isArray(upcomingData)
            ? upcomingData
            : [];
        const registeredOnly = upcomingList.filter((interview) => interview?.is_registered === true);
        setUpcomingRegisteredInterviews(registeredOnly);
      } catch (error) {
        toast.error(error.message || "Failed to load dashboard");
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, []);

  const statCards = [
    { label: "Completed", value: stats.completed_interviews, icon: CheckCircle },
    { label: "Avg Score", value: `${Math.round(stats.average_score)}%`, icon: TrendingUp },
    { label: "Passed", value: stats.passed, icon: Trophy },
    { label: "Upcoming", value: stats.upcoming_interviews, icon: Calendar },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">Welcome back, {user?.name || "Candidate"} 👋</h2>
        <p className="text-sm text-[var(--text-secondary)]">Track progress, upcoming interviews, and recent performance.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((stat) => (
          <div key={stat.label} className="page-card">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm text-[var(--text-secondary)]">{stat.label}</p>
              <stat.icon className="h-4 w-4 text-blue-400" />
            </div>
            <div>
              <p className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">{loading ? "--" : stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="page-card">
          <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Quick Actions</h3>
          <div className="mt-4 space-y-2">
            <Link to="/candidate/interviews" className="flex items-center justify-between rounded-lg border border-white/10 bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
              <span className="inline-flex items-center gap-2"><Search className="h-4 w-4 text-blue-400" /> Browse Interviews</span>
              <span>→</span>
            </Link>
            <Link to="/candidate/results" className="flex items-center justify-between rounded-lg border border-white/10 bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
              <span className="inline-flex items-center gap-2"><TrendingUp className="h-4 w-4 text-blue-400" /> View Results</span>
              <span>→</span>
            </Link>
            <Link to="/candidate/speech" className="flex items-center justify-between rounded-lg border border-white/10 bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
              <span className="inline-flex items-center gap-2"><Mic className="h-4 w-4 text-blue-400" /> Practice Speech</span>
              <span>→</span>
            </Link>
          </div>
        </section>

        <section className="page-card">
          <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Recent Results</h3>
          <div className="mt-4 space-y-2">
            {loading ? (
              <>
                <div className="h-16 animate-pulse rounded-lg bg-white/5" />
                <div className="h-16 animate-pulse rounded-lg bg-white/5" />
                <div className="h-16 animate-pulse rounded-lg bg-white/5" />
              </>
            ) : recentResults.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No recent results yet.</p>
            ) : (
              recentResults.map((item, idx) => (
                <div key={`${item.id || idx}`} className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] px-4 py-3 text-sm">
                  <p className="font-medium text-[var(--text-primary)]">{item.interview_title || item.interview_name || "Interview"}</p>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    Domain: {item.domain_name || "General"} | Score: {item.total_score ?? "-"} | Status: {item.result_status || "-"}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="page-card">
        <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Upcoming Interviews</h3>
        <div className="mt-4 space-y-2">
          {loading ? (
            <>
              <div className="h-16 animate-pulse rounded-lg bg-white/5" />
              <div className="h-16 animate-pulse rounded-lg bg-white/5" />
            </>
          ) : upcomingRegisteredInterviews.length === 0 ? (
            <Link
              to="/candidate/interviews"
              className="inline-flex text-sm text-blue-400 transition-colors hover:text-blue-300"
            >
              No upcoming interviews. Browse and register →
            </Link>
          ) : (
            upcomingRegisteredInterviews.map((interview) => {
              const startAt = interview?.scheduled_at
                ? new Date(interview.scheduled_at)
                : new Date(`${interview?.interview_date || ""} ${interview?.start_time || ""}`);
              const isStartable = !Number.isNaN(startAt.getTime()) && Date.now() >= startAt.getTime();

              return (
                <div
                  key={interview.id}
                  className="flex flex-col gap-3 rounded-lg border border-white/10 bg-[var(--bg-elevated)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--text-primary)]">
                      {interview.title || `Interview #${interview.id}`}
                    </p>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      {interview.domain_name || "General"} | {interview.interview_date || "-"} |{" "}
                      {interview.start_time || "-"}
                    </p>
                  </div>
                  {isStartable ? (
                    <Link to={`/candidate/session/${interview.id}`} className="btn-primary">
                      Start
                    </Link>
                  ) : (
                    <span className="badge badge-blue">Registered</span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

export default CandidateDashboardPage;
