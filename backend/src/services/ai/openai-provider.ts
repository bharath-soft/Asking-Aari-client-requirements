import {
  formatZodIssues,
  formDefinitionSchema,
  normalizeFormDefinition,
  type FormDefinition,
  type GenerationOptions,
} from "@gfa/shared";
import { config } from "../../config/env.js";
import { AppError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import { buildSystemPrompt, buildUserPrompt } from "./prompt.js";

export interface OpenAIResult {
  form: FormDefinition;
  provider: "openai";
  model: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: unknown };
    finish_reason?: string;
  }>;
  error?: { message?: unknown; type?: unknown; code?: unknown };
}

/** Extracts the first JSON object from model output, tolerating code fences or brief prose. */
export function extractJsonObject(content: string): unknown {
  const trimmed = content.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const candidates = [withoutFences];
  const firstBrace = withoutFences.indexOf("{");
  const lastBrace = withoutFences.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(withoutFences.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (typeof parsed === "object" && parsed !== null) return parsed;
    } catch {
      // try next candidate
    }
  }
  throw new Error("Model response did not contain a valid JSON object");
}

export function parseAndValidateAiOutput(content: string):
  | { ok: true; form: FormDefinition }
  | { ok: false; issues: string[] } {
  let raw: unknown;
  try {
    raw = extractJsonObject(content);
  } catch {
    return { ok: false, issues: ["Response was not a valid JSON object."] };
  }
  const result = formDefinitionSchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      issues: formatZodIssues(result.error).map((issue) => `${issue.path || "form"}: ${issue.message}`),
    };
  }
  return { ok: true, form: normalizeFormDefinition(result.data) };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

async function callChatCompletion(
  messages: ChatMessage[],
  useJsonMode: boolean,
): Promise<{ content: string | null; status: number; errorBody?: unknown }> {
  const body: Record<string, unknown> = {
    model: config.ai.model,
    messages,
    temperature: 0.4,
    max_tokens: config.ai.maxOutputTokens,
  };
  if (useJsonMode) body.response_format = { type: "json_object" };

  let response: Response;
  try {
    response = await fetch(`${config.ai.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.ai.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.ai.timeoutMs),
    });
  } catch (error) {
    const isTimeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new AppError(
      504,
      isTimeout ? "AI_TIMEOUT" : "AI_PROVIDER_UNREACHABLE",
      isTimeout
        ? "The AI provider took too long to respond. Please try again."
        : "Could not reach the AI provider. Please try again.",
    );
  }

  const payload = (await response.json().catch(() => null)) as ChatCompletionResponse | null;
  if (!response.ok) {
    return {
      content: null,
      status: response.status,
      errorBody: payload?.error ?? { message: "AI provider returned an error" },
    };
  }
  const content = payload?.choices?.[0]?.message?.content;
  return {
    content: typeof content === "string" ? content : null,
    status: response.status,
  };
}

export async function generateWithOpenAI(prompt: string, options: GenerationOptions = {}): Promise<OpenAIResult> {
  const baseMessages: ChatMessage[] = [
    { role: "system", content: buildSystemPrompt() },
    { role: "user", content: buildUserPrompt(prompt, options) },
  ];
  const maxAttempts = Math.max(1, 1 + config.ai.maxRetries);
  let useJsonMode = config.ai.jsonMode;
  let lastValidationIssues: string[] = [];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const messages: ChatMessage[] =
      attempt === 1 || lastValidationIssues.length === 0
        ? baseMessages
        : [
            ...baseMessages,
            {
              role: "user",
              content: `Your previous output was rejected by the schema validator. Fix every issue below and return the complete corrected JSON object only:\n${lastValidationIssues
                .slice(0, 20)
                .map((issue) => `- ${issue}`)
                .join("\n")}`,
            },
          ];

    let result: Awaited<ReturnType<typeof callChatCompletion>>;
    try {
      result = await callChatCompletion(messages, useJsonMode);
    } catch (error) {
      if (error instanceof AppError && error.code === "AI_PROVIDER_UNREACHABLE" && attempt < maxAttempts) {
        logger.warn({ attempt }, "AI provider unreachable, retrying");
        await sleep(400 * attempt);
        continue;
      }
      throw error;
    }

    if (result.status === 400 && useJsonMode) {
      // Some OpenAI-compatible providers do not support response_format; retry without it next time.
      logger.warn("AI provider rejected response_format; retrying without JSON mode");
      useJsonMode = false;
      if (attempt < maxAttempts) continue;
    }

    if (result.content === null) {
      if (result.status === 429 || result.status >= 500) {
        if (attempt < maxAttempts) {
          await sleep(500 * attempt);
          continue;
        }
        throw new AppError(
          502,
          "AI_PROVIDER_ERROR",
          "The AI service is busy or unavailable right now. Please try again in a moment.",
        );
      }
      logger.warn({ status: result.status, error: result.errorBody }, "AI provider rejected the request");
      if (result.status === 401 || result.status === 403) {
        throw new AppError(
          502,
          "AI_PROVIDER_AUTH_FAILED",
          "The configured AI provider rejected the API credentials. Check AI_API_KEY on the server.",
        );
      }
      throw new AppError(502, "AI_PROVIDER_ERROR", "The AI provider could not generate this form. Please try again.");
    }

    const validated = parseAndValidateAiOutput(result.content);
    if (validated.ok) {
      return { form: validated.form, provider: "openai", model: config.ai.model };
    }

    lastValidationIssues = validated.issues;
    logger.warn(
      { attempt, issues: validated.issues.slice(0, 5) },
      "AI output failed schema validation",
    );
    if (attempt < maxAttempts) await sleep(300 * attempt);
  }

  throw new AppError(
    502,
    "AI_INVALID_RESPONSE",
    "The AI service returned an invalid form structure. Please rephrase your request and try again.",
    config.isProd ? undefined : lastValidationIssues,
  );
}
