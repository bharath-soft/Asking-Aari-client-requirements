import { useEffect, useRef, type CSSProperties } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  GripVertical,
  Layers,
  Plus,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  MAX_OPTIONS,
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  isChoiceType,
  type QuestionType,
} from "@gfa/shared";
import type { DraftQuestion } from "../../lib/draft";

interface QuestionEditorProps {
  question: DraftQuestion;
  index: number;
  total: number;
  errors: Record<string, string>;
  autoFocus?: boolean;
  onChange: (patch: Partial<DraftQuestion>) => void;
  onTypeChange: (type: QuestionType) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
}

const TYPE_HINTS: Partial<Record<QuestionType, string>> = {
  SHORT_ANSWER: "Respondents type a short, single-line answer.",
  PARAGRAPH: "Respondents type a longer free-text answer.",
  DATE: "Respondents pick a date using a date picker.",
};

export function QuestionEditor({
  question,
  index,
  total,
  errors,
  autoFocus = false,
  onChange,
  onTypeChange,
  onDuplicate,
  onDelete,
  onMove,
}: QuestionEditorProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: question.clientId,
  });
  const textRef = useRef<HTMLTextAreaElement>(null);
  const number = index + 1;

  useEffect(() => {
    if (autoFocus) textRef.current?.focus();
    // Only on mount: the parent sets autoFocus for freshly added/duplicated questions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const hasError = Object.keys(errors).length > 0;
  const choice = isChoiceType(question.type);

  const updateOption = (optionIndex: number, value: string) => {
    const next = [...question.options];
    next[optionIndex] = value;
    onChange({ options: next });
  };

  const addOption = () => {
    if (question.options.length >= MAX_OPTIONS) return;
    let n = question.options.length + 1;
    const existing = new Set(question.options.map((option) => option.trim().toLowerCase()));
    while (existing.has(`option ${n}`)) n += 1;
    const next = [...question.options, `Option ${n}`];
    onChange({ options: next });
    const newIndex = next.length - 1;
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-option-input="${question.clientId}:${newIndex}"]`);
      input?.focus();
      input?.select();
    });
  };

  const removeOption = (optionIndex: number) => {
    if (question.options.length <= 2) return;
    onChange({ options: question.options.filter((_, i) => i !== optionIndex) });
  };

  const optionsError = errors.options;
  const scaleError = errors.scale ?? errors["scale.max"];

  return (
    <div
      ref={setNodeRef}
      style={style}
      id={`question-${question.clientId}`}
      data-editor-error={hasError ? "true" : undefined}
      className={`scroll-mt-36 ${isDragging ? "relative z-20" : ""}`}
    >
      <div
        className={`rounded-2xl border bg-white shadow-card transition ${
          isDragging
            ? "border-indigo-400 shadow-lift ring-2 ring-indigo-500/20"
            : hasError
              ? "border-rose-300 ring-2 ring-rose-500/10"
              : "border-slate-200 hover:border-slate-300"
        }`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-slate-100 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-0.5">
            <button
              ref={setActivatorNodeRef}
              type="button"
              {...attributes}
              {...listeners}
              className="btn-icon h-8 w-8 cursor-grab touch-none active:cursor-grabbing"
              aria-label={`Drag to reorder question ${number}`}
              title="Drag to reorder"
            >
              <GripVertical className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              className="btn-icon h-8 w-8"
              aria-label={`Move question ${number} up`}
              title="Move up"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={index === total - 1}
              className="btn-icon h-8 w-8"
              aria-label={`Move question ${number} down`}
              title="Move down"
            >
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <span className="chip shrink-0 bg-slate-100 font-semibold text-slate-600">Q{number}</span>

          <label htmlFor={`type-${question.clientId}`} className="sr-only">
            Question {number} type
          </label>
          <select
            id={`type-${question.clientId}`}
            value={question.type}
            onChange={(event) => onTypeChange(event.target.value as QuestionType)}
            className="h-8 min-w-0 max-w-[170px] cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[13px] font-medium text-slate-700 transition hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
          >
            {QUESTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {QUESTION_TYPE_LABELS[type]}
              </option>
            ))}
          </select>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              role="switch"
              aria-checked={question.required}
              aria-label={`Question ${number} required`}
              onClick={() => onChange({ required: !question.required })}
              className="group inline-flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] font-medium text-slate-600 transition hover:text-slate-900"
              title={question.required ? "Required question" : "Optional question"}
            >
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  question.required ? "bg-indigo-600" : "bg-slate-300 group-hover:bg-slate-400"
                }`}
                aria-hidden="true"
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    question.required ? "translate-x-[18px]" : "translate-x-0.5"
                  }`}
                />
              </span>
              Required
            </button>
            <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={onDuplicate}
              disabled={total >= 100}
              className="btn-icon h-8 w-8"
              aria-label={`Duplicate question ${number}`}
              title="Duplicate question"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={total <= 1}
              className="btn-icon h-8 w-8 hover:bg-rose-50 hover:text-rose-600"
              aria-label={`Delete question ${number}`}
              title={total <= 1 ? "A form needs at least one question" : "Delete question"}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 px-4 py-4">
          <div>
            <label htmlFor={`text-${question.clientId}`} className="sr-only">
              Question {number} text
            </label>
            <textarea
              ref={textRef}
              id={`text-${question.clientId}`}
              value={question.text}
              onChange={(event) => onChange({ text: event.target.value })}
              rows={2}
              maxLength={500}
              placeholder="Question text"
              aria-invalid={errors.text ? true : undefined}
              aria-describedby={errors.text ? `text-error-${question.clientId}` : undefined}
              className={`input-base resize-y font-medium leading-relaxed ${errors.text ? "input-error" : ""}`}
            />
            {errors.text && (
              <p id={`text-error-${question.clientId}`} className="mt-1.5 text-[13px] font-medium text-rose-600">
                {errors.text}
              </p>
            )}
          </div>

          {choice && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Options</p>
              <div className="space-y-2">
                {question.options.map((option, optionIndex) => {
                  const optionError = errors[`options.${optionIndex}`];
                  const inputId = `option-${question.clientId}-${optionIndex}`;
                  return (
                    <div key={optionIndex}>
                      <div className="flex items-center gap-2">
                        <span className="flex h-8 w-6 shrink-0 items-center justify-center text-slate-400" aria-hidden="true">
                          {question.type === "MULTIPLE_CHOICE" && <Circle className="h-4 w-4" />}
                          {question.type === "CHECKBOX" && <Square className="h-4 w-4" />}
                          {question.type === "DROPDOWN" && (
                            <span className="text-xs font-semibold tabular-nums text-slate-400">{optionIndex + 1}</span>
                          )}
                        </span>
                        <label htmlFor={inputId} className="sr-only">
                          Option {optionIndex + 1} for question {number}
                        </label>
                        <input
                          id={inputId}
                          type="text"
                          value={option}
                          data-option-input={`${question.clientId}:${optionIndex}`}
                          onChange={(event) => updateOption(optionIndex, event.target.value)}
                          maxLength={200}
                          placeholder={`Option ${optionIndex + 1}`}
                          aria-invalid={optionError ? true : undefined}
                          className={`input-base py-2 ${optionError ? "input-error" : ""}`}
                        />
                        <button
                          type="button"
                          onClick={() => removeOption(optionIndex)}
                          disabled={question.options.length <= 2}
                          className="btn-icon h-8 w-8 shrink-0 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove option ${optionIndex + 1} from question ${number}`}
                          title={question.options.length <= 2 ? "Choice questions need at least two options" : "Remove option"}
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      {optionError && <p className="ml-8 mt-1 text-[13px] font-medium text-rose-600">{optionError}</p>}
                    </div>
                  );
                })}
              </div>
              {optionsError && <p className="mt-2 text-[13px] font-medium text-rose-600">{optionsError}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={addOption}
                  disabled={question.options.length >= MAX_OPTIONS}
                  className="btn-ghost btn-sm text-indigo-700 hover:bg-indigo-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add option
                </button>
                <span className="text-xs text-slate-400">
                  {question.options.length} / {MAX_OPTIONS} options
                </span>
              </div>
            </div>
          )}

          {question.type === "LINEAR_SCALE" && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Scale</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`scale-min-${question.clientId}`} className="label-base text-xs text-slate-500">
                    Start
                  </label>
                  <select
                    id={`scale-min-${question.clientId}`}
                    value={question.scale.min}
                    onChange={(event) => onChange({ scale: { ...question.scale, min: Number(event.target.value) } })}
                    className="input-base py-2"
                  >
                    <option value={0}>0</option>
                    <option value={1}>1</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={`scale-max-${question.clientId}`} className="label-base text-xs text-slate-500">
                    End
                  </label>
                  <select
                    id={`scale-max-${question.clientId}`}
                    value={question.scale.max}
                    onChange={(event) => {
                      const max = Number(event.target.value);
                      onChange({ scale: { ...question.scale, max, min: max <= 1 ? 0 : question.scale.min } });
                    }}
                    className="input-base py-2"
                  >
                    {Array.from({ length: 9 }, (_, i) => i + 2).map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`scale-low-${question.clientId}`} className="label-base text-xs text-slate-500">
                    Low label <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    id={`scale-low-${question.clientId}`}
                    type="text"
                    value={question.scale.lowLabel ?? ""}
                    onChange={(event) => onChange({ scale: { ...question.scale, lowLabel: event.target.value } })}
                    maxLength={80}
                    placeholder="e.g. Strongly disagree"
                    className="input-base py-2"
                  />
                </div>
                <div>
                  <label htmlFor={`scale-high-${question.clientId}`} className="label-base text-xs text-slate-500">
                    High label <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    id={`scale-high-${question.clientId}`}
                    type="text"
                    value={question.scale.highLabel ?? ""}
                    onChange={(event) => onChange({ scale: { ...question.scale, highLabel: event.target.value } })}
                    maxLength={80}
                    placeholder="e.g. Strongly agree"
                    className="input-base py-2"
                  />
                </div>
              </div>
              {scaleError && <p className="mt-2 text-[13px] font-medium text-rose-600">{scaleError}</p>}
              <p className="mt-2 text-xs text-slate-500">
                Respondents choose a number from {question.scale.min} to {question.scale.max}.
              </p>
            </div>
          )}

          {TYPE_HINTS[question.type] && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{TYPE_HINTS[question.type]}</p>
          )}
        </div>

        {/* Section */}
        <div className="flex items-center gap-2.5 rounded-b-2xl border-t border-slate-100 bg-slate-50/60 px-4 py-2.5">
          <Layers className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <label htmlFor={`section-${question.clientId}`} className="shrink-0 text-xs font-medium text-slate-500">
            Section
          </label>
          <input
            id={`section-${question.clientId}`}
            type="text"
            list="editor-section-suggestions"
            value={question.section}
            onChange={(event) => onChange({ section: event.target.value })}
            maxLength={100}
            placeholder="Optional — e.g. Teaching & Learning"
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[13px] text-slate-700 placeholder:text-slate-400 transition hover:border-slate-200 hover:bg-white focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/10"
          />
          {question.section.trim() && (
            <button
              type="button"
              onClick={() => onChange({ section: "" })}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200 hover:text-slate-600"
              aria-label={`Clear section for question ${number}`}
              title="Clear section"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
