import type { SVGProps } from "react";

export function Spinner({ className = "h-4 w-4", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3.5" className="opacity-20" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500" role="status" aria-live="polite">
      <Spinner className="h-7 w-7 text-indigo-600" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function FullScreenLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-slate-500" role="status" aria-live="polite">
      <Spinner className="h-8 w-8 text-indigo-600" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}
