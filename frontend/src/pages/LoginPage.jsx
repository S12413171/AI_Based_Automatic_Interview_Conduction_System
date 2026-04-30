import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { authApi } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { Code2, Loader2 } from "lucide-react";

function LoginPage() {
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  if (isAuthenticated) {
    return <Navigate to={user?.role === "admin" ? "/admin" : "/candidate"} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await authApi.login(formData);
      
      const token = res?.token || res?.data?.token;
      const user = res?.user || res?.data?.user;

      login(token, user);
      toast.success("Welcome back!");
      
      // ✅ REDIRECT BASED ON ROLE
      if (user.role === "admin") {
        navigate("/admin");
      } else {
        navigate("/candidate");
      }
    } catch (error) {
      toast.error(error.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2" style={{ backgroundColor: "var(--bg-base)" }}>
      <section className="relative hidden flex-col justify-between border-r border-white/5 bg-[#0a0a0f] p-12 lg:flex">
        <div>
          <Link to="/" className="inline-flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-white/10 bg-[var(--bg-elevated)] text-blue-400">
              <Code2 className="h-5 w-5" />
            </div>
            <span className="font-semibold tracking-tight text-[var(--text-primary)]">AutoView</span>
          </Link>
        </div>

        <div className="space-y-8">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-blue-400">Interview Platform</p>
            <h1 className="mt-4 text-4xl font-bold tracking-tight text-[var(--text-primary)]">
              Welcome back
            </h1>
            <p className="mt-3 max-w-md text-[var(--text-secondary)]">
              "Move faster with structured interviews and actionable AI feedback."
            </p>
          </div>
          <ul className="space-y-3 text-sm text-[var(--text-secondary)]">
            <li>• Real-time interview scoring and evaluation</li>
            <li>• Anti-cheat event tracking for every session</li>
            <li>• Unified candidate and admin workflows</li>
          </ul>
        </div>

        <div className="text-sm text-[var(--text-muted)]">
          Don't have an account?{" "}
          <Link to="/register" className="text-blue-400 hover:text-blue-300">
            Register →
          </Link>
        </div>
      </section>

      <section
        className="flex items-center justify-center px-6 py-12 lg:px-10"
        style={{ backgroundColor: "var(--bg-surface)" }}
      >
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-10 inline-flex items-center gap-2 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[var(--bg-elevated)] text-blue-400">
              <Code2 className="h-4 w-4" />
            </div>
            <span className="font-semibold tracking-tight text-[var(--text-primary)]">AutoView</span>
          </Link>

          <div>
            <div className="mb-8">
              <h2 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">Welcome back</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Sign in to continue your interview workflow.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Email</label>
                <input
                  type="email"
                  required
                  className="input-field"
                  placeholder="you@example.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-[var(--text-primary)]">Password</label>
                  <button type="button" className="text-xs text-blue-400 hover:text-blue-300">
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  className="input-field"
                  placeholder="••••••••"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary mt-2 w-full justify-center"
              >
                {loading && <Loader2 className="h-5 w-5 animate-spin" />}
                {loading ? "Signing in..." : "Login"}
              </button>
            </form>

            <div className="mt-8 text-center text-sm text-[var(--text-secondary)]">
              Don't have an account?{" "}
              <Link to="/register" className="font-medium text-blue-400 hover:text-blue-300">
                Register
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default LoginPage;
