import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  FilePenLine,
  FilePlus2,
  FileText,
  History,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { FormSort, FormStatus, SavedForm } from "@gfa/shared";
import { useAuth } from "../contexts/AuthContext";
import { useDraft } from "../contexts/DraftContext";
import { useToast } from "../contexts/ToastContext";
import { api, getErrorMessage, isAbortError } from "../lib/api";
import { copyToClipboard } from "../lib/clipboard";
import { formatDateTime, pluralize, relativeTime } from "../lib/format";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Spinner } from "../components/Spinner";

const SORT_OPTIONS: Array<{ value: FormSort; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "title_asc", label: "Title A → Z" },
  { value: "title_desc", label: "Title Z → A" },
];

const STATUS_META: Record<FormStatus, { label: string; className: string; dot: string }> = {
  created: {
    label: "Published",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  draft: {
    label: "Draft",
    className: "border-slate-200 bg-slate-100 text-slate-600",
    dot: "bg-slate-400",
  },
  failed: {
    label: "Failed",
    className: "border-rose-200 bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
  },
};

function StatusChip({ status }: { status: FormStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <span className={`chip border ${meta.className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent,
  loading,
}: {
  label: string;
  value: number | null;
  hint: string;
  icon: typeof FileText;
  accent: string;
  loading: boolean;
}) {
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium text-slate-500">{label}</p>
          {loading && value === null ? (
            <div className="skeleton mt-2 h-8 w-14" />
          ) : (
            <p className="mt-1 text-[28px] font-bold leading-none tracking-tight text-slate-900">{value ?? "—"}</p>
          )}
          <p className="mt-2 text-xs text-slate-400">{hint}</p>
        </div>
        <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

function EmptyState({ onGenerate }: { onGenerate: () => void }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="relative">
        <div className="absolute inset-0 -z-10 animate-float-slow rounded-3xl bg-indigo-200/50 blur-2xl" aria-hidden="true" />
        <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/30">
          <Sparkles className="h-8 w-8" aria-hidden="true" />
        </div>
      </div>
      <h2 className="mt-6 text-xl font-bold tracking-tight text-slate-900">Create your first form with AI</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        Describe the form you have in mind — a student feedback survey, a quiz, an event registration or anything else —
        and FormCraft AI will draft the questions for you.
      </p>
      <button type="button" onClick={onGenerate} className="btn-primary mt-6 px-5 py-2.5">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        Generate a form
      </button>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="card flex items-center gap-4 p-4 sm:p-5">
      <div className="skeleton h-10 w-10 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="skeleton h-4 w-1/3" />
        <div className="skeleton h-3 w-2/3" />
      </div>
      <div className="skeleton hidden h-6 w-20 rounded-full sm:block" />
      <div className="skeleton hidden h-8 w-24 sm:block" />
    </div>
  );
}

export function DashboardPage() {
  const { user, config } = useAuth();
  const { draft, detachDeletedForm } = useDraft();
  const toast = useToast();
  const navigate = useNavigate();

  const [forms, setForms] = useState<SavedForm[] | null>(null);
  const [historyCount, setHistoryCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sort, setSort] = useState<FormSort>("newest");
  const [refreshKey, setRefreshKey] = useState(0);
  const [deleting, setDeleting] = useState<SavedForm | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.forms
      .list({ search: debouncedSearch || undefined, sort }, controller.signal)
      .then((response) => {
        setForms(response.forms);
        setError(null);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debouncedSearch, sort, refreshKey]);

  useEffect(() => {
    const controller = new AbortController();
    api.history
      .list(100, controller.signal)
      .then((response) => setHistoryCount(response.history.length))
      .catch(() => {
        /* history count is optional */
      });
    return () => controller.abort();
  }, [refreshKey]);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  const stats = useMemo(() => {
    const list = forms ?? [];
    return {
      total: list.length,
      published: list.filter((form) => form.status === "created").length,
      drafts: list.filter((form) => form.status === "draft").length,
      history: historyCount,
    };
  }, [forms, historyCount]);

  const hasResumableDraft = Boolean(
    draft &&
      (draft.formId ||
        draft.questions.length > 1 ||
        draft.questions.some((question) => question.text.trim().length > 0) ||
        draft.title.trim() !== "Untitled form"),
  );

  const isMock = config?.integrationMode === "mock";
  const searching = debouncedSearch.length > 0 || search.trim().length > 0;

  const openForm = (form: SavedForm) => {
    navigate(`/editor?formId=${encodeURIComponent(form.id)}`);
  };

  const handleCopy = async (form: SavedForm) => {
    if (!form.googleFormUrl) return;
    const ok = await copyToClipboard(form.googleFormUrl);
    if (ok) {
      setCopiedId(form.id);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopiedId(null), 2000);
      toast.success("Form link copied to clipboard.");
    } else {
      toast.error("Couldn't copy the link. Open the form and copy the URL from the address bar.");
    }
  };

  const confirmDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await api.forms.remove(deleting.id);
      const removed = deleting;
      setForms((current) => (current ? current.filter((form) => form.id !== removed.id) : current));
      detachDeletedForm(removed.id);
      setDeleting(null);
      toast.success(`"${removed.title}" was deleted.`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const greetingName = user?.name?.split(" ")[0] ?? "there";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-indigo-600">Welcome back, {greetingName}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">Your forms</h1>
          <p className="mt-1.5 max-w-xl text-sm text-slate-500">
            Generate forms with AI, refine them in the visual editor, then publish {isMock ? "to a local demo preview" : "straight to Google Forms"}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasResumableDraft && (
            <Link to="/editor" className="btn-secondary">
              <FilePenLine className="h-4 w-4" aria-hidden="true" />
              Resume draft
            </Link>
          )}
          <Link to="/generate" className="btn-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Create with AI
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Forms"
          value={forms === null ? null : stats.total}
          hint={searching ? "Matching your search" : "Saved in your workspace"}
          icon={FileText}
          accent="bg-indigo-50 text-indigo-600"
          loading={loading && forms === null}
        />
        <StatCard
          label="Published"
          value={forms === null ? null : stats.published}
          hint={isMock ? "Demo previews created" : "Created in Google Forms"}
          icon={CheckCircle2}
          accent="bg-emerald-50 text-emerald-600"
          loading={loading && forms === null}
        />
        <StatCard
          label="Drafts"
          value={forms === null ? null : stats.drafts}
          hint="Saved but not published yet"
          icon={FilePenLine}
          accent="bg-amber-50 text-amber-600"
          loading={loading && forms === null}
        />
        <StatCard
          label="AI generations"
          value={stats.history}
          hint="Prompts turned into forms"
          icon={History}
          accent="bg-violet-50 text-violet-600"
          loading={historyCount === null}
        />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search forms by title or description…"
            aria-label="Search forms"
            className="input-base pl-10 pr-10"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <label htmlFor="sort-forms" className="sr-only">
            Sort forms
          </label>
          <select
            id="sort-forms"
            value={sort}
            onChange={(event) => setSort(event.target.value as FormSort)}
            className="input-base w-auto min-w-[150px] py-2"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button type="button" onClick={refresh} className="btn-icon border border-slate-200 bg-white" aria-label="Refresh forms" title="Refresh">
            {loading ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
            <span>
              <span className="font-semibold">Couldn't load your forms.</span> {error}
            </span>
          </div>
          <button type="button" onClick={refresh} className="btn-secondary btn-sm self-start sm:self-auto">
            Try again
          </button>
        </div>
      )}

      {/* Content */}
      {forms === null && loading ? (
        <div className="space-y-3">
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </div>
      ) : forms && forms.length === 0 && !error ? (
        searching ? (
          <div className="card px-6 py-12 text-center">
            <Search className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">No forms match “{debouncedSearch || search}”</h2>
            <p className="mt-1 text-sm text-slate-500">Try a different keyword or clear the search to see all your forms.</p>
            <button type="button" onClick={() => setSearch("")} className="btn-secondary mx-auto mt-5">
              Clear search
            </button>
          </div>
        ) : (
          <EmptyState onGenerate={() => navigate("/generate")} />
        )
      ) : forms && forms.length > 0 ? (
        <>
          <p className="text-xs font-medium text-slate-400">
            {pluralize(forms.length, "form")} {searching ? `matching “${debouncedSearch}”` : "in your workspace"}
            {loading && <span className="ml-2 text-indigo-500">Updating…</span>}
          </p>

          {/* Desktop table: only when there is room for every column (xl+ with the sidebar visible) */}
          <div className={`card hidden overflow-hidden xl:block ${loading ? "opacity-70 transition-opacity" : ""}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-5 py-3">Form</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Questions</th>
                  <th scope="col" className="px-4 py-3">Updated</th>
                  <th scope="col" className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {forms.map((form) => (
                  <tr key={form.id} className="group transition hover:bg-slate-50/70">
                    {/* w-full + max-w-0 makes the text truncate instead of pushing the action buttons out of the card. */}
                    <td className="w-full max-w-0 px-5 py-4">
                      <button type="button" onClick={() => openForm(form)} className="block w-full text-left">
                        <span className="block truncate font-semibold text-slate-900 group-hover:text-indigo-700">{form.title}</span>
                        <span className="mt-0.5 block truncate text-[13px] text-slate-500">
                          {form.description.trim() || "No description"}
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-4">
                      <StatusChip status={form.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-slate-600">{pluralize(form.questionCount, "question")}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-slate-500">
                      <span title={formatDateTime(form.updatedAt)} className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {relativeTime(form.updatedAt)}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => openForm(form)} className="btn-secondary btn-sm" aria-label={`Edit ${form.title}`}>
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </button>
                        {form.googleFormUrl && (
                          <>
                            <a
                              href={form.googleFormUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-icon"
                              aria-label={`Open ${form.title} ${isMock ? "preview" : "in Google Forms"}`}
                              title={isMock ? "Open demo preview" : "Open in Google Forms"}
                            >
                              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopy(form)}
                              className="btn-icon"
                              aria-label={`Copy link for ${form.title}`}
                              title="Copy link"
                            >
                              {copiedId === form.id ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                              ) : (
                                <Copy className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleting(form)}
                          className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete ${form.title}`}
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards for phones, tablets and narrow laptop windows */}
          <div className={`grid gap-3 md:grid-cols-2 xl:hidden ${loading ? "opacity-70 transition-opacity" : ""}`}>
            {forms.map((form) => (
              <article key={form.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => openForm(form)} className="min-w-0 flex-1 text-left">
                    <h3 className="truncate font-semibold text-slate-900">{form.title}</h3>
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-slate-500">{form.description.trim() || "No description"}</p>
                  </button>
                  <StatusChip status={form.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span>{pluralize(form.questionCount, "question")}</span>
                  <span title={formatDateTime(form.updatedAt)}>Updated {relativeTime(form.updatedAt)}</span>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button type="button" onClick={() => openForm(form)} className="btn-secondary btn-sm">
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  {form.googleFormUrl && (
                    <>
                      <a href={form.googleFormUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        {isMock ? "Preview" : "Open"}
                      </a>
                      <button type="button" onClick={() => handleCopy(form)} className="btn-secondary btn-sm">
                        {copiedId === form.id ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Copy link
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleting(form)}
                    className="btn-ghost btn-sm ml-auto text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    aria-label={`Delete ${form.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      ) : null}

      {/* Quick create card when there are forms */}
      {forms && forms.length > 0 && !searching && (
        <Link
          to="/generate"
          className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-7 text-center transition hover:border-indigo-300 hover:bg-indigo-50/40 sm:flex-row sm:gap-3"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-100">
            <FilePlus2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-sm text-slate-600">
            <span className="font-semibold text-slate-900">Create another form with AI</span> — describe it in a sentence and refine it in the editor.
          </span>
        </Link>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this form?"
        message={
          <>
            <span className="font-semibold text-slate-800">“{deleting?.title}”</span> and its {pluralize(deleting?.questionCount ?? 0, "question")} will be
            permanently removed from this app. This can't be undone.
            {deleting?.googleFormUrl && (
              <span className="mt-2 block text-xs text-slate-500">
                {isMock ? "The demo preview link" : "The Google Form in your Google account"} will stop working from this app, but we won't delete anything inside Google.
              </span>
            )}
          </>
        }
        confirmLabel={deleteBusy ? "Deleting…" : "Delete form"}
        loading={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deleteBusy) setDeleting(null);
        }}
      />
    </div>
  );
}
