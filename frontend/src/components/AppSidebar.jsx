import { Link, useLocation } from "react-router-dom";
import {
  BarChart3,
  FileQuestion,
  Globe,
  LayoutDashboard,
  Mic,
  ShieldAlert,
  UserCircle,
  Users,
  Video,
  Code2,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";

const getIconForLabel = (label, size = 18) => {
  switch (label.toLowerCase()) {
    case "dashboard": return <LayoutDashboard size={size} />;
    case "domains": return <Globe size={size} />;
    case "questions": return <FileQuestion size={size} />;
    case "interviews": return <Video size={size} />;
    case "users": return <Users size={size} />;
    case "results": return <BarChart3 size={size} />;
    case "cheating logs": return <ShieldAlert size={size} />;
    case "speech input": return <Mic size={size} />;
    case "profile": return <UserCircle size={size} />;
    default: return <LayoutDashboard size={size} />;
  }
};

const adminLinks = [
  { to: "/admin", label: "Dashboard" },
  { to: "/admin/users", label: "Users" },
  { to: "/admin/domains", label: "Domains" },
  { to: "/admin/questions", label: "Questions" },
  { to: "/admin/interviews", label: "Interviews" },
  { to: "/admin/results", label: "Results" },
  { to: "/admin/cheating", label: "Cheating Logs" },
];

const candidateLinks = [
  { to: "/candidate", label: "Dashboard" },
  { to: "/candidate/interviews", label: "Interviews" },
  { to: "/candidate/results", label: "Results" },
  { to: "/candidate/speech", label: "Speech Input" },
  { to: "/candidate/profile", label: "Profile", icon: UserCircle },
];

function AppSidebar({ isOpen, onNavigate }) {
  const location = useLocation();
  const { user } = useAuth();
  const navLinks = user?.role === "admin" ? adminLinks : candidateLinks;

  return (
    <aside
      className={`${
        isOpen ? "flex" : "hidden"
      } h-full w-[240px] shrink-0 flex-col border-r border-white/5 bg-[#0a0a0f] md:flex`}
    >
      <div className="flex h-14 items-center border-b border-white/5 px-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[var(--bg-elevated)] text-blue-400">
            <Code2 size={16} />
          </div>
          <h2 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">AutoView</h2>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-3">
        {navLinks.map((link) => {
          const isActive =
            location.pathname === link.to ||
            (link.to !== "/admin" &&
              link.to !== "/candidate" &&
              location.pathname.startsWith(link.to));

          return (
            <Link
              key={link.to}
              to={link.to}
              onClick={onNavigate}
              className={`relative flex items-center gap-3 border-r-2 px-4 py-2.5 text-sm transition-colors ${
                isActive
                  ? "border-blue-500 bg-blue-600/15 font-medium text-blue-400"
                  : "border-transparent text-slate-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <span className={isActive ? "text-blue-400" : "text-slate-500"}>
                {link.icon ? <link.icon size={18} /> : getIconForLabel(link.label)}
              </span>
              <span>{link.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

export default AppSidebar;
