import type { QuestionType, Scale } from "@gfa/shared";

export interface MockViewerQuestion {
  questionText: string;
  questionType: QuestionType;
  required: boolean;
  options: string[];
  section: string | null;
  scale: Scale | null;
}

export interface MockViewerForm {
  title: string;
  description: string;
  questions: MockViewerQuestion[];
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const STYLES = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    background: #f0ebf8;
    color: #202124;
    line-height: 1.5;
  }
  .banner {
    background: #1f2937;
    color: #f9fafb;
    font-size: 12px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-align: center;
    padding: 8px 16px;
  }
  .banner strong { color: #fbbf24; }
  .wrap { max-width: 760px; margin: 0 auto; padding: 24px 16px 64px; }
  .card {
    background: #fff;
    border-radius: 12px;
    border: 1px solid #dadce0;
    padding: 24px;
    margin-bottom: 16px;
    box-shadow: 0 1px 2px rgba(60, 64, 67, 0.08);
  }
  .top-stripe { height: 10px; background: #673ab7; border-radius: 12px 12px 0 0; margin: -24px -24px 20px; }
  h1 { font-size: 28px; margin: 0 0 10px; font-weight: 600; letter-spacing: -0.01em; }
  .desc { white-space: pre-wrap; color: #3c4043; margin: 0; font-size: 15px; }
  .meta { margin-top: 16px; padding-top: 14px; border-top: 1px solid #e8eaed; color: #b3261e; font-size: 13px; }
  h2.section-title { font-size: 20px; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 2px solid #ede7f6; font-weight: 600; }
  .question { margin-bottom: 18px; }
  .q-title { font-weight: 500; margin: 0 0 10px; font-size: 15.5px; }
  .req { color: #d93025; margin-left: 3px; }
  input[type="text"], textarea, select, input[type="date"] {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid #dadce0;
    border-radius: 8px;
    font-size: 15px;
    font-family: inherit;
    background: #fff;
    color: #202124;
  }
  input[type="text"]:focus, textarea:focus, select:focus, input[type="date"]:focus {
    outline: 2px solid #673ab7;
    outline-offset: 1px;
    border-color: transparent;
  }
  textarea { resize: vertical; min-height: 88px; }
  .options { display: flex; flex-direction: column; gap: 4px; }
  .option {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 7px 8px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 15px;
  }
  .option:hover { background: #f6f2fd; }
  .option input { margin-top: 4px; accent-color: #673ab7; width: 16px; height: 16px; flex: none; }
  .scale-row { display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-end; padding: 4px 2px; }
  .scale-cell { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 13px; color: #5f6368; }
  .scale-cell input { accent-color: #673ab7; width: 16px; height: 16px; }
  .scale-labels { display: flex; justify-content: space-between; gap: 12px; margin-top: 8px; font-size: 12.5px; color: #5f6368; }
  .group-error { color: #d93025; font-size: 13px; margin-top: 6px; display: none; }
  .group-error.show { display: block; }
  .actions { display: flex; align-items: center; gap: 12px; margin-top: 22px; flex-wrap: wrap; }
  button.submit {
    background: #673ab7;
    color: #fff;
    border: 0;
    border-radius: 8px;
    padding: 11px 26px;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
  }
  button.submit:hover { background: #5b32a3; }
  button.submit:focus-visible { outline: 2px solid #1a73e8; outline-offset: 2px; }
  .clear-link { color: #673ab7; font-size: 14px; text-decoration: none; background: none; border: 0; cursor: pointer; font-family: inherit; }
  .clear-link:hover { text-decoration: underline; }
  .success { text-align: center; padding: 16px 8px 8px; }
  .success h2 { margin: 0 0 8px; font-size: 22px; }
  .success p { margin: 0 0 6px; color: #3c4043; }
  .footer-note { text-align: center; color: #5f6368; font-size: 12px; margin-top: 22px; }
  .hidden { display: none !important; }
  @media (max-width: 520px) {
    .wrap { padding: 14px 10px 48px; }
    .card { padding: 18px; border-radius: 10px; }
    .top-stripe { margin: -18px -18px 16px; }
    h1 { font-size: 23px; }
    .scale-row { gap: 12px; }
  }
`;

function renderQuestion(question: MockViewerQuestion, index: number): string {
  const name = `q${index}`;
  const requiredMark = question.required ? '<span class="req" aria-hidden="true">*</span>' : "";
  const requiredAttr = question.required ? "required" : "";
  const ariaRequired = question.required ? 'aria-required="true"' : "";
  const labelText = escapeHtml(question.questionText);
  const title = `<p class="q-title" id="${name}-label">${labelText}${requiredMark}</p>`;

  let body = "";
  switch (question.questionType) {
    case "SHORT_ANSWER":
      body = `<input type="text" id="${name}" name="${name}" ${requiredAttr} ${ariaRequired} aria-labelledby="${name}-label" autocomplete="off" />`;
      break;
    case "PARAGRAPH":
      body = `<textarea id="${name}" name="${name}" rows="3" ${requiredAttr} ${ariaRequired} aria-labelledby="${name}-label"></textarea>`;
      break;
    case "DATE":
      body = `<input type="date" id="${name}" name="${name}" ${requiredAttr} ${ariaRequired} aria-labelledby="${name}-label" />`;
      break;
    case "DROPDOWN": {
      const options = question.options
        .map((option) => `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`)
        .join("");
      body = `<select id="${name}" name="${name}" ${requiredAttr} ${ariaRequired} aria-labelledby="${name}-label">
        <option value="">Choose</option>${options}
      </select>`;
      break;
    }
    case "MULTIPLE_CHOICE": {
      const options = question.options
        .map(
          (option, optionIndex) =>
            `<label class="option"><input type="radio" name="${name}" value="${escapeHtml(option)}" ${
              optionIndex === 0 ? requiredAttr : ""
            } ${ariaRequired} /><span>${escapeHtml(option)}</span></label>`,
        )
        .join("");
      body = `<div class="options" role="radiogroup" aria-labelledby="${name}-label">${options}</div>`;
      break;
    }
    case "CHECKBOX": {
      const options = question.options
        .map(
          (option) =>
            `<label class="option"><input type="checkbox" name="${name}" value="${escapeHtml(option)}" /><span>${escapeHtml(
              option,
            )}</span></label>`,
        )
        .join("");
      body = `<div class="options" role="group" aria-labelledby="${name}-label" data-checkbox-group="${name}" ${
        question.required ? 'data-required-group="true"' : ""
      }>${options}</div><p class="group-error" id="${name}-error" role="alert">Please choose at least one option.</p>`;
      break;
    }
    case "LINEAR_SCALE": {
      const scale = question.scale ?? { min: 1, max: 5 };
      const cells: string[] = [];
      for (let value = scale.min; value <= scale.max; value += 1) {
        cells.push(
          `<label class="scale-cell"><input type="radio" name="${name}" value="${value}" ${
            value === scale.min ? requiredAttr : ""
          } ${ariaRequired} aria-label="${value}" /><span>${value}</span></label>`,
        );
      }
      const low = scale.lowLabel ? `<span>${escapeHtml(scale.lowLabel)}</span>` : "<span></span>";
      const high = scale.highLabel ? `<span>${escapeHtml(scale.highLabel)}</span>` : "<span></span>";
      body = `<div role="radiogroup" aria-labelledby="${name}-label"><div class="scale-row">${cells.join("")}</div><div class="scale-labels">${low}${high}</div></div>`;
      break;
    }
  }

  return `<div class="question" data-question-type="${question.questionType}">${title}${body}</div>`;
}

/** Renders a safe, self-contained HTML preview of a mock Google Form. */
export function renderMockGoogleFormPage(form: MockViewerForm): string {
  const title = escapeHtml(form.title);
  const description = form.description.trim()
    ? `<p class="desc">${escapeHtml(form.description)}</p>`
    : "";

  const blocks: string[] = [];
  let currentSection: string | null = null;
  let currentQuestions: string[] = [];
  let questionIndex = 0;

  const flush = () => {
    if (currentQuestions.length === 0) return;
    const heading = currentSection ? `<h2 class="section-title">${escapeHtml(currentSection)}</h2>` : "";
    blocks.push(`<section class="card">${heading}${currentQuestions.join("")}</section>`);
    currentQuestions = [];
  };

  for (const question of form.questions) {
    const section = question.section?.trim() || null;
    if (questionIndex > 0 && section !== currentSection) {
      flush();
    }
    currentSection = section;
    currentQuestions.push(renderQuestion(question, questionIndex));
    questionIndex += 1;
  }
  flush();

  const script = `
(function () {
  var form = document.getElementById('mock-google-form');
  if (!form) return;
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var firstInvalid = null;
    var groups = form.querySelectorAll('[data-required-group="true"]');
    for (var i = 0; i < groups.length; i++) {
      var group = groups[i];
      var name = group.getAttribute('data-checkbox-group');
      var checked = form.querySelectorAll('input[name="' + name + '"]:checked').length > 0;
      var error = document.getElementById(name + '-error');
      if (error) error.classList.toggle('show', !checked);
      if (!checked && !firstInvalid) firstInvalid = group;
    }
    if (firstInvalid) {
      firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    var formCard = document.getElementById('mock-form-card');
    var success = document.getElementById('mock-success');
    if (formCard && success) {
      form.classList.add('hidden');
      formCard.classList.add('hidden');
      success.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
  form.addEventListener('reset', function () {
    var errors = form.querySelectorAll('.group-error');
    for (var i = 0; i < errors.length; i++) errors[i].classList.remove('show');
  });
})();
`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" href="data:," />
  <title>${title} — Demo Google Form Preview</title>
  <style>${STYLES}</style>
</head>
<body>
  <div class="banner">Demo preview &middot; <strong>simulated Google Form</strong> &middot; created locally in mock mode</div>
  <div class="wrap">
    <div class="card" id="mock-form-card">
      <div class="top-stripe"></div>
      <h1>${title}</h1>
      ${description}
      <p class="meta">* Indicates required question</p>
    </div>
    <form id="mock-google-form" autocomplete="off">
      ${blocks.join("\n")}
      <div class="card">
        <div class="actions">
          <button type="submit" class="submit">Submit</button>
          <button type="reset" class="clear-link">Clear form</button>
        </div>
        <p style="margin: 14px 0 0; font-size: 12.5px; color: #5f6368;">This demo preview checks required questions and lets you test the form, but it does not record responses.</p>
      </div>
    </form>
    <section class="card success hidden" id="mock-success" role="status" aria-live="polite">
      <h2>Your response has been recorded</h2>
      <p>Thank you for completing this demo form.</p>
      <p style="font-size: 13px; color: #5f6368;">In live mode, responses are stored in Google Forms and available in Google Drive.</p>
      <div class="actions" style="justify-content: center;">
        <button type="button" class="submit" id="mock-again">Submit another response</button>
      </div>
    </section>
    <p class="footer-note">Generated by AI Google Form Automation Tool &middot; mock Google integration mode</p>
  </div>
  <script>${script}
(function () {
  var again = document.getElementById('mock-again');
  if (again) again.addEventListener('click', function () {
    var form = document.getElementById('mock-google-form');
    if (form) form.reset();
    var card = document.getElementById('mock-form-card');
    var success = document.getElementById('mock-success');
    if (form) form.classList.remove('hidden');
    if (card) card.classList.remove('hidden');
    if (success) success.classList.add('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
</script>
</body>
</html>`;
}

export function renderMockGoogleFormNotFoundPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Form not found</title>
<style>body{font-family:"Segoe UI",Arial,sans-serif;background:#f0ebf8;color:#202124;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}.box{background:#fff;border:1px solid #dadce0;border-radius:12px;padding:32px;max-width:460px;text-align:center}h1{font-size:22px;margin:0 0 10px}p{color:#5f6368;margin:0}</style>
</head>
<body><div class="box"><h1>Form not found</h1><p>This demo form does not exist or was deleted.</p></div></body>
</html>`;
}
