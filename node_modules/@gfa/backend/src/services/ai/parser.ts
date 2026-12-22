import type { QuestionType } from "@gfa/shared";

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
};

const COUNT_TOKEN = "(?:\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)";

function parseCountToken(token: string): number | null {
  const normalized = token.trim().toLowerCase();
  if (/^\d+$/.test(normalized)) {
    const value = Number(normalized);
    return Number.isFinite(value) ? value : null;
  }
  return NUMBER_WORDS[normalized] ?? null;
}

export interface ParsedPrompt {
  typeCounts: Partial<Record<QuestionType, number>>;
  teachingQualityCount: number | null;
  openEndedCount: number | null;
  totalCount: number | null;
  requiredPercentage: number | null;
  allRequired: boolean;
  sections: number | null;
  mentionsSuggestions: boolean;
  preferRatings: boolean;
}

const TYPE_KEYWORD_PATTERNS: Array<{ type: QuestionType; keyword: string }> = [
  { type: "MULTIPLE_CHOICE", keyword: "(?:multiple[\\s-]?choice|mcq)" },
  { type: "SHORT_ANSWER", keyword: "(?:short[\\s-]?answer|one[\\s-]?word|brief[\\s-]?answer)" },
  { type: "CHECKBOX", keyword: "(?:check[\\s-]?box(?:es)?|multi[\\s-]?select)" },
  { type: "DROPDOWN", keyword: "(?:drop[\\s-]?down)" },
  { type: "LINEAR_SCALE", keyword: "(?:linear[\\s-]?scale|rating|scale)" },
  { type: "PARAGRAPH", keyword: "(?:long[\\s-]?answer|paragraph|open[\\s-]?ended)" },
  { type: "DATE", keyword: "(?:date)" },
];

function parseTypeCounts(prompt: string): Partial<Record<QuestionType, number>> {
  const counts: Partial<Record<QuestionType, number>> = {};
  for (const { type, keyword } of TYPE_KEYWORD_PATTERNS) {
    const regex = new RegExp(
      `\\b(${COUNT_TOKEN})\\s+(?:[a-z-]+\\s+){0,2}?(?:${keyword})(?:\\s+[a-z-]+){0,2}\\s+questions?\\b`,
      "gi",
    );
    let match: RegExpExecArray | null;
    while ((match = regex.exec(prompt)) !== null) {
      const raw = match[0];
      // "5-point rating questions" describes a scale, not a count of five questions.
      if (/\bpoints?\b/i.test(raw)) continue;
      const value = match[1] ? parseCountToken(match[1]) : null;
      if (value !== null && value > 0) {
        counts[type] = (counts[type] ?? 0) + value;
        break;
      }
    }
  }
  return counts;
}

function parseTeachingQualityCount(prompt: string): number | null {
  const regex = new RegExp(
    `\\b(${COUNT_TOKEN})\\s+(?:teaching|teacher|instruction|classroom|lecture)[\\s-]*(?:quality|related|practice|skill)[a-z]*(?:\\s+[a-z-]+){0,3}\\s+questions?\\b`,
    "i",
  );
  const match = regex.exec(prompt);
  if (!match?.[1]) return null;
  return parseCountToken(match[1]);
}

function parseOpenEndedCount(prompt: string): number | null {
  const regex = new RegExp(
    `\\b(a|an|${COUNT_TOKEN})\\s+(?:(?:open[\\s-]?ended|paragraph|suggestion|long[\\s-]?answer|descriptive|written|text|comment)\\s*){1,3}questions?\\b`,
    "i",
  );
  const match = regex.exec(prompt);
  if (!match?.[1]) return null;
  return parseCountToken(match[1]);
}

function parseTotalCount(prompt: string): number | null {
  const direct = /\b(\d{1,3})\s+(?:total\s+)?(?:questions|items)\b/i.exec(prompt);
  if (direct?.[1]) {
    const value = Number(direct[1]);
    if (value > 0) return value;
  }
  const hyphenated = /\b(\d{1,3})[-\s]question(?:\s+(?:form|survey|quiz))?\b/i.exec(prompt);
  if (hyphenated?.[1]) {
    const value = Number(hyphenated[1]);
    if (value > 0) return value;
  }
  return null;
}

function parseRequiredPercentage(prompt: string): { percentage: number | null; allRequired: boolean } {
  const allPatterns = [
    /\b(?:make|mark|keep|set)\s+(?:all|every|each)(?:\s+of\s+the)?\s+questions?\s+(?:mandatory|required|compulsory)\b/i,
    /\b(?:all|every|each)(?:\s+of\s+the)?\s+questions?\s+(?:should\s+be\s+|are\s+|must\s+be\s+|as\s+)?(?:mandatory|required|compulsory)\b/i,
    /\b(?:all|every|each)\s+(?:questions?\s+)?(?:should\s+be\s+|are\s+|must\s+be\s+)?(?:mandatory|required|compulsory)\b/i,
  ];
  if (allPatterns.some((pattern) => pattern.test(prompt))) {
    return { percentage: 100, allRequired: true };
  }
  const pctPattern =
    /\b(\d{1,3})\s*%\s*(?:of\s+(?:the\s+)?(?:questions?\s+)?)?(?:should\s+be\s+|are\s+|as\s+|must\s+be\s+)?(?:mandatory|required|compulsory)\b/i;
  const match = pctPattern.exec(prompt);
  if (match?.[1]) {
    const value = Math.max(0, Math.min(100, Number(match[1])));
    if (Number.isFinite(value)) return { percentage: value, allRequired: value === 100 };
  }
  return { percentage: null, allRequired: false };
}

function parseSections(prompt: string): number | null {
  const regex = new RegExp(`\\b(${COUNT_TOKEN}|ten)\\s+(?:sections?|parts?)\\b`, "i");
  const match = regex.exec(prompt);
  if (!match?.[1]) return null;
  const value = parseCountToken(match[1]);
  return value !== null && value >= 1 && value <= 20 ? value : null;
}

export function parsePrompt(prompt: string): ParsedPrompt {
  const typeCounts = parseTypeCounts(prompt);
  const teachingQualityCount = parseTeachingQualityCount(prompt);
  const openEndedCount = parseOpenEndedCount(prompt);
  const totalCount = parseTotalCount(prompt);
  const { percentage, allRequired } = parseRequiredPercentage(prompt);
  const sections = parseSections(prompt);
  const mentionsSuggestions = /\bsuggestions?\b/i.test(prompt);
  const preferRatings = /(?:mostly|mainly|primarily|largely|maximum|more)\s+(?:\w+\s+){0,3}(?:rating|ratings|linear[\s-]?scale|scale|5[\s-]?point)/i.test(
    prompt,
  );

  return {
    typeCounts,
    teachingQualityCount,
    openEndedCount,
    totalCount,
    requiredPercentage: percentage,
    allRequired,
    sections,
    mentionsSuggestions,
    preferRatings,
  };
}
