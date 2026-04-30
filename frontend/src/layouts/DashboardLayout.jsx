import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Moon, Sun, Menu, LogOut } from "lucide-react";
import AppSidebar from "../components/AppSidebar";
import { useAuth } from "../hooks/useAuth";
import { useTheme } from "../hooks/useTheme";

const pageTitleMap = [
  ["/admin/users", "Users"],
  ["/admin/domains", "Domains"],
  ["/admin/questions", "Questions"],
  ["/admin/interviews", "Interviews"],
  ["/admin/results", "Results"],
  ["/admin/cheating", "Cheating Logs"],
  ["/candidate/interviews", "Interviews"],
  ["/candidate/results", "Results"],
  ["/candidate/speech", "Speech Input"],
  ["/candidate", "Candidate Dashboard"],
  ["/admin", "Admin Dashboard"],
];

function DashboardLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const pageTitle =
    pageTitleMap.find(([prefix]) => location.pathname.startsWith(prefix))?.[1] || "Dashboard";

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-base)] text-[var(--text-primary)]">
      {isSidebarOpen && (
        <button
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
          aria-label="Close sidebar overlay"
          type="button"
        />
      )}
      <div className="relative z-40 h-full">
        <AppSidebar isOpen={isSidebarOpen} onNavigate={() => setIsSidebarOpen(false)} />
      </div>

      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/5 bg-[#0a0a0f] px-4 md:px-6">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen((prev) => !prev)}
              className="rounded-md p-2 text-slate-400 transition hover:bg-white/5 hover:text-white md:hidden"
              type="button"
            >
              <Menu size={20} />
            </button>
            <h1 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-[var(--text-secondary)] sm:block">{user?.name || "User"}</span>

            <button
              onClick={toggleTheme}
              className="btn-ghost px-2.5"
              type="button"
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              onClick={logout}
              className="btn-ghost px-3 py-2 text-xs"
              type="button"
            >
              <LogOut size={16} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto h-full max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;