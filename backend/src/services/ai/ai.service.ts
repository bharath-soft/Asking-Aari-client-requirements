import type { FormDefinition, GenerationOptions } from "@gfa/shared";
import { config } from "../../config/env.js";
import { generateMockForm } from "./mock-generator.js";
import { generateWithOpenAI } from "./openai-provider.js";

export interface AiGenerationResult {
  form: FormDefinition;
  provider: "openai" | "mock";
  model: string;
}

export async function generateFormWithAi(prompt: string, options: GenerationOptions = {}): Promise<AiGenerationResult> {
  if (config.ai.provider === "openai") {
    return generateWithOpenAI(prompt, options);
  }
  const result = generateMockForm(prompt, options);
  return {
    form: result.form,
    provider: "mock",
    model: `local-template-engine (${result.language === "ta" ? "Tamil" : "English"} · ${result.template})`,
  };
}

export function getAiProviderInfo(): { provider: "openai" | "mock"; model: string } {
  return {
    provider: config.ai.provider,
    model: config.ai.provider === "openai" ? config.ai.model : "local-template-engine",
  };
}
