import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  FilePenLine,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  X,
} from "lucide-react";
import type { AuthConfig, User } from "@gfa/shared";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { getErrorMessage } from "../lib/api";
import { initials } from "../lib/format";
import { Logo } from "./Logo";
import { Spinner } from "./Spinner";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/generate", label: "Create with AI", icon: Sparkles, end: false },
  { to: "/editor", label: "Form editor", icon: FilePenLine, end: false },
  { to: "/history", label: "Generation history", icon: History, end: false },
] as const;

function Avatar({ user, size = "md" }: { user: User; size?: "sm" | "md" }) {
  const [failed, setFailed] = useState(false);
  const dimension = size === "sm" ? "h-8 w-8 text-xs" : "h-9 w-9 text-sm";
  if (user.profileImage && !failed) {
    return (
      <img
        src={user.profileImage}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dimension} shrink-0 rounded-full border border-white/60 bg-indigo-100 object-cover`}
      />
    );
  }
  return (
    <span
      className={`${dimension} inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 font-semibold text-white`}
      aria-hidden="true"
    >
      {initials(user.name)}
    </span>
  );
}

function ModeBadge({ config }: { config: AuthConfig | null }) {
  if (!config) return null;
  const mock = config.integrationMode === "mock";
  return (
    <div
      className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[12px] leading-snug ${
        mock ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      <span className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${mock ? "bg-amber-500" : "bg-emerald-500"}`} />
      <div>
        <p className="font-semibold">{mock ? "Demo Google mode" : "Live Google Forms"}</p>
        <p className={mock ? "text-amber-700/90" : "text-emerald-700/90"}>
          {mock
            ? "Forms open in a local preview. Add Google credentials for live publishing."
            : "Published forms are created in your Google account."}
        </p>
      </div>
    </div>
  );
}

interface SidebarContentProps {
  user: User;
  config: AuthConfig | null;
  signingOut: boolean;
  onNavigate?: () => void;
  onLogout: () => void;
}

function SidebarContent({ user, config, signingOut, onNavigate, onLogout }: SidebarContentProps) {
  const isDemo = user.email === "demo@local.test";
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-5 pt-6">
        <Logo to="/" />
      </div>

      <nav className="flex-1 space-y-1 px-3" aria-label="Main navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? "bg-indigo-50 text-indigo-700 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.16)]"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? "text-indigo-600" : "text-slate-400 group-hover:text-slate-600"}`} aria-hidden="true" />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-3 p-3">
        <div className="px-1">
          <ModeBadge config={config} />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
          <div className="flex items-center gap-2.5">
            <Avatar user={user} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-800">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
          </div>
          {isDemo && (
            <span className="chip mt-2.5 border border-dashed border-slate-300 bg-white text-slate-500">Demo account · local data</span>
          )}
          <button
            type="button"
            onClick={onLogout}
            disabled={signingOut}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
          >
            {signingOut ? <Spinner className="h-4 w-4" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

export function Layout() {
  const { user, config, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const handleLogout = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await logout();
      toast.success("You have been signed out.");
      navigate("/login", { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSigningOut(false);
    }
  }, [logout, navigate, signingOut, toast]);

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">
        <SidebarContent user={user} config={config} signingOut={signingOut} onLogout={handleLogout} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="btn-icon"
          aria-label="Open navigation menu"
          aria-expanded={drawerOpen}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <Logo to="/" />
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          aria-label="Open account menu"
        >
          <Avatar user={user} size="sm" />
        </button>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <button
            type="button"
            className="absolute inset-0 h-full w-full cursor-default bg-slate-900/45 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            tabIndex={-1}
          />
          <div className="absolute inset-y-0 left-0 w-[290px] max-w-[86vw] animate-fade-in overflow-y-auto bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="btn-icon absolute right-3 top-4"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <SidebarContent
              user={user}
              config={config}
              signingOut={signingOut}
              onNavigate={() => setDrawerOpen(false)}
              onLogout={handleLogout}
            />
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <main id="main-content" className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
