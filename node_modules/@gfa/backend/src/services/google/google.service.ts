import type { FormDefinition } from "@gfa/shared";
import { config } from "../../config/env.js";
import { newId } from "../../utils/crypto.js";
import { createLiveGoogleForm } from "./live.service.js";

export interface CreatedGoogleForm {
  googleFormId: string;
  googleFormUrl: string;
}

/**
 * Mock Google integration: simulates a successful Google Form creation and points
 * to a local preview page rendered by the backend (no Google account needed).
 */
export function createMockGoogleForm(_form: FormDefinition): CreatedGoogleForm {
  const googleFormId = `mockform-${newId()}`;
  const googleFormUrl = `${config.backendUrl}/api/mock-google/forms/${encodeURIComponent(googleFormId)}/viewform`;
  return { googleFormId, googleFormUrl };
}

export async function createGoogleFormForUser(userId: string, form: FormDefinition): Promise<CreatedGoogleForm> {
  if (config.google.integrationMode === "live") {
    return createLiveGoogleForm(userId, form);
  }
  return createMockGoogleForm(form);
}

export function isMockGoogleMode(): boolean {
  return config.google.integrationMode === "mock";
}
