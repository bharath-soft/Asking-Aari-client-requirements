import type { ReactNode } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import type { FormDefinition, FormQuestion, QuestionType } from "@gfa/shared";

interface FormPreviewProps {
  form: FormDefinition;
  className?: string;
}

interface PreviewBlock {
  section: string | null;
  items: Array<{ question: FormQuestion; number: number }>;
}

function buildBlocks(questions: FormQuestion[]): PreviewBlock[] {
  const blocks: PreviewBlock[] = [];
  questions.forEach((question, index) => {
    const section = question.section?.trim() ? question.section.trim() : null;
    const last = blocks[blocks.length - 1];
    if (last && last.section === section) {
      last.items.push({ question, number: index + 1 });
    } else {
      blocks.push({ section, items: [{ question, number: index + 1 }] });
    }
  });
  return blocks;
}

function PreviewInput({ type }: { type: QuestionType }) {
  if (type === "PARAGRAPH") {
    return (
      <div className="min-h-[76px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-400">
        Long answer text
      </div>
    );
  }
  if (type === "DATE") {
    return (
      <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-400">
        <span>Month, day, year</span>
        <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-400">Short answer text</div>
  );
}

function PreviewQuestion({ question, number }: { question: FormQuestion; number: number }) {
  const text = question.text.trim();
  const requiredMark = question.required ? (
    <span className="ml-1 text-rose-600" aria-label="required">
      *
    </span>
  ) : null;

  let body: ReactNode = null;
  switch (question.type) {
    case "SHORT_ANSWER":
    case "PARAGRAPH":
      body = <PreviewInput type={question.type} />;
      break;
    case "DATE":
      body = <PreviewInput type="DATE" />;
      break;
    case "DROPDOWN": {
      const first = question.options[0]?.trim();
      body = (
        <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-500">
          <span className="truncate">{first || "Choose"}</span>
          <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </div>
      );
      break;
    }
    case "MULTIPLE_CHOICE":
    case "CHECKBOX": {
      const options = question.options.length > 0 ? question.options : ["Option 1", "Option 2"];
      body = (
        <ul className="space-y-2.5">
          {options.map((option, optionIndex) => (
            <li key={optionIndex} className="flex items-center gap-2.5 text-[13.5px] text-slate-600">
              <span
                className={`inline-block h-4 w-4 shrink-0 border border-slate-400 bg-white ${
                  question.type === "MULTIPLE_CHOICE" ? "rounded-full" : "rounded-[4px]"
                }`}
                aria-hidden="true"
              />
              <span className={option.trim() ? "" : "italic text-slate-400"}>{option.trim() || `Option ${optionIndex + 1}`}</span>
            </li>
          ))}
        </ul>
      );
      break;
    }
    case "LINEAR_SCALE": {
      const scale = question.scale ?? { min: 1, max: 5 };
      const values: number[] = [];
      for (let value = scale.min; value <= scale.max; value += 1) values.push(value);
      body = (
        <div>
          <div className="flex items-end justify-between gap-1">
            {values.map((value) => (
              <div key={value} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-[12px] text-slate-500">
                <span className="inline-block h-4 w-4 rounded-full border border-slate-400 bg-white" aria-hidden="true" />
                <span>{value}</span>
              </div>
            ))}
          </div>
          {(scale.lowLabel || scale.highLabel) && (
            <div className="mt-2 flex justify-between gap-3 text-[11.5px] text-slate-500">
              <span className="max-w-[48%] break-words">{scale.lowLabel ?? ""}</span>
              <span className="max-w-[48%] break-words text-right">{scale.highLabel ?? ""}</span>
            </div>
          )}
        </div>
      );
      break;
    }
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-500">
          {number}
        </span>
        <p className={`min-w-0 flex-1 break-words text-[14px] font-medium leading-snug ${text ? "text-slate-900" : "italic text-slate-400"}`}>
          {text || "Untitled question"}
          {requiredMark}
        </p>
      </div>
      <div className="mt-3 pl-[30px]">{body}</div>
    </li>
  );
}

/** Read-only, Google Forms–style preview used in the editor and generator. */
export function FormPreview({ form, className = "" }: FormPreviewProps) {
  const blocks = buildBlocks(form.questions);
  const hasRequired = form.questions.some((question) => question.required);
  const description = form.description.trim();
  const title = form.title.trim();

  return (
    <div className={`pointer-events-none select-none rounded-2xl bg-[#f0ebf8] p-3 sm:p-4 ${className}`} aria-label="Form preview">
      <div className="mb-3 rounded-xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
        <div className="h-2.5 rounded-t-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500" />
        <div className="p-4 sm:p-5">
          <h3 className={`break-words text-[20px] font-semibold leading-snug tracking-tight ${title ? "text-slate-900" : "italic text-slate-400"}`}>
            {title || "Untitled form"}
          </h3>
          {description && <p className="mt-2 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-slate-600">{description}</p>}
          {hasRequired && <p className="mt-3 border-t border-slate-100 pt-3 text-[12px] font-medium text-rose-600">* Indicates required question</p>}
        </div>
      </div>

      {blocks.map((block, blockIndex) => (
        <section
          key={`${block.section ?? "none"}-${blockIndex}`}
          className="mb-3 rounded-xl border border-slate-200 bg-[#fbfaff] p-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-4"
        >
          {block.section && (
            <h4 className="mb-3 border-b border-violet-100 pb-2 text-[15px] font-semibold text-slate-800">
              {block.section}
              <span className="ml-2 align-middle text-[11px] font-medium uppercase tracking-wide text-slate-400">Section</span>
            </h4>
          )}
          <ol className="space-y-3">
            {block.items.map(({ question, number }) => (
              <PreviewQuestion key={number} question={question} number={number} />
            ))}
          </ol>
        </section>
      ))}

      {form.questions.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-500">
          Add a question to see it in the preview.
        </p>
      )}
    </div>
  );
}
