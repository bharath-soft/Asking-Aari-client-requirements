import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  FilePenLine,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  MAX_QUESTIONS,
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  normalizeFormDefinition,
  validateFormDefinition,
  type QuestionType,
  type ValidationIssue,
} from "@gfa/shared";
import { useAuth } from "../contexts/AuthContext";
import { useDraft } from "../contexts/DraftContext";
import { useToast } from "../contexts/ToastContext";
import { api, getErrorMessage, isAbortError, isApiError } from "../lib/api";
import {
  changeQuestionType,
  collectSections,
  createDraftQuestion,
  makeClientId,
  moveItem,
  toFormDefinition,
  type DraftQuestion,
  type EditorDraft,
} from "../lib/draft";
import { pluralize } from "../lib/format";
import { FormPreview } from "../components/FormPreview";
import { PageLoader, Spinner } from "../components/Spinner";
import { QuestionEditor } from "../components/editor/QuestionEditor";
import { PublishSuccessModal, type PublishResult } from "../components/editor/PublishSuccessModal";

const TYPE_ABBR: Record<QuestionType, string> = {
  SHORT_ANSWER: "SA",
  PARAGRAPH: "PA",
  MULTIPLE_CHOICE: "MC",
  CHECKBOX: "CB",
  DROPDOWN: "DD",
  LINEAR_SCALE: "LS",
  DATE: "DT",
};

function buildErrorMap(issues: ValidationIssue[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path || "form";
    if (!(key in map)) map[key] = issue.message;
  }
  return map;
}

function errorsForQuestion(allErrors: Record<string, string>, index: number): Record<string, string> {
  const prefix = `questions.${index}.`;
  const result: Record<string, string> = {};
  for (const [key, message] of Object.entries(allErrors)) {
    if (key === `questions.${index}`) result.form = message;
    else if (key.startsWith(prefix)) result[key.slice(prefix.length)] = message;
  }
  return result;
}

function describeIssue(issue: ValidationIssue): string {
  const parts = issue.path.split(".");
  if (parts[0] === "title") return `Form title — ${issue.message}`;
  if (parts[0] === "description") return `Description — ${issue.message}`;
  if (parts[0] === "questions" && parts[1] !== undefined) {
    const questionNumber = Number(parts[1]) + 1;
    if (!Number.isFinite(questionNumber)) return issue.message;
    let field = "";
    if (parts[2] === "text") field = "question text";
    else if (parts[2] === "options") field = parts[3] !== undefined ? `option ${Number(parts[3]) + 1}` : "options";
    else if (parts[2] === "scale") field = "scale";
    else if (parts[2] === "section") field = "section";
    return `Question ${questionNumber}${field ? ` (${field})` : ""} — ${issue.message}`;
  }
  return issue.message;
}

interface AddQuestionMenuProps {
  onAdd: (type: QuestionType) => void;
  disabled?: boolean;
}

function AddQuestionMenu({ onAdd, disabled = false }: AddQuestionMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={disabled}
        className="btn-primary btn-sm sm:px-4 sm:py-2.5"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add question
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Question types"
          className="absolute right-0 z-40 mt-2 w-60 origin-top-right animate-scale-in rounded-xl border border-slate-200 bg-white p-1.5 shadow-lift"
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Choose a question type</p>
          {QUESTION_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onAdd(type);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-800"
            >
              <span className="inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-bold tracking-wide text-slate-500">
                {TYPE_ABBR[type]}
              </span>
              {QUESTION_TYPE_LABELS[type]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface LoadErrorProps {
  message: string;
  hasDraft: boolean;
  onRetry: () => void;
  onBack: () => void;
  onOpenDraft: () => void;
  onNew: () => void;
}

function LoadErrorState({ message, hasDraft, onRetry, onBack, onOpenDraft, onNew }: LoadErrorProps) {
  return (
    <div className="card mx-auto max-w-lg p-7 text-center sm:p-9">
      <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-900">We couldn't open that form</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">{message}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onBack} className="btn-secondary">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to dashboard
        </button>
        <button type="button" onClick={onRetry} className="btn-secondary">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Try again
        </button>
        {hasDraft && (
          <button type="button" onClick={onOpenDraft} className="btn-primary">
            Open my current draft
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {!hasDraft && (
          <button type="button" onClick={onNew} className="btn-primary">
            Start a new form
          </button>
        )}
      </div>
    </div>
  );
}

interface EditorWorkspaceProps {
  draft: EditorDraft;
  integrationMode: "mock" | "live";
  generatedInfo: { provider: string; model: string } | null;
  onPublished: (result: PublishResult) => void;
}

function EditorWorkspace({ draft, integrationMode, generatedInfo, onPublished }: EditorWorkspaceProps) {
  const { updateDraft, markSaved, markPublished } = useDraft();
  const toast = useToast();

  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<{ code: string; message: string } | null>(null);
  const [generatedBanner, setGeneratedBanner] = useState(generatedInfo);
  const publishErrorRef = useRef<HTMLDivElement>(null);

  const payload = useMemo(() => toFormDefinition(draft), [draft]);
  const signature = useMemo(() => JSON.stringify(payload), [payload]);
  const validation = useMemo(() => validateFormDefinition(payload), [payload]);
  const currentErrorMap = useMemo(
    () => (validation.success ? {} : buildErrorMap(validation.issues)),
    [validation],
  );
  const visibleErrors = showErrors ? currentErrorMap : {};
  const issues = validation.success ? [] : validation.issues;

  const [savedSignature, setSavedSignature] = useState<string>(() => signature);
  const signatureRef = useRef(signature);
  signatureRef.current = signature;
  const previousFormIdRef = useRef<string | null>(draft.formId);
  useEffect(() => {
    if (previousFormIdRef.current !== draft.formId) {
      previousFormIdRef.current = draft.formId;
      setSavedSignature(signatureRef.current);
    }
  }, [draft.formId]);
  const isDirty = signature !== savedSignature;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const patchQuestion = useCallback(
    (clientId: string, patch: Partial<DraftQuestion>) => {
      updateDraft((current) => ({
        ...current,
        questions: current.questions.map((question) => (question.clientId === clientId ? { ...question, ...patch } : question)),
      }));
    },
    [updateDraft],
  );

  const handleTypeChange = useCallback(
    (clientId: string, type: QuestionType) => {
      updateDraft((current) => ({
        ...current,
        questions: current.questions.map((question) =>
          question.clientId === clientId ? changeQuestionType(question, type) : question,
        ),
      }));
    },
    [updateDraft],
  );

  const scrollToQuestion = (clientId: string) => {
    window.setTimeout(() => {
      document.getElementById(`question-${clientId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 70);
  };

  const handleAddQuestion = (type: QuestionType) => {
    if (draft.questions.length >= MAX_QUESTIONS) {
      toast.info(`A form can have at most ${MAX_QUESTIONS} questions.`);
      return;
    }
    const question = createDraftQuestion(type);
    updateDraft((current) => ({ ...current, questions: [...current.questions, question] }));
    setPendingFocusId(question.clientId);
    setMobileTab("edit");
    scrollToQuestion(question.clientId);
  };

  const handleDuplicate = (clientId: string) => {
    if (draft.questions.length >= MAX_QUESTIONS) {
      toast.info(`A form can have at most ${MAX_QUESTIONS} questions.`);
      return;
    }
    const source = draft.questions.find((question) => question.clientId === clientId);
    if (!source) return;
    const copy: DraftQuestion = {
      ...source,
      clientId: makeClientId(),
      options: [...source.options],
      scale: { ...source.scale },
    };
    updateDraft((current) => {
      const index = current.questions.findIndex((question) => question.clientId === clientId);
      if (index < 0) return current;
      const next = [...current.questions];
      next.splice(index + 1, 0, copy);
      return { ...current, questions: next };
    });
    setPendingFocusId(copy.clientId);
    setMobileTab("edit");
    scrollToQuestion(copy.clientId);
  };

  const handleDelete = (clientId: string) => {
    if (draft.questions.length <= 1) {
      toast.info("A form needs at least one question.");
      return;
    }
    updateDraft((current) => ({
      ...current,
      questions: current.questions.filter((question) => question.clientId !== clientId),
    }));
  };

  const handleMove = (clientId: string, direction: -1 | 1) => {
    updateDraft((current) => {
      const from = current.questions.findIndex((question) => question.clientId === clientId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= current.questions.length) return current;
      return { ...current, questions: moveItem(current.questions, from, to) };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    updateDraft((current) => {
      const from = current.questions.findIndex((question) => question.clientId === active.id);
      const to = current.questions.findIndex((question) => question.clientId === over.id);
      if (from < 0 || to < 0) return current;
      return { ...current, questions: moveItem(current.questions, from, to) };
    });
  };

  const validateBeforeAction = (): boolean => {
    setShowErrors(true);
    if (!validation.success) {
      const first = validation.issues[0];
      toast.error(first ? `Please fix the form before continuing — ${describeIssue(first)}` : "Please fix the highlighted issues before continuing.");
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('[data-editor-error="true"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (saving || publishing) return;
    setServerError(null);
    setPublishError(null);
    if (!validateBeforeAction() || !validation.success) return;
    const clean = normalizeFormDefinition(validation.data);
    const wasNew = !draft.formId;
    setSaving(true);
    try {
      const saved = wasNew
        ? (await api.forms.createDraft(clean)).form
        : (
            await api.forms.update(draft.formId as string, {
              title: clean.title,
              description: clean.description,
              questions: clean.questions,
            })
          ).form;
      markSaved(saved);
      setSavedSignature(signature);
      if (wasNew) setShowErrors(false);
      toast.success(wasNew ? "Draft saved. You can find it on your dashboard." : "Changes saved.");
    } catch (error) {
      if (isApiError(error) && error.code === "NOT_FOUND") {
        updateDraft((current) => ({ ...current, formId: null, status: null, googleFormUrl: null }));
        setServerError(
          "The saved form no longer exists, so your work wasn't saved there. Your draft is still here — save again to create a new copy.",
        );
      } else if (isApiError(error) && error.code === "VALIDATION_ERROR") {
        setServerError(error.message);
        setShowErrors(true);
      } else {
        setServerError(getErrorMessage(error));
      }
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (saving || publishing) return;
    setServerError(null);
    setPublishError(null);
    if (!validateBeforeAction() || !validation.success) return;
    const clean = normalizeFormDefinition(validation.data);
    setPublishing(true);
    try {
      const result = await api.forms.createGoogle(clean, {
        generationId: draft.generationId,
        formId: draft.formId,
      });
      markPublished(result.form);
      setSavedSignature(signature);
      setShowErrors(false);
      onPublished({ form: result.form, url: result.googleFormUrl });
    } catch (error) {
      const code = isApiError(error) ? error.code : "UNKNOWN";
      setPublishError({ code, message: getErrorMessage(error) });
      if (code === "VALIDATION_ERROR") setShowErrors(true);
      window.requestAnimationFrame(() => publishErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
    } finally {
      setPublishing(false);
    }
  };

  const sectionSuggestions = useMemo(() => collectSections(draft), [draft]);
  const sectionCount = useMemo(() => {
    const seen = new Set<string>();
    for (const question of draft.questions) {
      const section = question.section.trim().toLowerCase();
      if (section) seen.add(section);
    }
    return seen.size;
  }, [draft.questions]);

  const isMock = integrationMode === "mock";
  const titleError = visibleErrors.title;
  const descriptionError = visibleErrors.description;
  const questionsArrayError = visibleErrors.questions;
  const googleAuthIssue =
    publishError !== null &&
    ["GOOGLE_NOT_CONNECTED", "GOOGLE_RECONNECT_REQUIRED", "GOOGLE_INSUFFICIENT_SCOPE", "GOOGLE_PERMISSION_DENIED"].includes(
      publishError.code,
    );

  const publishLabel = publishing
    ? isMock
      ? "Creating preview…"
      : "Publishing…"
    : isMock
      ? "Create Google Form"
      : "Publish to Google Forms";

  return (
    <>
      {/* Sticky action bar */}
      <div className="sticky top-14 z-20 -mx-4 -mt-6 mb-6 border-b border-slate-200 bg-slate-50/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:-mt-8 lg:top-0 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
            <Link to="/" className="btn-ghost btn-sm -ml-2 text-slate-600">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Dashboard
            </Link>
            <span className="hidden text-slate-300 md:inline" aria-hidden="true">
              /
            </span>
            <span className="hidden max-w-[220px] truncate text-sm font-semibold text-slate-700 md:inline">
              {draft.title.trim() || "Untitled form"}
            </span>
            <span
              className={`chip border ${
                draft.status === "created"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${draft.status === "created" ? "bg-emerald-500" : "bg-slate-400"}`}
                aria-hidden="true"
              />
              {draft.status === "created" ? "Published" : draft.formId ? "Draft saved" : "New draft"}
            </span>
            {isDirty ? (
              <span className="chip border border-amber-200 bg-amber-50 text-amber-800" title="You have edits that aren't saved yet">
                Unsaved changes
              </span>
            ) : draft.formId ? (
              <span className="chip border border-emerald-200 bg-emerald-50 text-emerald-700">
                <Check className="h-3 w-3" aria-hidden="true" />
                Saved
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {draft.googleFormUrl && (
              <a
                href={draft.googleFormUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost btn-sm text-indigo-700 hover:bg-indigo-50"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {isMock ? "Open preview" : "Open in Google Forms"}
              </a>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || publishing}
              className="btn-secondary btn-sm sm:px-4 sm:py-2.5"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              {saving ? "Saving…" : draft.formId ? "Save changes" : "Save draft"}
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing || saving}
              className="btn-primary btn-sm sm:px-4 sm:py-2.5"
            >
              {publishing ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" aria-hidden="true" />}
              {publishLabel}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {generatedBanner && (
          <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
            <Sparkles className="mt-0.5 h-4.5 w-4.5 shrink-0 text-indigo-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {generatedBanner.provider === "mock"
                  ? "Your draft was generated with the built-in template engine"
                  : `Generated with ${generatedBanner.model || "AI"}`}
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-indigo-800/90">
                Review the questions, adjust anything you like, then save a draft or create the Google Form.
                {generatedBanner.provider === "mock" &&
                  " Add an AI API key on the server for free-form AI generation in any language."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGeneratedBanner(null)}
              className="rounded-md p-1 text-indigo-400 transition hover:bg-indigo-100 hover:text-indigo-700"
              aria-label="Dismiss generated notice"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {serverError && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
            <p className="min-w-0 flex-1 leading-snug">{serverError}</p>
            <button
              type="button"
              onClick={() => setServerError(null)}
              className="rounded-md p-1 text-rose-400 transition hover:bg-rose-100 hover:text-rose-700"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {publishError && (
          <div
            ref={publishErrorRef}
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 sm:flex-row sm:items-start sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">
                  {isMock ? "We couldn't create the form" : "Google Forms couldn't create your form"}
                </p>
                <p className="mt-0.5 leading-snug">{publishError.message}</p>
                {googleAuthIssue && (
                  <p className="mt-1.5 text-[13px] text-rose-700">
                    Your draft is safe. Reconnect your Google account with Forms access, then try publishing again.
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
              {googleAuthIssue && (
                <a href="/api/auth/google?next=%2Feditor" className="btn-secondary btn-sm">
                  Reconnect Google
                </a>
              )}
              <button
                type="button"
                onClick={() => setPublishError(null)}
                className="rounded-md p-1 text-rose-400 transition hover:bg-rose-100 hover:text-rose-700"
                aria-label="Dismiss publishing error"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {showErrors && issues.length > 0 && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">
                  Please fix {pluralize(issues.length, "issue")} before saving or publishing
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13px] leading-relaxed text-rose-700">
                  {issues.slice(0, 4).map((issue, index) => (
                    <li key={`${issue.path}-${index}`}>{describeIssue(issue)}</li>
                  ))}
                  {issues.length > 4 && <li>…and {issues.length - 4} more</li>}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile edit/preview switch */}
      <div className="mt-5 flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm xl:hidden" role="tablist" aria-label="Editor view">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "edit"}
          onClick={() => setMobileTab("edit")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
            mobileTab === "edit" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <FilePenLine className="h-4 w-4" aria-hidden="true" />
          Edit
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "preview"}
          onClick={() => setMobileTab("preview")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
            mobileTab === "preview" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          Preview
        </button>
      </div>

      <div className="mt-4 grid gap-6 xl:mt-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        {/* Editing column */}
        <div className={`${mobileTab === "edit" ? "block" : "hidden"} min-w-0 space-y-5 xl:block`}>
          {/* Form details */}
          <div className="card overflow-hidden">
            <div className="h-2 bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500" aria-hidden="true" />
            <div className="space-y-4 p-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                <FilePenLine className="h-3.5 w-3.5" aria-hidden="true" />
                Form details
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="form-title" className="label-base mb-0">
                    Form title
                  </label>
                  <span className="text-xs tabular-nums text-slate-400">{draft.title.length} / 200</span>
                </div>
                <input
                  id="form-title"
                  type="text"
                  value={draft.title}
                  onChange={(event) => updateDraft((current) => ({ ...current, title: event.target.value }))}
                  maxLength={200}
                  placeholder="Untitled form"
                  data-editor-error={titleError ? "true" : undefined}
                  aria-invalid={titleError ? true : undefined}
                  aria-describedby={titleError ? "form-title-error" : undefined}
                  className={`input-base mt-1.5 text-lg font-semibold ${titleError ? "input-error" : ""}`}
                />
                {titleError && (
                  <p id="form-title-error" className="mt-1.5 text-[13px] font-medium text-rose-600">
                    {titleError}
                  </p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="form-description" className="label-base mb-0">
                    Description <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <span className="text-xs tabular-nums text-slate-400">{draft.description.length} / 2,000</span>
                </div>
                <textarea
                  id="form-description"
                  value={draft.description}
                  onChange={(event) => updateDraft((current) => ({ ...current, description: event.target.value }))}
                  rows={3}
                  maxLength={2000}
                  placeholder="Tell respondents what this form is about and why their response matters."
                  data-editor-error={descriptionError ? "true" : undefined}
                  aria-invalid={descriptionError ? true : undefined}
                  aria-describedby={descriptionError ? "form-description-error" : undefined}
                  className={`input-base mt-1.5 resize-y leading-relaxed ${descriptionError ? "input-error" : ""}`}
                />
                {descriptionError && (
                  <p id="form-description-error" className="mt-1.5 text-[13px] font-medium text-rose-600">
                    {descriptionError}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Questions header */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                Questions
                <span className="chip bg-slate-100 text-slate-600">{draft.questions.length}</span>
              </h2>
              <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-slate-500">
                Drag the handle or use the arrows to reorder. Questions with the same section are grouped together; a new section
                becomes a page break in Google Forms.
              </p>
            </div>
            <AddQuestionMenu onAdd={handleAddQuestion} disabled={draft.questions.length >= MAX_QUESTIONS} />
          </div>

          {questionsArrayError && showErrors && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[13px] font-medium text-rose-700">
              {questionsArrayError}
            </p>
          )}

          {/* Questions list */}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={draft.questions.map((question) => question.clientId)} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">
                {draft.questions.map((question, index) => (
                  <QuestionEditor
                    key={question.clientId}
                    question={question}
                    index={index}
                    total={draft.questions.length}
                    errors={errorsForQuestion(visibleErrors, index)}
                    autoFocus={pendingFocusId === question.clientId}
                    onChange={(patch) => patchQuestion(question.clientId, patch)}
                    onTypeChange={(type) => handleTypeChange(question.clientId, type)}
                    onDuplicate={() => handleDuplicate(question.clientId)}
                    onDelete={() => handleDelete(question.clientId)}
                    onMove={(direction) => handleMove(question.clientId, direction)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          <datalist id="editor-section-suggestions">
            {sectionSuggestions.map((section) => (
              <option key={section} value={section} />
            ))}
          </datalist>

          {draft.questions.length < MAX_QUESTIONS && (
            <button
              type="button"
              onClick={() => handleAddQuestion("SHORT_ANSWER")}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-3.5 text-sm font-semibold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add a question
            </button>
          )}
        </div>

        {/* Preview column */}
        <div className={`${mobileTab === "preview" ? "block" : "hidden"} min-w-0 xl:block`}>
          <div className="xl:sticky xl:top-24">
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Eye className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                Live preview
              </h2>
              <span className="text-xs text-slate-400">
                {pluralize(draft.questions.length, "question")}
                {sectionCount > 0 ? ` · ${pluralize(sectionCount, "section")}` : ""}
              </span>
            </div>
            <div className="scrollbar-thin xl:max-h-[calc(100vh-8rem)] xl:overflow-y-auto xl:pr-1 xl:pb-2">
              <FormPreview form={payload} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function EditorPage() {
  const [searchParams] = useSearchParams();
  const formIdParam = searchParams.get("formId");
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { config } = useAuth();
  const { hydrated, draft, openSavedForm, ensureDraft, resetDraft } = useDraft();

  const [loadState, setLoadState] = useState<{ status: "idle" | "loading" | "error"; message?: string }>({ status: "idle" });
  const [retryKey, setRetryKey] = useState(0);
  const [publishResult, setPublishResult] = useState<PublishResult | null>(null);

  const hasDraft = draft !== null;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    if (!hydrated) return;
    if (formIdParam) {
      // Read the latest draft through a ref so that changes to the draft (e.g. resetting it while
      // navigating away from a missing form) never re-trigger this fetch.
      const currentDraft = draftRef.current;
      if (currentDraft && currentDraft.formId === formIdParam) {
        setLoadState((prev) => (prev.status === "idle" ? prev : { status: "idle" }));
        return;
      }
      const controller = new AbortController();
      setLoadState({ status: "loading" });
      api.forms
        .get(formIdParam, controller.signal)
        .then((response) => {
          if (controller.signal.aborted) return;
          openSavedForm(response.form);
          setLoadState({ status: "idle" });
          navigate("/editor", { replace: true });
        })
        .catch((error) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          if (isApiError(error) && error.status === 404) {
            setLoadState({ status: "error", message: "This form doesn't exist anymore. It may have been deleted." });
          } else {
            setLoadState({ status: "error", message: getErrorMessage(error) });
          }
        });
      return () => controller.abort();
    }
    ensureDraft();
    setLoadState((prev) => (prev.status === "idle" ? prev : { status: "idle" }));
  }, [formIdParam, hydrated, retryKey, openSavedForm, ensureDraft, navigate]);

  const integrationMode = config?.integrationMode ?? "mock";
  const generatedInfo = useMemo(() => {
    const state = location.state as { generated?: boolean; provider?: string; model?: string } | null;
    return state?.generated ? { provider: state.provider ?? "mock", model: state.model ?? "" } : null;
  }, [location.state]);

  let content: ReactNode;
  if (!hydrated) {
    content = <PageLoader label="Opening the editor…" />;
  } else if (formIdParam && loadState.status === "error") {
    content = (
      <LoadErrorState
        message={loadState.message ?? "Something went wrong while loading this form."}
        hasDraft={hasDraft}
        onRetry={() => setRetryKey((key) => key + 1)}
        onBack={() => navigate("/")}
        onOpenDraft={() => navigate("/editor", { replace: true })}
        onNew={() => {
          resetDraft();
          navigate("/editor", { replace: true });
        }}
      />
    );
  } else if (formIdParam && (loadState.status === "loading" || !draft || draft.formId !== formIdParam)) {
    content = <PageLoader label="Loading your form…" />;
  } else if (!draft) {
    content = <PageLoader label="Preparing a blank draft…" />;
  } else {
    content = (
      <EditorWorkspace
        draft={draft}
        integrationMode={integrationMode}
        generatedInfo={generatedInfo}
        onPublished={(result) => setPublishResult(result)}
      />
    );
  }

  return (
    <>
      {content}
      <PublishSuccessModal
        result={publishResult}
        integrationMode={integrationMode}
        onClose={() => setPublishResult(null)}
        onGoDashboard={() => {
          setPublishResult(null);
          navigate("/");
        }}
        onCopyFeedback={(copied) => {
          if (copied) toast.success("Link copied to clipboard.");
          else toast.error("Couldn't copy the link. Select the link and copy it manually.");
        }}
      />
    </>
  );
}
