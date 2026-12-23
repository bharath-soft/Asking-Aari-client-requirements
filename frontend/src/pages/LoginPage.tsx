import { useMemo, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FilePenLine,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wand2,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { getErrorMessage } from "../lib/api";
import { Logo } from "../components/Logo";
import { FullScreenLoader, Spinner } from "../components/Spinner";

const OAUTH_ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in isn't configured on this server yet. Use the demo account to explore the app.",
  google_denied: "Google sign-in was cancelled. Try again whenever you're ready.",
  oauth_state: "Your sign-in session expired before it completed. Please try again.",
  oauth_failed: "We couldn't complete Google sign-in. Please try again.",
  google_email_unverified: "Your Google email address isn't verified, so sign-in was stopped.",
};

const FEATURES = [
  {
    icon: Wand2,
    title: "AI-generated forms",
    description: "Describe what you need in plain language and get a structured, ready-to-edit form in seconds.",
  },
  {
    icon: FilePenLine,
    title: "Visual editor",
    description: "Fine-tune questions, types, options, scales, sections and required fields with a live preview.",
  },
  {
    icon: Sparkles,
    title: "Publish to Google Forms",
    description: "Create the form in your Google account in one click, with sections mapped to page breaks.",
  },
];

function safeNext(value: string | null): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  if (value.startsWith("/login")) return "/";
  return value;
}

export function LoginPage() {
  const { user, config, loading, bootError, loginDemo, retryBoot } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  const next = useMemo(() => safeNext(searchParams.get("next")), [searchParams]);
  const oauthErrorCode = searchParams.get("error");
  const oauthError = useMemo(() => {
    if (!oauthErrorCode) return null;
    return OAUTH_ERRORS[oauthErrorCode] ?? "Sign-in failed. Please try again.";
  }, [oauthErrorCode]);

  if (loading) return <FullScreenLoader label="Preparing sign-in…" />;
  if (user) return <Navigate to={next} replace />;

  const demoEnabled = Boolean(config?.demoEnabled ?? config?.demoAuthEnabled);
  const googleEnabled = Boolean(config?.googleEnabled);
  const oauthHref = `/api/auth/google?next=${encodeURIComponent(next)}`;

  const handleDemo = async (event?: FormEvent) => {
    event?.preventDefault();
    if (demoLoading) return;
    setDemoLoading(true);
    setDemoError(null);
    try {
      const demoUser = await loginDemo();
      toast.success(`Welcome, ${demoUser.name.split(" ")[0] ?? demoUser.name}!`);
      navigate(next, { replace: true, state: { from: location.pathname } });
    } catch (error) {
      setDemoError(getErrorMessage(error));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden bg-slate-950 px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div
          className="pointer-events-none absolute inset-0 opacity-90"
          style={{
            backgroundImage:
              "radial-gradient(at 15% 12%, rgba(99,102,241,0.55) 0px, transparent 45%), radial-gradient(at 85% 10%, rgba(168,85,247,0.42) 0px, transparent 42%), radial-gradient(at 60% 95%, rgba(56,189,248,0.24) 0px, transparent 45%)",
          }}
          aria-hidden="true"
        />
        <div className="pointer-events-none absolute inset-0 bg-grid-slate opacity-[0.35]" aria-hidden="true" />
        <div className="relative">
          <Logo theme="dark" to="" />
        </div>

        <div className="relative max-w-xl py-10">
          <span className="chip border border-white/15 bg-white/10 text-indigo-100 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            AI-powered Google Form automation
          </span>
          <h1 className="mt-5 text-balance text-4xl font-bold leading-[1.12] tracking-tight xl:text-[44px]">
            Describe a form.
            <br />
            <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-fuchsia-300 bg-clip-text text-transparent">
              Ship a Google Form.
            </span>
          </h1>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-slate-300">
            FormCraft AI turns a short prompt into a well-structured survey, quiz, feedback or registration form — then
            lets you refine it visually and publish it to Google Forms.
          </p>

          <ul className="mt-9 space-y-4">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 text-indigo-200 backdrop-blur">
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="mt-0.5 text-[13.5px] leading-relaxed text-slate-400">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Encrypted OAuth tokens
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-indigo-300" aria-hidden="true" />
            8 ready-made templates
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-violet-300" aria-hidden="true" />
            7 question types
          </span>
        </div>
      </section>

      {/* Sign-in panel */}
      <section className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 flex justify-center lg:hidden">
            <Logo to="" />
          </div>

          <div className="card animate-fade-up p-6 sm:p-8">
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600">Welcome</p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">Sign in to get started</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                Create AI-generated forms, edit them visually and publish to Google Forms.
              </p>
            </div>

            {oauthError && (
              <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
                <span className="leading-snug">{oauthError}</span>
              </div>
            )}

            {bootError && (
              <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
                <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="leading-snug">
                  <p className="font-semibold">We couldn't load the app configuration.</p>
                  <p className="mt-0.5 text-amber-800">Make sure the backend server is running, then try again.</p>
                  <button
                    type="button"
                    onClick={() => void retryBoot()}
                    className="mt-2 rounded-lg font-semibold text-amber-900 underline decoration-amber-400 underline-offset-2 transition hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}

            {demoError && (
              <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
                <span className="leading-snug">{demoError}</span>
              </div>
            )}

            <div className="space-y-3">
              {googleEnabled ? (
                <a href={oauthHref} className="btn-secondary w-full py-3 text-[15px]">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09Z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.24 1.06-3.71 1.06-2.86 0-5.29-1.93-6.15-4.53H2.17v2.84A11 11 0 0 0 12 23Z" />
                    <path fill="#FBBC05" d="M5.85 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.17a11 11 0 0 0 0 9.9l3.68-2.84Z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.17 7.05l3.68 2.84c.86-2.6 3.29-4.51 6.15-4.51Z" />
                  </svg>
                  Continue with Google
                </a>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3.5 py-3 text-[13px] leading-relaxed text-slate-500">
                  <p className="font-semibold text-slate-700">Google sign-in isn't configured</p>
                  <p className="mt-0.5">
                    Add <code className="rounded bg-slate-200/70 px-1 py-0.5 text-[11.5px] text-slate-700">GOOGLE_CLIENT_ID</code> and{" "}
                    <code className="rounded bg-slate-200/70 px-1 py-0.5 text-[11.5px] text-slate-700">GOOGLE_CLIENT_SECRET</code> on the server to enable it.
                  </p>
                </div>
              )}

              {demoEnabled && (
                <>
                  {googleEnabled && (
                    <div className="flex items-center gap-3 py-1">
                      <span className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-medium uppercase tracking-wide text-slate-400">or</span>
                      <span className="h-px flex-1 bg-slate-200" />
                    </div>
                  )}
                  <button type="button" onClick={() => handleDemo()} disabled={demoLoading} className="btn-primary w-full py-3 text-[15px]">
                    {demoLoading ? <Spinner className="h-5 w-5" /> : <UserRound className="h-5 w-5" aria-hidden="true" />}
                    {demoLoading ? "Signing in…" : "Continue with demo account"}
                    {!demoLoading && <ArrowRight className="h-4 w-4 opacity-80" aria-hidden="true" />}
                  </button>
                  <p className="text-center text-xs leading-relaxed text-slate-500">
                    No account or password needed. The demo account keeps its forms in this app's local database.
                  </p>
                </>
              )}

              {!googleEnabled && !demoEnabled && !bootError && (
                <p className="text-center text-sm text-slate-500">
                  No sign-in methods are enabled. Ask the administrator to configure Google OAuth or enable demo sign-in.
                </p>
              )}
            </div>
          </div>

          {config?.integrationMode === "mock" && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-900">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <p>
                <span className="font-semibold">Local demo mode:</span> publishing a form creates a local preview page
                instead of a real Google Form. Connect Google OAuth credentials to publish to Google Forms.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
