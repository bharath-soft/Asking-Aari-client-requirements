import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  BookOpenCheck,
  Briefcase,
  CalendarDays,
  Check,
  ChevronDown,
  GraduationCap,
  Lightbulb,
  ListChecks,
  MessageSquareHeart,
  RotateCcw,
  School,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import {
  COMPLEXITY_LEVELS,
  FORM_TEMPLATES,
  FORM_TEMPLATE_MAP,
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  TEMPLATE_IDS,
  type Complexity,
  type GenerationOptions,
  type QuestionType,
  type TemplateId,
} from "@gfa/shared";
import { useDraft } from "../contexts/DraftContext";
import { useToast } from "../contexts/ToastContext";
import { api, getErrorMessage } from "../lib/api";
import { Spinner } from "../components/Spinner";

const PROMPT_STORAGE_KEY = "gfa_generator_prompt_v1";
const MAX_PROMPT_LENGTH = 4000;

const TEMPLATE_ICONS = {
  "graduation-cap": GraduationCap,
  users: Users,
  "calendar-days": CalendarDays,
  "message-square-heart": MessageSquareHeart,
  "list-checks": ListChecks,
  school: School,
  briefcase: Briefcase,
  "book-open-check": BookOpenCheck,
} as const;

const LANGUAGES = ["English", "Tamil", "Hindi", "Spanish", "French", "German", "Arabic", "Portuguese", "Japanese"];

const LOADING_STEPS = [
  "Understanding your prompt…",
  "Designing the questions…",
  "Structuring sections and required fields…",
];

const TIPS = [
  "Name the audience — e.g. “for college students” or “for a retail store”.",
  "Mention the mix you want — e.g. “10 five-point rating questions and one paragraph question”.",
  "Say which questions are required, or ask for “80% of questions required”.",
  "Ask for sections to keep long forms organised into pages.",
  "Request a language such as Tamil or Hindi for localized forms.",
];

interface AdvancedState {
  language: string;
  questionCount: string;
  sections: string;
  requiredPercentage: string;
  audience: string;
  complexity: "" | Complexity;
  categories: string;
}

const EMPTY_ADVANCED: AdvancedState = {
  language: "",
  questionCount: "",
  sections: "",
  requiredPercentage: "",
  audience: "",
  complexity: "",
  categories: "",
};

function readStoredPrompt(): string {
  try {
    return window.sessionStorage.getItem(PROMPT_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeStoredPrompt(value: string): void {
  try {
    window.sessionStorage.setItem(PROMPT_STORAGE_KEY, value);
  } catch {
    // ignore storage failures
  }
}

export function GeneratorPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { setDraftFromGenerated } = useDraft();

  const [prompt, setPrompt] = useState<string>(() => readStoredPrompt());
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advanced, setAdvanced] = useState<AdvancedState>(EMPTY_ADVANCED);
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>([]);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const errorRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    writeStoredPrompt(prompt);
  }, [prompt]);

  useEffect(() => {
    if (!submitting) {
      setLoadingStep(0);
      return;
    }
    const timer = setInterval(() => {
      setLoadingStep((step) => Math.min(step + 1, LOADING_STEPS.length - 1));
    }, 1700);
    return () => clearInterval(timer);
  }, [submitting]);

  const activeTemplate = selectedTemplate ? FORM_TEMPLATE_MAP[selectedTemplate] : null;

  const promptLength = prompt.trim().length;
  const promptTooLong = prompt.length > MAX_PROMPT_LENGTH;

  const selectTemplate = (id: TemplateId) => {
    const template = FORM_TEMPLATE_MAP[id];
    setSelectedTemplate(id);
    setPrompt(template.defaultPrompt);
    setPromptError(null);
    setError(null);
  };

  const clearTemplate = () => {
    setSelectedTemplate(null);
  };

  const resetAll = () => {
    setSelectedTemplate(null);
    setPrompt("");
    setAdvanced(EMPTY_ADVANCED);
    setQuestionTypes([]);
    setPromptError(null);
    setError(null);
    promptRef.current?.focus();
  };

  const toggleQuestionType = (type: QuestionType) => {
    setQuestionTypes((current) => (current.includes(type) ? current.filter((item) => item !== type) : [...current, type]));
  };

  const setField = <K extends keyof AdvancedState>(key: K, value: AdvancedState[K]) => {
    setAdvanced((current) => ({ ...current, [key]: value }));
  };

  const activeAdvancedCount = useMemo(() => {
    let count = 0;
    if (advanced.language.trim()) count += 1;
    if (advanced.questionCount.trim()) count += 1;
    if (advanced.sections.trim()) count += 1;
    if (advanced.requiredPercentage.trim()) count += 1;
    if (advanced.audience.trim()) count += 1;
    if (advanced.complexity) count += 1;
    if (advanced.categories.trim()) count += 1;
    if (questionTypes.length > 0) count += 1;
    return count;
  }, [advanced, questionTypes]);

  const buildOptions = (): { options: GenerationOptions | null; error: string | null } => {
    const options: GenerationOptions = {};
    if (selectedTemplate) options.template = selectedTemplate;

    const language = advanced.language.trim();
    if (language) {
      if (language.length < 2 || language.length > 30) return { options: null, error: "Language must be between 2 and 30 characters." };
      options.language = language;
    }

    const parseInteger = (raw: string, label: string, min: number, max: number): number | string => {
      const value = Number(raw);
      if (!Number.isInteger(value) || value < min || value > max) {
        return `${label} must be a whole number between ${min} and ${max}.`;
      }
      return value;
    };

    if (advanced.questionCount.trim()) {
      const parsed = parseInteger(advanced.questionCount.trim(), "Question count", 1, 50);
      if (typeof parsed === "string") return { options: null, error: parsed };
      options.questionCount = parsed;
    }
    if (advanced.sections.trim()) {
      const parsed = parseInteger(advanced.sections.trim(), "Number of sections", 1, 10);
      if (typeof parsed === "string") return { options: null, error: parsed };
      options.sections = parsed;
    }
    if (advanced.requiredPercentage.trim()) {
      const parsed = parseInteger(advanced.requiredPercentage.trim(), "Required percentage", 0, 100);
      if (typeof parsed === "string") return { options: null, error: parsed };
      options.requiredPercentage = parsed;
    }
    const audience = advanced.audience.trim();
    if (audience) {
      if (audience.length > 100) return { options: null, error: "Audience must be 100 characters or fewer." };
      options.audience = audience;
    }
    if (advanced.complexity) options.complexity = advanced.complexity;

    const categories = advanced.categories
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (categories.length > 0) {
      if (categories.length > 10) return { options: null, error: "Please list at most 10 categories." };
      if (categories.some((item) => item.length > 60)) return { options: null, error: "Each category must be 60 characters or fewer." };
      options.categories = categories;
    }
    if (questionTypes.length > 0) options.questionTypes = questionTypes;

    return { options: Object.keys(options).length > 0 ? options : null, error: null };
  };

  const showError = (message: string) => {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    const trimmed = prompt.trim();
    if (trimmed.length < 10) {
      setPromptError("Please describe the form you want to create (at least 10 characters).");
      promptRef.current?.focus();
      return;
    }
    if (prompt.length > MAX_PROMPT_LENGTH) {
      setPromptError(`Prompt must be ${MAX_PROMPT_LENGTH.toLocaleString()} characters or fewer.`);
      promptRef.current?.focus();
      return;
    }
    setPromptError(null);

    const { options, error: optionsError } = buildOptions();
    if (optionsError) {
      setAdvancedOpen(true);
      showError(optionsError);
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.ai.generate(options ? { prompt: trimmed, options } : { prompt: trimmed });
      setDraftFromGenerated(result.form, result.generationId);
      writeStoredPrompt(trimmed);
      toast.success(
        result.provider === "mock"
          ? `Generated “${result.form.title}” with the built-in template engine.`
          : `Generated “${result.form.title}” with ${result.model}.`,
      );
      navigate("/editor", { state: { generated: true, provider: result.provider, model: result.model } });
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            AI form generator
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">What form do you need?</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
            Describe it in your own words or start from a template. You'll get an editable draft in seconds.
          </p>
        </div>
        <button type="button" onClick={resetAll} className="btn-ghost self-start sm:self-auto" disabled={submitting}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Start over
        </button>
      </div>

      {error && (
        <div
          ref={errorRef}
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">We couldn't generate your form</p>
            <p className="mt-0.5 leading-snug">{error}</p>
          </div>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <form onSubmit={handleSubmit} noValidate className="card min-w-0 p-5 sm:p-6">
          {/* Prompt */}
          <div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="prompt" className="label-base mb-0 text-[15px] font-semibold text-slate-900">
                Describe your form
              </label>
              <span className={`text-xs font-medium tabular-nums ${promptTooLong ? "text-rose-600" : "text-slate-400"}`}>
                {prompt.length.toLocaleString()} / {MAX_PROMPT_LENGTH.toLocaleString()}
              </span>
            </div>
            <textarea
              ref={promptRef}
              id="prompt"
              name="prompt"
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value);
                if (promptError) setPromptError(null);
              }}
              rows={6}
              maxLength={MAX_PROMPT_LENGTH + 200}
              placeholder="Example: Create a parent-teacher meeting feedback form for parents with 8 questions covering communication, teaching quality and support. Make the first three questions required."
              aria-invalid={promptError ? true : undefined}
              aria-describedby={promptError ? "prompt-error" : "prompt-help"}
              className={`input-base mt-2 resize-y text-[15px] leading-relaxed ${promptError ? "input-error" : ""}`}
            />
            {promptError ? (
              <p id="prompt-error" role="alert" className="mt-1.5 text-[13px] font-medium text-rose-600">
                {promptError}
              </p>
            ) : (
              <p id="prompt-help" className="mt-1.5 text-[13px] text-slate-500">
                Include the audience, number of questions, question types, sections, language and which questions should be required.
              </p>
            )}
          </div>

          {/* Templates */}
          <div className="mt-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-slate-900">Start from a template</h2>
                <p className="mt-0.5 text-[13px] text-slate-500">Pick one to prefill a proven prompt — you can edit it before generating.</p>
              </div>
              {activeTemplate && (
                <span className="chip border border-indigo-200 bg-indigo-50 text-indigo-700">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {activeTemplate.name}
                  <button
                    type="button"
                    onClick={clearTemplate}
                    className="ml-0.5 rounded-full p-0.5 hover:bg-indigo-100"
                    aria-label="Clear selected template"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </span>
              )}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {FORM_TEMPLATES.map((template) => {
                const Icon = TEMPLATE_ICONS[template.icon];
                const selected = selectedTemplate === template.id;
                return (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => selectTemplate(template.id)}
                    aria-pressed={selected}
                    className={`group flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-indigo-500 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-500/20"
                        : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-soft"
                    }`}
                  >
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition ${
                        selected ? "bg-indigo-600 text-white" : "bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100"
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <span className="text-[13.5px] font-semibold leading-tight text-slate-900">{template.name}</span>
                    <span className="line-clamp-2 text-xs leading-relaxed text-slate-500">{template.description}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Advanced options */}
          <div className="mt-7 rounded-xl border border-slate-200 bg-slate-50/60">
            <button
              type="button"
              onClick={() => setAdvancedOpen((open) => !open)}
              aria-expanded={advancedOpen}
              aria-controls="advanced-options"
              className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-left transition hover:bg-slate-100/70"
            >
              <span className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
                Advanced options
                {activeAdvancedCount > 0 && (
                  <span className="chip bg-indigo-100 text-indigo-700">{activeAdvancedCount} set</span>
                )}
                <span className="hidden text-xs font-normal text-slate-500 sm:inline">Optional overrides for count, language, sections and more</span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${advancedOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>

            {advancedOpen && (
              <div id="advanced-options" className="space-y-5 border-t border-slate-200 px-4 py-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label htmlFor="opt-template" className="label-base">
                      Template
                    </label>
                    <select
                      id="opt-template"
                      className="input-base"
                      value={selectedTemplate ?? ""}
                      onChange={(event) => {
                        const value = event.target.value as TemplateId | "";
                        if (!value) {
                          setSelectedTemplate(null);
                          return;
                        }
                        setSelectedTemplate(value);
                        if (!prompt.trim() || prompt.trim() === FORM_TEMPLATE_MAP[value].defaultPrompt) {
                          setPrompt(FORM_TEMPLATE_MAP[value].defaultPrompt);
                        }
                      }}
                    >
                      <option value="">Detect from prompt</option>
                      {TEMPLATE_IDS.map((id) => (
                        <option key={id} value={id}>
                          {FORM_TEMPLATE_MAP[id].name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="opt-language" className="label-base">
                      Language
                    </label>
                    <input
                      id="opt-language"
                      list="language-options"
                      className="input-base"
                      value={advanced.language}
                      onChange={(event) => setField("language", event.target.value)}
                      placeholder="Auto (English offline)"
                      autoComplete="off"
                    />
                    <datalist id="language-options">
                      {LANGUAGES.map((language) => (
                        <option key={language} value={language} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label htmlFor="opt-audience" className="label-base">
                      Audience
                    </label>
                    <input
                      id="opt-audience"
                      className="input-base"
                      value={advanced.audience}
                      onChange={(event) => setField("audience", event.target.value)}
                      placeholder="e.g. College students"
                      maxLength={100}
                    />
                  </div>

                  <div>
                    <label htmlFor="opt-count" className="label-base">
                      Number of questions
                    </label>
                    <input
                      id="opt-count"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={50}
                      step={1}
                      className="input-base"
                      value={advanced.questionCount}
                      onChange={(event) => setField("questionCount", event.target.value)}
                      placeholder="Auto (1–50)"
                    />
                  </div>

                  <div>
                    <label htmlFor="opt-sections" className="label-base">
                      Sections
                    </label>
                    <input
                      id="opt-sections"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={10}
                      step={1}
                      className="input-base"
                      value={advanced.sections}
                      onChange={(event) => setField("sections", event.target.value)}
                      placeholder="Auto (1–10)"
                    />
                  </div>

                  <div>
                    <label htmlFor="opt-required" className="label-base">
                      Required questions (%)
                    </label>
                    <input
                      id="opt-required"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={100}
                      step={1}
                      className="input-base"
                      value={advanced.requiredPercentage}
                      onChange={(event) => setField("requiredPercentage", event.target.value)}
                      placeholder="Auto (0–100)"
                    />
                  </div>

                  <div>
                    <label htmlFor="opt-complexity" className="label-base">
                      Detail level
                    </label>
                    <select
                      id="opt-complexity"
                      className="input-base"
                      value={advanced.complexity}
                      onChange={(event) => setField("complexity", event.target.value as AdvancedState["complexity"])}
                    >
                      <option value="">Auto</option>
                      {COMPLEXITY_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {level.charAt(0).toUpperCase() + level.slice(1)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="opt-categories" className="label-base">
                      Categories / topics <span className="font-normal text-slate-400">(comma separated)</span>
                    </label>
                    <input
                      id="opt-categories"
                      className="input-base"
                      value={advanced.categories}
                      onChange={(event) => setField("categories", event.target.value)}
                      placeholder="e.g. Communication, Teaching quality, Support"
                    />
                  </div>
                </div>

                <div>
                  <p className="label-base">Question types to use</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Question types to use">
                    {QUESTION_TYPES.map((type) => {
                      const active = questionTypes.includes(type);
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => toggleQuestionType(type)}
                          aria-pressed={active}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition ${
                            active
                              ? "border-indigo-500 bg-indigo-600 text-white shadow-sm"
                              : "border-slate-300 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {QUESTION_TYPE_LABELS[type]}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Leave all unselected to let the generator choose. Selecting specific types constrains every question to that list.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="mt-7 flex flex-col gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
              Specific instructions in your prompt take precedence over the advanced options.
            </p>
            <button type="submit" disabled={submitting} className="btn-primary shrink-0 px-5 py-3 text-[15px] sm:min-w-[200px]">
              {submitting ? <Spinner className="h-5 w-5" /> : <Wand2 className="h-5 w-5" aria-hidden="true" />}
              {submitting ? "Generating…" : "Generate form"}
            </button>
          </div>
          {submitting && (
            <p className="mt-3 text-right text-[13px] font-medium text-indigo-600" role="status" aria-live="polite">
              {LOADING_STEPS[loadingStep]}
            </p>
          )}
        </form>

        {/* Sidebar tips */}
        <aside className="min-w-0 space-y-4 xl:sticky xl:top-8 xl:self-start">
          <div className="card p-5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Lightbulb className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-sm font-semibold text-slate-900">Write a great prompt</h2>
            </div>
            <ul className="mt-4 space-y-3">
              {TIPS.map((tip) => (
                <li key={tip} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-slate-600">
                  <span className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" aria-hidden="true" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-5">
            <h2 className="text-sm font-semibold text-slate-900">What happens next?</h2>
            <ol className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-slate-600">
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">1</span>
                Review and fine-tune every question in the visual editor.
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">2</span>
                Check the live preview and test how the form looks.
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">3</span>
                Save a draft or publish it as a Google Form in one click.
              </li>
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}
