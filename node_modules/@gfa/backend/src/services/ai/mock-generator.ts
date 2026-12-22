import {
  FORM_TEMPLATE_MAP,
  QUESTION_TYPE_LABELS,
  TEMPLATE_IDS,
  isChoiceType,
  normalizeFormDefinition,
  type FormDefinition,
  type GenerationOptions,
  type QuestionType,
  type Scale,
  type TemplateId,
} from "@gfa/shared";
import { buildBank, buildExtraQuestions, type BankLang, type SeedQuestion, type TemplateBank } from "./banks.js";
import { parsePrompt, type ParsedPrompt } from "./parser.js";

interface WorkingQuestion extends SeedQuestion {
  section: string;
  order: number;
}

interface FlatQuestion {
  seed: SeedQuestion;
  section: string;
  sectionIndex: number;
  order: number;
}

export interface MockGenerationResult {
  form: FormDefinition;
  language: BankLang;
  template: TemplateId;
  matchedTemplate: boolean;
}

const OPEN_SECTION_RE = /suggest|feedback|open|reflection|additional|comments/i;

const STOP_WORDS = new Set([
  "with",
  "that",
  "this",
  "from",
  "have",
  "should",
  "would",
  "could",
  "about",
  "into",
  "your",
  "their",
  "there",
  "where",
  "which",
  "what",
  "when",
  "will",
  "must",
  "make",
  "form",
  "forms",
  "survey",
  "create",
  "questions",
  "question",
  "including",
  "covering",
  "using",
  "collect",
  "please",
  "students",
  "student",
  "teachers",
  "teacher",
  "respondents",
  "people",
  "users",
  "others",
  "following",
  "following",
  "most",
  "some",
  "each",
  "also",
  "only",
  "very",
  "more",
  "than",
  "need",
  "needs",
  "like",
  "want",
  "give",
  "asked",
  "ask",
  "provide",
  "required",
  "optional",
  "important",
  "based",
  "keep",
  "simple",
  "easy",
  "short",
  "detailed",
  "comprehensive",
  "professional",
  "standard",
]);

const TOKEN_SYNONYMS: Record<string, string[]> = {
  labs: ["laboratory", "lab"],
  lab: ["laboratory"],
  faculty: ["faculty", "teacher", "instructor"],
  staff: ["staff", "employee"],
  teachers: ["teacher"],
  teaching: ["teaching", "teacher", "instruction"],
  transport: ["transport", "bus"],
  hostel: ["hostel"],
  sports: ["sports", "games"],
  library: ["library"],
  facilities: ["facilit"],
  cleanliness: ["clean"],
  pricing: ["price", "reasonably"],
  price: ["price"],
  products: ["product"],
  product: ["product"],
  purchases: ["purchase"],
  purchase: ["purchase"],
  growth: ["growth", "learn", "development"],
  opportunities: ["opportunit"],
  manager: ["manager"],
  collaboration: ["team", "collaborat", "communicat"],
  team: ["team"],
  workplace: ["work environment", "workplace", "work"],
  satisfaction: ["satisfied", "satisfaction"],
  workload: ["workload", "manageable"],
  assignments: ["assignment"],
  instructor: ["instructor", "teacher"],
  clarity: ["clear", "clarity"],
  outcomes: ["outcome", "learning"],
  outcome: ["outcome"],
  suggestions: ["suggest", "improve", "comment"],
  suggestion: ["suggest", "improve", "comment"],
  improvement: ["improve", "improvement"],
  improve: ["improve"],
  rating: ["rate", "rating"],
  ratings: ["rate", "rating"],
};

function detectLanguage(prompt: string, options?: GenerationOptions): BankLang {
  const explicit = options?.language?.toLowerCase().trim();
  if (explicit) {
    if (/tamil|தமிழ்/.test(explicit)) return "ta";
    if (/english|en\b/.test(explicit)) return "en";
  }
  if (/[\u0B80-\u0BFF]/.test(prompt)) return "ta";
  if (/\btamil\b/i.test(prompt) || /தமிழ்/i.test(prompt)) return "ta";
  return "en";
}

const TEMPLATE_KEYWORDS: Record<TemplateId, Array<[string, number]>> = {
  student_feedback: [
    ["student feedback", 8],
    ["teaching quality", 5],
    ["teaching-quality", 5],
    ["teaching", 3],
    ["teacher", 2],
    ["college students", 3],
    ["students", 1],
    ["student", 1],
    ["classroom", 1],
  ],
  employee_feedback: [
    ["employee feedback", 8],
    ["employee", 4],
    ["staff feedback", 5],
    ["staff", 1],
    ["workplace", 2],
    ["engagement", 2],
    ["manager", 1],
    ["team collaboration", 1],
  ],
  event_registration: [
    ["event registration", 8],
    ["registration", 3],
    ["register", 2],
    ["event", 2],
    ["workshop", 2],
    ["conference", 2],
    ["webinar", 2],
    ["attendee", 2],
    ["attendees", 2],
  ],
  customer_feedback: [
    ["customer feedback", 8],
    ["customer", 3],
    ["client feedback", 5],
    ["product feedback", 4],
    ["service feedback", 4],
    ["customer satisfaction", 4],
    ["feedback", 1],
    ["retail", 2],
    ["restaurant", 2],
    ["purchase", 1],
  ],
  quiz: [
    ["quiz", 8],
    ["mcq", 3],
    ["general knowledge", 3],
    ["multiple choice", 1],
    ["multiple-choice", 1],
    ["exam", 1],
  ],
  college_survey: [
    ["college survey", 8],
    ["college experience", 5],
    ["campus", 3],
    ["undergraduate", 2],
    ["hostel", 1],
    ["facilities", 1],
    ["college", 1],
  ],
  job_application: [
    ["job application", 8],
    ["job", 2],
    ["candidate", 3],
    ["hiring", 2],
    ["recruitment", 3],
    ["resume", 2],
    ["software engineer", 2],
    ["expected salary", 2],
    ["join our team", 2],
    ["application form", 1],
  ],
  course_evaluation: [
    ["course evaluation", 8],
    ["course feedback", 6],
    ["course", 2],
    ["instructor", 2],
    ["semester", 2],
    ["syllabus", 1],
    ["course content", 2],
  ],
};

function scoreKeywords(text: string, keywords: Array<[string, number]>): number {
  const lower = text.toLowerCase();
  let score = 0;
  for (const [keyword, weight] of keywords) {
    if (keyword.includes(" ")) {
      if (lower.includes(keyword)) score += weight;
    } else {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${escaped}\\b`, "i").test(lower)) score += weight;
    }
  }
  return score;
}

function detectTemplate(prompt: string, options?: GenerationOptions): { template: TemplateId; matched: boolean } {
  if (options?.template) return { template: options.template, matched: true };

  let best: { template: TemplateId; score: number } = { template: "customer_feedback", score: 0 };
  for (const template of TEMPLATE_IDS) {
    let score = scoreKeywords(prompt, TEMPLATE_KEYWORDS[template]);
    if (template === "student_feedback" && /(மாணவர்|ஆசிரியர்|கல்லூரி|கருத்துக் கேட்பு)/.test(prompt)) {
      score += 8;
    }
    if (score > best.score) best = { template, score };
  }
  if (best.score >= 3) return { template: best.template, matched: true };

  // Light heuristic for generic feedback forms that do not name a template.
  if (/\b(?:workshop|event|seminar|conference|webinar|registration)\b/i.test(prompt)) {
    return { template: "event_registration", matched: false };
  }
  if (/\b(?:feedback|survey|questionnaire)\b/i.test(prompt)) {
    return { template: "customer_feedback", matched: false };
  }
  return { template: best.template, matched: false };
}

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .map((word) =>
      word
        .split(/([-/])/)
        .map((part) => (part.length > 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part))
        .join(""),
    )
    .join(" ");
}

function deriveTitleFromPrompt(prompt: string, fallback: string): string {
  const normalized = prompt.replace(/\s+/g, " ").trim();
  const match =
    /(?:create|make|build|generate|design|prepare)\s+(?:me\s+)?(?:a|an)?\s*([^.;\n]+?)(?=\s+(?:with|for|to|that|which|covering|including|containing|having|using|where|collecting|about)\b|[.;]|$)/i.exec(
      normalized,
    );
  const raw = match?.[1]?.trim();
  if (!raw) return fallback;
  const candidate = raw.replace(/^(?:new|simple|professional|detailed|comprehensive)\s+/i, "").trim();
  if (candidate.length < 4 || candidate.length > 120) return fallback;
  if (!/\b(?:form|survey|quiz|application|registration|evaluation|feedback|questionnaire)\b/i.test(candidate)) {
    return fallback;
  }
  return titleCase(candidate);
}

function flattenBank(bank: TemplateBank): FlatQuestion[] {
  const result: FlatQuestion[] = [];
  let order = 0;
  bank.sections.forEach((section, sectionIndex) => {
    for (const seed of section.questions) {
      result.push({ seed, section: section.name, sectionIndex, order });
      order += 1;
    }
  });
  return result;
}

function toWorking(seed: SeedQuestion, section: string, order: number): WorkingQuestion {
  const copy: WorkingQuestion = {
    text: seed.text,
    type: seed.type,
    required: seed.required,
    options: [...seed.options],
    section,
    order,
  };
  if (seed.scale) copy.scale = { ...seed.scale };
  return copy;
}

function syntheticScale(language: BankLang): Scale {
  return language === "ta"
    ? { min: 1, max: 5, lowLabel: "மிகக் குறைவு", highLabel: "மிகச் சிறப்பு" }
    : { min: 1, max: 5, lowLabel: "Poor", highLabel: "Excellent" };
}

function synthesizeSeed(type: QuestionType, language: BankLang, index: number): SeedQuestion {
  const en = language !== "ta";
  let text: string;
  let options: string[] = [];
  let scale: Scale | undefined;
  switch (type) {
    case "SHORT_ANSWER":
      text = en ? `Additional short-answer question ${index}.` : `கூடுதல் குறுகிய விடை கேள்வி ${index}.`;
      break;
    case "PARAGRAPH":
      text = en
        ? `Additional feedback ${index}: What else would you like to share?`
        : `கூடுதல் கருத்து ${index}: நீங்கள் பகிர விரும்பும் வேறு தகவல்கள் உள்ளனவா?`;
      break;
    case "MULTIPLE_CHOICE":
      text = en ? `Which option best describes your view? (${index})` : `உங்கள் கருத்தை சிறந்த முறையில் விவரிக்கும் விருப்பம் எது? (${index})`;
      options = en ? ["Excellent", "Good", "Average", "Poor"] : ["மிகச் சிறப்பு", "நல்லது", "சராசரி", "மோசமானது"];
      break;
    case "CHECKBOX":
      text = en ? `Which of the following apply to you? (${index})` : `பின்வருவனவற்றில் உங்களுக்குப் பொருந்துவவை எவை? (${index})`;
      options = en ? ["Option A", "Option B", "Option C"] : ["விருப்பம் அ", "விருப்பம் ஆ", "விருப்பம் இ"];
      break;
    case "DROPDOWN":
      text = en ? `Please select your preference (${index})` : `உங்கள் விருப்பத்தைத் தேர்ந்தெடுக்கவும் (${index})`;
      options = en ? ["Option 1", "Option 2", "Option 3"] : ["விருப்பம் 1", "விருப்பம் 2", "விருப்பம் 3"];
      break;
    case "LINEAR_SCALE":
      text = en ? `Please rate this aspect (${index})` : `இந்த அம்சத்தை மதிப்பிடுங்கள் (${index})`;
      scale = syntheticScale(language);
      break;
    case "DATE":
      text = en ? `Please select a date (${index})` : `தேதியைத் தேர்ந்தெடுக்கவும் (${index})`;
      break;
  }
  return { text, type, required: type === "LINEAR_SCALE", options, ...(scale ? { scale } : {}) };
}

function countDetailKeywords(prompt: string): number {
  const patterns = [
    /\b(?:full\s+)?name\b/i,
    /\be-?mail\b/i,
    /\b(?:phone|mobile|contact\s+number)\b/i,
    /\b(?:city|location)\b/i,
    /\b(?:organi[sz]ation|company|college\s+name)\b/i,
    /\b(?:role|designation|job\s+title)\b/i,
    /\b(?:department|dept)\b/i,
    /\byear(?:\s+of\s+study)?\b/i,
    /\b(?:qualification|degree)\b/i,
    /\b(?:years?\s+of\s+experience|experience)\b/i,
    /\b(?:skills?|programming)\b/i,
    /\b(?:linkedin|portfolio|resume|url)\b/i,
    /\b(?:salary|compensation)\b/i,
    /\b(?:joining\s+date|start\s+date)\b/i,
  ];
  return patterns.reduce((total, pattern) => total + (pattern.test(prompt) ? 1 : 0), 0);
}

function promptKeywords(prompt: string): string[] {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z\s-]/g, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
  return Array.from(new Set(words));
}

function scoreQuestionRelevance(seed: SeedQuestion, prompt: string, tokens: string[]): number {
  const text = `${seed.text} ${seed.options.join(" ")}`.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    const stems = new Set<string>([token]);
    if (token.length >= 6) stems.add(token.slice(0, 5));
    if (token.endsWith("s") && token.length >= 5) stems.add(token.slice(0, -1));
    for (const synonym of TOKEN_SYNONYMS[token] ?? []) stems.add(synonym);
    for (const stem of stems) {
      if (stem.length >= 3 && text.includes(stem)) {
        score += 1.5;
        break;
      }
    }
  }
  // Reward direct phrase overlap with the prompt.
  const lowerPrompt = prompt.toLowerCase();
  if (seed.text.length >= 12 && lowerPrompt.includes(seed.text.toLowerCase().slice(0, 12))) score += 2;
  return score;
}

function pickTopByRelevance(
  items: FlatQuestion[],
  count: number,
  prompt: string,
  preferRatings: boolean,
  tokens: string[],
): FlatQuestion[] {
  if (count <= 0) return [];
  if (count >= items.length) return [...items];
  const scored = items.map((item, index) => {
    let score = scoreQuestionRelevance(item.seed, prompt, tokens);
    if (preferRatings && item.seed.type === "LINEAR_SCALE") score += 2.5;
    return { item, index, score };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const chosen = scored.slice(0, count).map((entry) => entry.item);
  chosen.sort((a, b) => a.order - b.order);
  return chosen;
}

/* ------------------------------------------------------------------ */
/* Student feedback builder (English + Tamil)                          */
/* ------------------------------------------------------------------ */

function buildStudentQuestions(
  bank: TemplateBank,
  parsed: ParsedPrompt,
  prompt: string,
  language: BankLang,
  options: GenerationOptions,
): WorkingQuestion[] {
  const detailsSec = bank.sections[0];
  const teachingSec = bank.sections[1];
  const suggestionSec = bank.sections[2];
  if (!detailsSec || !teachingSec || !suggestionSec) {
    return [];
  }

  // 1. Details requested in the prompt (fallback: name, department, year).
  const flags: boolean[] = [
    /\b(?:student\s+)?name\b/i.test(prompt),
    /\b(?:department|dept)\b/i.test(prompt),
    /\byear(?:\s+of\s+study)?\b/i.test(prompt),
    /\be-?mail\b/i.test(prompt),
    /\bcollege\s+name\b|\bname\s+of\s+(?:the\s+)?college\b/i.test(prompt),
  ];
  const anyFlag = flags.some(Boolean);
  const requestedDetails = detailsSec.questions.filter((_, index) => (anyFlag ? flags[index] === true : index < 3));
  const remainingDetails = detailsSec.questions.filter((q) => !requestedDetails.includes(q));

  // 2. Teaching-quality ratings (default 10).
  const ratingsPool = teachingSec.questions.filter((q) => q.type === "LINEAR_SCALE");
  const nonScaleMiddle = teachingSec.questions.filter((q) => q.type !== "LINEAR_SCALE");
  const teachingCount = parsed.teachingQualityCount ?? parsed.typeCounts.LINEAR_SCALE ?? 10;

  // 3. Paragraph suggestions.
  const paragraphPool = suggestionSec.questions.filter((q) => q.type === "PARAGRAPH");
  const suggestionCount = parsed.openEndedCount ?? 1;

  let details = requestedDetails.map((q, i) => toWorking(q, detailsSec.name, i));
  const teaching: WorkingQuestion[] = [];
  for (let i = 0; i < teachingCount; i += 1) {
    const seed = ratingsPool[i] ?? synthesizeSeed("LINEAR_SCALE", language, i + 1);
    teaching.push(toWorking(seed, teachingSec.name, 100 + i));
  }
  const suggestions: WorkingQuestion[] = [];
  for (let i = 0; i < suggestionCount; i += 1) {
    const seed = paragraphPool[i] ?? synthesizeSeed("PARAGRAPH", language, i + 1);
    suggestions.push(toWorking(seed, suggestionSec.name, 300 + i));
  }

  const target = Math.min(100, Math.max(1, options.questionCount ?? parsed.totalCount ?? details.length + teaching.length + suggestions.length));
  // Trim when the requested total is smaller than the described content.
  // Teaching ratings are reduced first (down to a floor), then details, then suggestions.
  let total = details.length + teaching.length + suggestions.length;
  while (total > target) {
    if (teaching.length > 5) {
      teaching.pop();
    } else if (details.length > 1) {
      details = details.slice(0, -1);
    } else if (suggestions.length > 0) {
      suggestions.pop();
    } else if (teaching.length > 1) {
      teaching.pop();
    } else {
      break;
    }
    total = details.length + teaching.length + suggestions.length;
  }

  // Pad when the requested total is larger than the described content.
  const padPool: Array<{ kind: "detail" | "middle" | "suggestion"; seed: SeedQuestion }> = [
    ...remainingDetails.map((seed) => ({ kind: "detail" as const, seed })),
    ...nonScaleMiddle.map((seed) => ({ kind: "middle" as const, seed })),
    ...ratingsPool.slice(teaching.length).map((seed) => ({ kind: "middle" as const, seed })),
    ...paragraphPool.slice(suggestions.length).map((seed) => ({ kind: "suggestion" as const, seed })),
  ];
  let padIndex = 0;
  while (total < target) {
    const next = padPool[padIndex];
    if (next) {
      if (next.kind === "detail") details.push(toWorking(next.seed, detailsSec.name, 200 + padIndex));
      else if (next.kind === "middle") teaching.push(toWorking(next.seed, teachingSec.name, 200 + padIndex));
      else suggestions.push(toWorking(next.seed, suggestionSec.name, 200 + padIndex));
    } else {
      const seed = synthesizeSeed(padIndex % 2 === 0 ? "LINEAR_SCALE" : "PARAGRAPH", language, padIndex + 1);
      if (seed.type === "PARAGRAPH") suggestions.push(toWorking(seed, suggestionSec.name, 400 + padIndex));
      else teaching.push(toWorking(seed, teachingSec.name, 400 + padIndex));
    }
    padIndex += 1;
    total = details.length + teaching.length + suggestions.length;
  }

  return [...details, ...teaching, ...suggestions];
}

/* ------------------------------------------------------------------ */
/* Type-driven builder (e.g. quiz with explicit per-type counts)        */
/* ------------------------------------------------------------------ */

function hasDominantTypeQuotas(parsed: ParsedPrompt, template: TemplateId): boolean {
  const entries = Object.entries(parsed.typeCounts).filter(([, count]) => typeof count === "number" && count > 0);
  const sum = entries.reduce((total, [, count]) => total + (count ?? 0), 0);
  if (sum <= 0) return false;
  if (template === "quiz") return true;
  if (entries.length >= 2) return true;
  if (parsed.totalCount !== null && sum >= parsed.totalCount) return true;
  return false;
}

function buildByTypeQuotas(
  bank: TemplateBank,
  parsed: ParsedPrompt,
  prompt: string,
  language: BankLang,
  template: TemplateId,
  options: GenerationOptions,
): WorkingQuestion[] {
  const flats = flattenBank(bank);
  const quotas: Partial<Record<QuestionType, number>> = { ...parsed.typeCounts };
  if (parsed.openEndedCount !== null) {
    quotas.PARAGRAPH = Math.max(quotas.PARAGRAPH ?? 0, parsed.openEndedCount);
  }
  if (parsed.teachingQualityCount !== null && !quotas.LINEAR_SCALE) {
    quotas.LINEAR_SCALE = parsed.teachingQualityCount;
  }

  const detailsSec = bank.sections[0];
  let details: WorkingQuestion[] = [];
  if (template !== "quiz" && detailsSec) {
    const detailMatches = countDetailKeywords(prompt);
    const detailQuota = Math.min(detailsSec.questions.length, detailMatches);
    details = detailsSec.questions.slice(0, detailQuota).map((q, i) => toWorking(q, detailsSec.name, i));
  }

  const detailOrders = new Set(details.map((question) => question.order));
  const used = new Set<number>();
  const chosen: WorkingQuestion[] = [];
  const typeOrder: QuestionType[] = [
    "SHORT_ANSWER",
    "DROPDOWN",
    "MULTIPLE_CHOICE",
    "CHECKBOX",
    "LINEAR_SCALE",
    "DATE",
    "PARAGRAPH",
  ];
  let syntheticIndex = 1;

  for (const type of typeOrder) {
    const quota = quotas[type] ?? 0;
    if (quota <= 0) continue;
    // Prefer questions from the main body over the "details" section so type quotas
    // are filled with real content (e.g. quiz questions, not name/email fields).
    const bodyPool = flats.filter((flat) => flat.seed.type === type && !used.has(flat.order) && flat.sectionIndex > 0);
    const fallbackPool = flats.filter(
      (flat) => flat.seed.type === type && !used.has(flat.order) && flat.sectionIndex === 0 && !detailOrders.has(flat.order),
    );
    const available = [...bodyPool, ...fallbackPool];
    const take = Math.min(quota, available.length);
    for (let i = 0; i < take; i += 1) {
      const flat = available[i];
      if (!flat) continue;
      used.add(flat.order);
      chosen.push(toWorking(flat.seed, flat.section, flat.order));
    }
    for (let i = take; i < quota; i += 1) {
      const seed = synthesizeSeed(type, language, syntheticIndex);
      syntheticIndex += 1;
      chosen.push(toWorking(seed, "Additional Questions", 10_000 + syntheticIndex));
    }
  }

  chosen.sort((a, b) => a.order - b.order);

  let total = details.length + chosen.length;
  const target = Math.min(100, Math.max(1, options.questionCount ?? parsed.totalCount ?? total));

  // Pad if the user asked for more total questions than the quotas cover.
  if (total < target) {
    const leftover = flats.filter((flat) => !used.has(flat.order));
    for (const flat of leftover) {
      if (total >= target) break;
      used.add(flat.order);
      chosen.push(toWorking(flat.seed, flat.section, flat.order));
      total += 1;
    }
    chosen.sort((a, b) => a.order - b.order);
    while (total < target) {
      const allowed = options.questionTypes && options.questionTypes.length > 0 ? options.questionTypes : typeOrder;
      const type = allowed[(syntheticIndex - 1) % allowed.length] ?? "SHORT_ANSWER";
      const seed = synthesizeSeed(type, language, syntheticIndex);
      syntheticIndex += 1;
      chosen.push(toWorking(seed, "Additional Questions", 20_000 + syntheticIndex));
      total += 1;
    }
  }

  return [...details, ...chosen];
}

/* ------------------------------------------------------------------ */
/* Generic bank builder                                                */
/* ------------------------------------------------------------------ */

function selectGenericQuestions(
  bank: TemplateBank,
  parsed: ParsedPrompt,
  prompt: string,
  language: BankLang,
  target: number,
  options: GenerationOptions,
): WorkingQuestion[] {
  const flats = flattenBank(bank);
  const detailsFlats = flats.filter((flat) => flat.sectionIndex === 0);
  const openSectionNames = new Set(
    bank.sections
      .map((section, index) => ({ name: section.name, index }))
      .filter((section) => section.index > 0 && OPEN_SECTION_RE.test(section.name))
      .map((section) => section.name),
  );
  const openFlats = flats.filter((flat) => openSectionNames.has(flat.section));
  const middleFlats = flats.filter((flat) => flat.sectionIndex > 0 && !openSectionNames.has(flat.section));

  const detailMatches = countDetailKeywords(prompt);
  let detailsQuota: number;
  let openQuota: number;

  if (parsed.openEndedCount !== null) {
    const openWanted = parsed.openEndedCount;
    detailsQuota = Math.min(detailsFlats.length, Math.max(3, detailMatches), Math.max(0, target - openWanted));
    openQuota = Math.min(openWanted, target - detailsQuota);
  } else {
    detailsQuota = Math.min(detailsFlats.length, Math.max(3, detailMatches), target);
    const remainingAfterDetails = target - detailsQuota;
    if (openFlats.length > 0 && remainingAfterDetails > 0) {
      const proportional = Math.max(1, Math.round((target * openFlats.length) / Math.max(1, flats.length)));
      let candidate = Math.min(proportional, openFlats.length, remainingAfterDetails);
      if (middleFlats.length > 0 && candidate >= remainingAfterDetails) {
        candidate = Math.max(0, remainingAfterDetails - 1);
      }
      openQuota = candidate;
    } else {
      openQuota = 0;
    }
  }
  const middleQuota = Math.max(0, target - detailsQuota - openQuota);

  const details = detailsFlats.slice(0, detailsQuota);
  const tokens = promptKeywords(prompt);
  const middle = pickTopByRelevance(middleFlats, Math.min(middleQuota, middleFlats.length), prompt, parsed.preferRatings, tokens);
  const open = pickTopByRelevance(openFlats, Math.min(openQuota, openFlats.length), prompt, false, tokens);

  const chosenOrders = new Set<number>([...details, ...middle, ...open].map((flat) => flat.order));
  let result: WorkingQuestion[] = [...details, ...middle, ...open]
    .sort((a, b) => a.order - b.order)
    .map((flat) => toWorking(flat.seed, flat.section, flat.order));

  // Pad to the target from unused bank questions, then synthetic questions.
  if (result.length < target) {
    const extraPool = [
      ...middleFlats.filter((flat) => !chosenOrders.has(flat.order)),
      ...detailsFlats.filter((flat) => !chosenOrders.has(flat.order)),
      ...openFlats.filter((flat) => !chosenOrders.has(flat.order)),
    ];
    for (const flat of extraPool) {
      if (result.length >= target) break;
      chosenOrders.add(flat.order);
      result.push(toWorking(flat.seed, flat.section, flat.order));
    }
    if (result.length < target) {
      const allowed = options.questionTypes && options.questionTypes.length > 0 ? options.questionTypes : null;
      const extraSeeds = buildExtraQuestions(language, target - result.length);
      let syntheticOrder = 30_000;
      for (const seed of extraSeeds) {
        if (result.length >= target) break;
        let chosenSeed = seed;
        if (allowed && !allowed.includes(chosenSeed.type)) {
          const replacement = allowed[syntheticOrder % allowed.length] ?? allowed[0];
          if (replacement) chosenSeed = synthesizeSeed(replacement, language, syntheticOrder);
        }
        result.push(toWorking(chosenSeed, "Additional Questions", syntheticOrder));
        syntheticOrder += 1;
      }
      while (result.length < target) {
        const fallbackType = options.questionTypes?.[0] ?? "SHORT_ANSWER";
        result.push(toWorking(synthesizeSeed(fallbackType, language, syntheticOrder), "Additional Questions", syntheticOrder));
        syntheticOrder += 1;
      }
    }
    // Keep section grouping tidy: bank items in bank order, synthetic items after their own section.
    result.sort((a, b) => a.order - b.order);
  }

  // If the form ended up with fewer questions than target (e.g. impossible quotas), pad synthetically.
  while (result.length < target) {
    const type = options.questionTypes?.[0] ?? "SHORT_ANSWER";
    result.push(toWorking(synthesizeSeed(type, language, result.length + 1), "Additional Questions", 40_000 + result.length));
  }

  return result.slice(0, target);
}

/* ------------------------------------------------------------------ */
/* Shared post-processing                                             */
/* ------------------------------------------------------------------ */

function enforceQuestionTypes(
  questions: WorkingQuestion[],
  allowedTypes: QuestionType[] | undefined,
  language: BankLang,
  target: number,
): WorkingQuestion[] {
  if (!allowedTypes || allowedTypes.length === 0) return questions;
  const allowedSet = new Set<QuestionType>(allowedTypes);
  const filtered = questions.filter((question) => allowedSet.has(question.type));
  let syntheticIndex = 1;
  let total = filtered.length;
  while (total < Math.min(target, 100)) {
    const type = allowedTypes[(syntheticIndex - 1) % allowedTypes.length] ?? allowedTypes[0];
    if (!type) break;
    filtered.push(toWorking(synthesizeSeed(type, language, syntheticIndex), "Additional Questions", 50_000 + syntheticIndex));
    syntheticIndex += 1;
    total += 1;
  }
  return filtered;
}

function applyRequiredPercentage(
  questions: WorkingQuestion[],
  percentage: number | null,
  priorityFor: (question: WorkingQuestion) => number,
): void {
  if (percentage === null) return;
  const targetRequired = Math.max(0, Math.min(questions.length, Math.ceil((questions.length * percentage) / 100)));
  const indexed = questions.map((question, index) => ({ question, index, priority: priorityFor(question) }));
  indexed.sort((a, b) => a.priority - b.priority || a.index - b.index);
  const requiredSet = new Set<number>();
  for (let i = 0; i < targetRequired; i += 1) {
    const entry = indexed[i];
    if (entry) requiredSet.add(entry.index);
  }
  questions.forEach((question, index) => {
    question.required = requiredSet.has(index);
  });
}

function adjustSections(questions: WorkingQuestion[], desired: number | null): WorkingQuestion[] {
  if (!desired || desired < 1 || questions.length === 0) return questions;

  interface Group {
    name: string;
    items: WorkingQuestion[];
  }
  const buildGroups = (): Group[] => {
    const groups: Group[] = [];
    for (const question of questions) {
      const last = groups[groups.length - 1];
      if (last && last.name === question.section) last.items.push(question);
      else groups.push({ name: question.section, items: [question] });
    }
    return groups;
  };

  let groups = buildGroups();
  if (groups.length === 0) return questions;

  // Merge groups down to the requested count, keeping the first and last groups distinct for as long as possible.
  while (groups.length > desired) {
    if (desired === 1) {
      const first = groups[0];
      const second = groups[1];
      if (!first || !second) break;
      for (const item of second.items) item.section = first.name;
      first.items.push(...second.items);
      groups.splice(1, 1);
    } else if (groups.length > 2 && groups.length - 2 > 1) {
      const middle = groups[1];
      const next = groups[2];
      if (!middle || !next) break;
      for (const item of next.items) item.section = middle.name;
      middle.items.push(...next.items);
      groups.splice(2, 1);
    } else {
      const first = groups[0];
      const second = groups[1];
      if (!first || !second) break;
      for (const item of second.items) item.section = first.name;
      first.items.push(...second.items);
      groups.splice(1, 1);
    }
  }

  // Split large groups when more sections are requested.
  let guard = 0;
  while (groups.length < desired && guard < 50) {
    guard += 1;
    let bestIndex = -1;
    for (let i = 0; i < groups.length; i += 1) {
      const group = groups[i];
      if (group && group.items.length >= 2 && (bestIndex === -1 || group.items.length > (groups[bestIndex]?.items.length ?? 0))) {
        bestIndex = i;
      }
    }
    if (bestIndex === -1) break;
    const group = groups[bestIndex];
    if (!group) break;
    const leftCount = Math.ceil(group.items.length / 2);
    const rightItems = group.items.splice(leftCount);
    const baseName = group.name.replace(/\s*\(Part \d+\)$/i, "");
    let part = 2;
    const existingNames = new Set(groups.map((entry) => entry.name));
    while (existingNames.has(`${baseName} (Part ${part})`)) part += 1;
    const rightName = `${baseName} (Part ${part})`;
    for (const item of rightItems) item.section = rightName;
    groups.splice(bestIndex + 1, 0, { name: rightName, items: rightItems });
  }

  // Rebuild the ordered list from the (possibly reordered) groups.
  return groups.flatMap((group) => group.items);
}

function toFormQuestions(questions: WorkingQuestion[]): FormDefinition["questions"] {
  return questions.map((question) => {
    const clean: FormDefinition["questions"][number] = {
      text: question.text.trim(),
      type: question.type,
      required: question.required,
      options: isChoiceType(question.type) ? question.options.map((option) => option.trim()) : [],
    };
    if (question.section.trim()) clean.section = question.section.trim();
    if (question.type === "LINEAR_SCALE") {
      const scale: Scale = question.scale ? { ...question.scale } : { min: 1, max: 5 };
      if (scale.lowLabel) scale.lowLabel = scale.lowLabel.trim();
      if (scale.highLabel) scale.highLabel = scale.highLabel.trim();
      clean.scale = scale;
    }
    return clean;
  });
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function generateMockForm(prompt: string, options: GenerationOptions = {}): MockGenerationResult {
  const parsed = parsePrompt(prompt);
  const language = detectLanguage(prompt, options);
  const { template, matched } = detectTemplate(prompt, options);
  // The mock bank is fully localised for student feedback (English + Tamil). Other templates fall back to English.
  const bankLanguage: BankLang = template === "student_feedback" ? language : "en";
  const bank = buildBank(template, bankLanguage);
  const templateDefaults = FORM_TEMPLATE_MAP[template].options;
  const defaultCount = options.questionCount ?? parsed.totalCount ?? templateDefaults.questionCount ?? flattenBank(bank).length;

  let questions: WorkingQuestion[];
  let requiredPct: number | null;

  if (template === "student_feedback") {
    questions = buildStudentQuestions(bank, parsed, prompt, bankLanguage, { ...options, questionCount: options.questionCount });
    requiredPct = parsed.requiredPercentage ?? options.requiredPercentage ?? null;
    const detailsName = bank.sections[0]?.name ?? "Student Details";
    const suggestionName = bank.sections[2]?.name ?? "Suggestions";
    applyRequiredPercentage(questions, requiredPct, (question) => {
      if (question.section === detailsName) return 0;
      if (question.section === suggestionName) return 2;
      return 1;
    });
  } else if (hasDominantTypeQuotas(parsed, template)) {
    questions = buildByTypeQuotas(bank, parsed, prompt, bankLanguage, template, { ...options, questionCount: options.questionCount });
    requiredPct = parsed.requiredPercentage ?? options.requiredPercentage ?? null;
    const firstSectionName = bank.sections[0]?.name ?? "";
    applyRequiredPercentage(questions, requiredPct, (question) => {
      if (question.section === firstSectionName) return 0;
      if (question.type === "PARAGRAPH") return 2;
      return 1;
    });
  } else {
    const target = Math.min(100, Math.max(1, defaultCount));
    questions = selectGenericQuestions(bank, parsed, prompt, bankLanguage, target, options);
    requiredPct = parsed.requiredPercentage ?? options.requiredPercentage ?? null;
    const openNames = new Set(
      bank.sections
        .map((section, index) => ({ name: section.name, index }))
        .filter((section) => section.index > 0 && OPEN_SECTION_RE.test(section.name))
        .map((section) => section.name),
    );
    const detailsName = bank.sections[0]?.name ?? "";
    applyRequiredPercentage(questions, requiredPct, (question) => {
      if (openNames.has(question.section)) return 2;
      if (question.section === detailsName) return 0;
      return 1;
    });
  }

  // Enforce optional allowed question types from the advanced options.
  if (options.questionTypes && options.questionTypes.length > 0) {
    const target = questions.length;
    questions = enforceQuestionTypes(questions, options.questionTypes, bankLanguage, target);
    // Re-apply required percentage because synthetic questions default to optional.
    applyRequiredPercentage(questions, requiredPct, (question) => {
      const order = bank.sections.findIndex((section) => section.name === question.section);
      if (order === 0) return 0;
      if (order === bank.sections.length - 1) return 2;
      return 1;
    });
  }

  const desiredSections = options.sections ?? parsed.sections ?? null;
  questions = adjustSections(questions, desiredSections);

  // Safety: de-duplicate empty/duplicate options and guarantee schema validity.
  for (const question of questions) {
    if (isChoiceType(question.type)) {
      const seen = new Set<string>();
      question.options = question.options.filter((option) => {
        const trimmed = option.trim();
        const key = trimmed.toLowerCase();
        if (!trimmed || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (question.options.length < 2) {
        const fallback = synthesizeSeed(question.type, bankLanguage, 1);
        question.options = fallback.options;
      }
    } else {
      question.options = [];
    }
  }

  const title = matched ? bank.title : deriveTitleFromPrompt(prompt, bank.title);
  const description = matched
    ? bank.description
    : `This form was generated from your request: "${prompt.slice(0, 180)}${prompt.length > 180 ? "…" : ""}"`;

  const form = normalizeFormDefinition({
    title,
    description,
    questions: toFormQuestions(questions),
  });

  return { form, language: bankLanguage, template, matchedTemplate: matched };
}

export function mockModelName(template: TemplateId): string {
  return `local-template-engine:${template}`;
}

export { parsePrompt, QUESTION_TYPE_LABELS };
