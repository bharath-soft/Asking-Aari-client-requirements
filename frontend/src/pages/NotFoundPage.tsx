import { Link } from "react-router-dom";
import { ArrowLeft, Compass, Sparkles } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { Logo } from "../components/Logo";

export function NotFoundPage() {
  const { user, loading } = useAuth();
  const destination = user ? "/" : "/login";

  return (
    <div className="bg-mesh flex min-h-screen flex-col items-center justify-center px-4 py-12 text-center">
      <Logo to={destination} />
      <div className="relative mt-10">
        <div className="absolute inset-0 -z-10 rounded-full bg-indigo-300/40 blur-3xl" aria-hidden="true" />
        <p className="bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 bg-clip-text text-[92px] font-black leading-none tracking-tighter text-transparent sm:text-[120px]">
          404
        </p>
      </div>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">This page wandered off</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-500">
        The page you're looking for doesn't exist or may have been moved. Let's get you back to building forms.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        {!loading && user && (
          <>
            <Link to="/" className="btn-primary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to dashboard
            </Link>
            <Link to="/generate" className="btn-secondary">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Create with AI
            </Link>
          </>
        )}
        {!loading && !user && (
          <Link to={destination} className="btn-primary">
            <Compass className="h-4 w-4" aria-hidden="true" />
            Go to sign in
          </Link>
        )}
      </div>
    </div>
  );
}
