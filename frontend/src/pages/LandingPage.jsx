import { Link } from "react-router-dom";
import { ArrowRight, Brain, Code2, Moon, ShieldCheck, Sun, Zap } from "lucide-react";
import { useTheme } from "../hooks/useTheme";

const features = [
  {
    title: "AI Evaluation",
    description: "Automatically evaluate candidate responses using semantic scoring and keyword intelligence.",
    icon: Brain,
  },
  {
    title: "Anti-Cheat Monitoring",
    description: "Track suspicious actions and proctoring signals to keep assessments fair and verifiable.",
    icon: ShieldCheck,
  },
  {
    title: "Instant Feedback",
    description: "Generate structured scoring and insight summaries immediately after submissions.",
    icon: Zap,
  },
];

function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: "var(--bg-base)",
        backgroundImage:
          "radial-gradient(80% 60% at 50% 0%, rgba(37,99,235,0.16), rgba(10,10,15,0) 60%)",
      }}
    >
      <nav className="fixed inset-x-0 top-0 z-50 border-b border-white/5 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-6">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[var(--bg-elevated)] text-blue-400">
              <Code2 className="h-4 w-4" />
            </div>
            <span className="font-semibold tracking-tight text-[var(--text-primary)]">AutoView</span>
          </Link>

          <div className="hidden items-center gap-8 md:flex">
            <a href="#features" className="text-sm text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]">Features</a>
            <a href="#how-it-works" className="text-sm text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]">How it Works</a>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="btn-ghost px-3"
              aria-label="Toggle theme"
              type="button"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link to="/login" className="btn-ghost hidden sm:inline-flex">Login</Link>
            <Link to="/register" className="btn-primary">Get Started</Link>
          </div>
        </div>
      </nav>

      <main className="px-6 pt-16">
        <section className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-7xl flex-col items-center justify-center text-center">
          <div className="badge badge-blue mb-6">Trusted by engineers worldwide</div>
          <h1 className="text-5xl font-bold tracking-tight text-[var(--text-primary)] lg:text-7xl">
            The smarter way to
            <br />
            conduct <span className="text-blue-400">interviews</span>
          </h1>
          <p className="mt-6 max-w-2xl text-base text-[var(--text-secondary)] md:text-lg">
            Evaluate technical talent with structured assessments, anti-cheat visibility, and AI-backed scoring.
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link to="/register" className="btn-primary justify-center">
              Start for Free <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/login" className="btn-ghost justify-center">Sign In</Link>
          </div>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4 text-sm text-[var(--text-muted)]">
            <span>500+ Candidates</span>
            <span className="text-[var(--border-strong)]">|</span>
            <span>98% Accuracy</span>
            <span className="text-[var(--border-strong)]">|</span>
            <span>3 Question Types</span>
          </div>
        </section>

        <section id="features" className="mx-auto w-full max-w-7xl py-20">
          <div className="grid gap-4 md:grid-cols-3">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <article key={feature.title} className="page-card">
                  <Icon className="mb-4 h-5 w-5 text-blue-400" />
                  <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">{feature.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id="how-it-works" className="mx-auto w-full max-w-7xl py-10">
          <div className="page-card">
            <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">How it Works</h2>
            <div className="mt-6 grid gap-4 md:grid-cols-4">
              {["Register", "Browse Interviews", "Attempt", "Get Results"].map((step, idx) => (
                <div key={step} className="rounded-lg border border-white/5 bg-[var(--bg-elevated)] p-4">
                  <p className="font-mono text-xs text-blue-400">{String(idx + 1).padStart(2, "0")}</p>
                  <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">{step}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/5 py-6">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-6 text-sm text-[var(--text-muted)] sm:flex-row">
          <p>© 2025 AutoView</p>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-[var(--text-primary)]">Login</Link>
            <Link to="/register" className="hover:text-[var(--text-primary)]">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
