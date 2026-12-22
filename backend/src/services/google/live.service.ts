import type { FormDefinition } from "@gfa/shared";
import { getValidGoogleAccessToken } from "../oauth.service.js";
import { AppError, unauthorized } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import {
  buildBatchUpdateRequests,
  buildCreateFormBody,
  fallbackResponderUri,
  type GoogleFormRequest,
  type GoogleFormResource,
} from "./payload.js";

const FORMS_API = "https://forms.googleapis.com/v1/forms";
const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
const FORMS_TIMEOUT_MS = 25_000;

interface GoogleErrorBody {
  error?: { code?: number; message?: string; status?: string };
}

async function readGoogleError(response: Response): Promise<{ status: number; message: string }> {
  const body = (await response.json().catch(() => null)) as GoogleErrorBody | null;
  return {
    status: response.status,
    message: body?.error?.message ?? `Google API request failed with status ${response.status}`,
  };
}

function mapGoogleHttpError(status: number, message: string, context: string): AppError {
  logger.warn({ status, googleMessage: message, context }, "Google API request failed");
  if (status === 401) {
    return unauthorized("GOOGLE_RECONNECT_REQUIRED", "Your Google connection has expired. Please reconnect your Google account.");
  }
  if (status === 403) {
    return new AppError(
      403,
      "GOOGLE_PERMISSION_DENIED",
      "Google denied the request. Make sure the Forms API is enabled and you granted Google Forms access.",
    );
  }
  if (status === 404) {
    return new AppError(502, "GOOGLE_FORMS_NOT_FOUND", "The Google Form could not be found in your Google account.");
  }
  if (status === 429) {
    return new AppError(503, "GOOGLE_RATE_LIMITED", "Google is rate limiting requests right now. Please wait a moment and try again.");
  }
  if (status === 400) {
    return new AppError(502, "GOOGLE_BAD_REQUEST", "Google rejected the form structure. Please check the questions and try again.");
  }
  return new AppError(502, "GOOGLE_API_ERROR", "Google Forms could not complete the request. Please try again.");
}

async function deleteGoogleFormFile(formId: string, accessToken: string): Promise<void> {
  try {
    const response = await fetch(`${DRIVE_API}/${encodeURIComponent(formId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok && response.status !== 404) {
      logger.warn({ status: response.status, formId }, "Could not clean up partially created Google Form");
    }
  } catch (error) {
    logger.warn({ err: error, formId }, "Cleanup of partially created Google Form failed");
  }
}

/**
 * Creates a real Google Form via the Google Forms API (v1) and populates it with a batchUpdate.
 * Requires the user to have connected Google with the forms.body scope.
 */
export async function createLiveGoogleForm(
  userId: string,
  form: FormDefinition,
): Promise<{ googleFormId: string; googleFormUrl: string }> {
  const accessToken = await getValidGoogleAccessToken(userId);
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  // 1. Create the empty form.
  let createResponse: Response;
  try {
    createResponse = await fetch(FORMS_API, {
      method: "POST",
      headers,
      body: JSON.stringify(buildCreateFormBody(form)),
      signal: AbortSignal.timeout(FORMS_TIMEOUT_MS),
    });
  } catch (error) {
    logger.warn({ err: error }, "Google Forms create request failed");
    throw new AppError(502, "GOOGLE_UNREACHABLE", "Could not reach Google Forms. Please check your connection and try again.");
  }

  if (!createResponse.ok) {
    const { status, message } = await readGoogleError(createResponse);
    throw mapGoogleHttpError(status, message, "forms.create");
  }

  const created = (await createResponse.json().catch(() => null)) as GoogleFormResource | null;
  const googleFormId = created?.formId;
  if (!googleFormId) {
    throw new AppError(502, "GOOGLE_API_ERROR", "Google Forms returned an unexpected response while creating the form.");
  }

  // 2. Populate description, sections and questions.
  const requests: GoogleFormRequest[] = buildBatchUpdateRequests(form);
  let responderUri: string | undefined = created?.responderUri;
  if (requests.length > 0) {
    let updateResponse: Response;
    try {
      updateResponse = await fetch(`${FORMS_API}/${encodeURIComponent(googleFormId)}:batchUpdate`, {
        method: "POST",
        headers,
        body: JSON.stringify({ requests, includeFormInResponse: true }),
        signal: AbortSignal.timeout(FORMS_TIMEOUT_MS),
      });
    } catch (error) {
      logger.warn({ err: error, googleFormId }, "Google Forms batchUpdate request failed");
      await deleteGoogleFormFile(googleFormId, accessToken);
      throw new AppError(502, "GOOGLE_UNREACHABLE", "Could not reach Google Forms while adding questions. Please try again.");
    }

    if (!updateResponse.ok) {
      const { status, message } = await readGoogleError(updateResponse);
      await deleteGoogleFormFile(googleFormId, accessToken);
      throw mapGoogleHttpError(status, message, "forms.batchUpdate");
    }

    const updated = (await updateResponse.json().catch(() => null)) as { form?: GoogleFormResource } | null;
    responderUri = updated?.form?.responderUri ?? responderUri;
  }

  // 3. Resolve the responder URL (create/batchUpdate may omit it).
  if (!responderUri) {
    try {
      const getResponse = await fetch(`${FORMS_API}/${encodeURIComponent(googleFormId)}?fields=formId,responderUri`, {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (getResponse.ok) {
        const fetched = (await getResponse.json().catch(() => null)) as GoogleFormResource | null;
        if (fetched?.responderUri) responderUri = fetched.responderUri;
      }
    } catch (error) {
      logger.warn({ err: error, googleFormId }, "Could not fetch responder URI; using fallback URL");
    }
  }

  return {
    googleFormId,
    googleFormUrl: responderUri ?? fallbackResponderUri(googleFormId),
  };
}
