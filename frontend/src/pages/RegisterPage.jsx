import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { authApi } from "../services/api";
import { ChevronDown, Code2, Loader2 } from "lucide-react";

function RegisterPage() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    role: "candidate",
  });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await authApi.register(formData);
      toast.success("Registration successful! Please login.");
      navigate("/login");
    } catch (error) {
      toast.error(error.message);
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
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-blue-400">Join AutoView</p>
            <h1 className="mt-4 text-4xl font-bold tracking-tight text-[var(--text-primary)]">
              Create your account
            </h1>
            <p className="mt-3 max-w-md text-[var(--text-secondary)]">
              Build reliable interview workflows with AI scoring, secure session tracking, and instant reporting.
            </p>
          </div>
          <ul className="space-y-3 text-sm text-[var(--text-secondary)]">
            <li>• Candidate and admin role-based access</li>
            <li>• Structured interview and question management</li>
            <li>• Actionable result insights and performance trends</li>
          </ul>
        </div>

        <div className="text-sm text-[var(--text-muted)]">
          Already have an account?{" "}
          <Link to="/login" className="text-blue-400 hover:text-blue-300">
            Login →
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
              <h2 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">Create account</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Register to start conducting or taking interviews.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Full name</label>
                <input
                  type="text"
                  required
                  className="input-field"
                  placeholder="John Doe"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
              </div>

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
                <label className="text-sm font-medium text-[var(--text-primary)]">Password</label>
                <input
                  type="password"
                  required
                  className="input-field"
                  placeholder="••••••••"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--text-primary)]">Role</label>
                <div className="relative">
                  <select
                    className="input-field appearance-none pr-10"
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  >
                    <option value="candidate">Candidate</option>
                    <option value="admin">Admin</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary mt-2 w-full justify-center"
              >
                {loading && <Loader2 className="h-5 w-5 animate-spin" />}
                {loading ? "Creating account..." : "Create account"}
              </button>
            </form>

            <div className="mt-8 text-center text-sm text-[var(--text-secondary)]">
              Already have an account?{" "}
              <Link to="/login" className="font-medium text-blue-400 hover:text-blue-300">
                Login
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default RegisterPage;
