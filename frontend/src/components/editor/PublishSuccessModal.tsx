import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, CheckCircle2, Copy, LayoutDashboard, PencilLine, Sparkles } from "lucide-react";
import type { SavedFormDetail } from "@gfa/shared";
import { copyToClipboard } from "../../lib/clipboard";
import { pluralize } from "../../lib/format";
import { Modal } from "../Modal";

export interface PublishResult {
  form: SavedFormDetail;
  url: string;
}

interface PublishSuccessModalProps {
  result: PublishResult | null;
  integrationMode: "mock" | "live";
  onClose: () => void;
  onGoDashboard: () => void;
  onCopyFeedback?: (copied: boolean) => void;
}

export function PublishSuccessModal({
  result,
  integrationMode,
  onClose,
  onGoDashboard,
  onCopyFeedback,
}: PublishSuccessModalProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mock = integrationMode === "mock";

  useEffect(() => {
    setCopied(false);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [result]);

  const handleCopy = async () => {
    if (!result) return;
    const ok = await copyToClipboard(result.url);
    onCopyFeedback?.(ok);
    if (ok) {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2200);
    }
  };

  const sectionCount = result ? new Set(result.form.questions.map((question) => question.section?.trim().toLowerCase()).filter(Boolean)).size : 0;

  return (
    <Modal
      open={Boolean(result)}
      onClose={onClose}
      size="lg"
      title={mock ? "Demo Google Form created" : "Your Google Form is live"}
      description={
        mock
          ? "In demo mode the form opens as a local preview page that looks and behaves like a Google Form."
          : "The form has been created in your Google account and saved to your dashboard."
      }
      footer={
        result ? (
          <>
            <button type="button" className="btn-ghost" onClick={onClose}>
              <PencilLine className="h-4 w-4" aria-hidden="true" />
              Continue editing
            </button>
            <button type="button" className="btn-secondary" onClick={onGoDashboard}>
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              Go to dashboard
            </button>
            <a href={result.url} target="_blank" rel="noopener noreferrer" className="btn-primary">
              {mock ? "Open preview" : "Open Google Form"}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </>
        ) : null
      }
    >
      {result && (
        <div className="space-y-4">
          <div
            className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 ${
              mock ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"
            }`}
          >
            <span
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${
                mock ? "bg-amber-500" : "bg-emerald-500"
              }`}
            >
              {mock ? <Sparkles className="h-4.5 w-4.5" aria-hidden="true" /> : <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className={`truncate text-sm font-semibold ${mock ? "text-amber-900" : "text-emerald-900"}`}>{result.form.title}</p>
              <p className={`mt-0.5 text-[13px] ${mock ? "text-amber-800" : "text-emerald-800"}`}>
                {pluralize(result.form.questionCount, "question")}
                {sectionCount > 0 ? ` · ${pluralize(sectionCount, "section")}` : ""} · saved to your dashboard
              </p>
            </div>
          </div>

          <div>
            <p className="label-base text-xs font-semibold uppercase tracking-wide text-slate-500">Shareable link</p>
            <div className="mt-1.5 flex items-stretch gap-2">
              <input
                type="text"
                readOnly
                value={result.url}
                aria-label="Published form link"
                onFocus={(event) => event.currentTarget.select()}
                className="input-base min-w-0 flex-1 bg-slate-50 font-mono text-[12.5px] text-slate-700"
              />
              <button type="button" onClick={handleCopy} className="btn-secondary shrink-0 px-3.5">
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Copy link
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-slate-500">
            {mock ? (
              <>
                <span className="font-semibold text-slate-600">Demo mode:</span> this link is served locally by this app and doesn't
                record responses. Add Google OAuth credentials on the server to publish real Google Forms. Publishing again creates a
                fresh preview link and replaces this link in your saved form.
              </>
            ) : (
              <>
                <span className="font-semibold text-slate-600">Good to know:</span> anyone with the link can respond, and responses are
                collected in Google Forms. Editing this draft later doesn't change the live Google Form — publishing again creates an
                updated form and points your saved link to it.
              </>
            )}
          </p>
        </div>
      )}
    </Modal>
  );
}
