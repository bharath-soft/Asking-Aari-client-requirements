import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ChevronDown,
  Clock,
  Eye,
  FilePenLine,
  History,
  ListChecks,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { QUESTION_TYPE_LABELS, type GenerationHistoryItem } from "@gfa/shared";
import { useDraft } from "../contexts/DraftContext";
import { useToast } from "../contexts/ToastContext";
import { api, getErrorMessage, isAbortError } from "../lib/api";
import { formatDateTime, pluralize, relativeTime } from "../lib/format";
import { Spinner } from "../components/Spinner";

const PROMPT_STORAGE_KEY = "gfa_generator_prompt_v1";

function countSections(item: GenerationHistoryItem): number {
  const sections = new Set<string>();
  for (const question of item.generatedFormData.questions) {
    if (question.section) sections.add(question.section.trim().toLowerCase());
  }
  return sections.size;
}

function HistorySkeleton() {
  return (
    <div className="card space-y-3 p-5">
      <div className="flex items-center gap-3">
        <div className="skeleton h-10 w-10 rounded-xl" />
        <div className="flex-1 space-y-2">
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-3 w-1/4" />
        </div>
      </div>
      <div className="skeleton h-3 w-full" />
      <div className="skeleton h-3 w-2/3" />
    </div>
  );
}

export function HistoryPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { setDraftFromGenerated } = useDraft();
  const [items, setItems] = useState<GenerationHistoryItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.history
      .list(50, controller.signal)
      .then((response) => {
        setItems(response.history);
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
  }, [refreshKey]);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  const openInEditor = (item: GenerationHistoryItem) => {
    setDraftFromGenerated(item.generatedFormData, item.id);
    toast.success(`Opened “${item.generatedFormData.title}” in the editor.`);
    navigate("/editor");
  };

  const reusePrompt = (item: GenerationHistoryItem) => {
    try {
      window.sessionStorage.setItem(PROMPT_STORAGE_KEY, item.prompt);
    } catch {
      // ignore storage failures — the prompt field will simply start empty
    }
    navigate("/generate");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600">
            <History className="h-4 w-4" aria-hidden="true" />
            Your activity
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">Generation history</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
            Every prompt you've turned into a form. Reopen any result in the editor to keep working on it, or reuse a prompt as a
            starting point.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={refresh} className="btn-icon border border-slate-200 bg-white" aria-label="Refresh history" title="Refresh">
            {loading ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          </button>
          <Link to="/generate" className="btn-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            New generation
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
            <span>
              <span className="font-semibold">Couldn't load your generation history.</span> {error}
            </span>
          </div>
          <button type="button" onClick={refresh} className="btn-secondary btn-sm self-start sm:self-auto">
            Try again
          </button>
        </div>
      )}

      {items === null && loading ? (
        <div className="space-y-3">
          <HistorySkeleton />
          <HistorySkeleton />
          <HistorySkeleton />
        </div>
      ) : items && items.length === 0 && !error ? (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-xl font-bold tracking-tight text-slate-900">No generations yet</h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
            When you generate a form with AI, it shows up here so you can reopen it, tweak it or reuse the prompt later.
          </p>
          <Link to="/generate" className="btn-primary mt-6">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Generate your first form
          </Link>
        </div>
      ) : items && items.length > 0 ? (
        <>
          <p className="text-xs font-medium text-slate-400">
            {pluralize(items.length, "generation")} · newest first
            {loading && <span className="ml-2 text-indigo-500">Refreshing…</span>}
          </p>
          <ol className={`space-y-4 ${loading ? "opacity-70 transition-opacity" : ""}`}>
            {items.map((item) => {
              const form = item.generatedFormData;
              const expanded = expandedId === item.id;
              const sections = countSections(item);
              const requiredCount = form.questions.filter((question) => question.required).length;
              return (
                <li key={item.id} className="card overflow-hidden">
                  <div className="p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex min-w-0 items-start gap-3.5">
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-sm shadow-indigo-500/25">
                          <Sparkles className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="break-words text-base font-semibold text-slate-900">{form.title}</h2>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1.5" title={formatDateTime(item.createdAt)}>
                              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              {relativeTime(item.createdAt)}
                            </span>
                            <span>{pluralize(form.questions.length, "question")}</span>
                            <span>
                              {requiredCount} required
                            </span>
                            {sections > 0 && <span>{pluralize(sections, "section")}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                        <button type="button" onClick={() => openInEditor(item)} className="btn-primary btn-sm">
                          <FilePenLine className="h-3.5 w-3.5" aria-hidden="true" />
                          Open in editor
                        </button>
                        <button type="button" onClick={() => reusePrompt(item)} className="btn-secondary btn-sm">
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Reuse prompt
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : item.id)}
                          aria-expanded={expanded}
                          aria-controls={`history-details-${item.id}`}
                          className="btn-ghost btn-sm"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          {expanded ? "Hide questions" : "View questions"}
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <blockquote className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 text-[13px] leading-relaxed text-slate-600">
                      <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">Prompt</span>
                      <span className="whitespace-pre-wrap break-words">{item.prompt}</span>
                    </blockquote>

                    {form.description.trim() && (
                      <p className="mt-3 line-clamp-2 text-[13px] leading-relaxed text-slate-500">{form.description}</p>
                    )}
                  </div>

                  {expanded && (
                    <div id={`history-details-${item.id}`} className="border-t border-slate-100 bg-slate-50/70 px-5 py-4">
                      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <ListChecks className="h-4 w-4 text-indigo-500" aria-hidden="true" />
                        Questions in this form
                      </div>
                      <ol className="space-y-2">
                        {form.questions.map((question, index) => (
                          <li
                            key={`${item.id}-${index}`}
                            className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm sm:flex-row sm:items-start sm:gap-3"
                          >
                            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-500">
                              {index + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="break-words font-medium text-slate-800">
                                {question.text}
                                {question.required && <span className="ml-1 text-rose-600" title="Required">*</span>}
                              </p>
                              {question.options.length > 0 && (
                                <p className="mt-1 break-words text-xs text-slate-500">{question.options.join(" · ")}</p>
                              )}
                              {question.type === "LINEAR_SCALE" && question.scale && (
                                <p className="mt-1 text-xs text-slate-500">
                                  Scale {question.scale.min}–{question.scale.max}
                                  {question.scale.lowLabel ? ` · ${question.scale.lowLabel}` : ""}
                                  {question.scale.highLabel ? ` → ${question.scale.highLabel}` : ""}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
                              {question.section && (
                                <span className="chip border border-violet-200 bg-violet-50 text-violet-700">{question.section}</span>
                              )}
                              <span className="chip border border-slate-200 bg-slate-50 text-slate-600">
                                {QUESTION_TYPE_LABELS[question.type]}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </div>
  );
}
