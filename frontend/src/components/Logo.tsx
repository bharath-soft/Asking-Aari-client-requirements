import { Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

interface LogoProps {
  to?: string;
  compact?: boolean;
  theme?: "light" | "dark";
  className?: string;
}

export function Logo({ to = "/", compact = false, theme = "light", className = "" }: LogoProps) {
  const content = (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-md shadow-indigo-500/30">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <rect x="5" y="3.5" width="14" height="17" rx="2.4" stroke="currentColor" strokeWidth="1.7" />
          <path d="M8.5 8.5h7M8.5 12h5M8.5 15.5h3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
        <Sparkles className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-amber-300 p-0.5 text-amber-900 shadow" aria-hidden="true" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={`text-[17px] font-bold tracking-tight ${theme === "dark" ? "text-white" : "text-slate-900"}`}>
            FormCraft <span className="text-indigo-600">AI</span>
          </span>
          <span className={`mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${theme === "dark" ? "text-slate-400" : "text-slate-400"}`}>
            Google Form Automation
          </span>
        </span>
      )}
    </span>
  );

  if (!to) return content;
  return (
    <Link to={to} className="inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2" aria-label="FormCraft AI home">
      {content}
    </Link>
  );
}
