import { formatZodIssues } from "@gfa/shared";
import { z } from "zod";
import { AppError, badRequest } from "./errors.js";

export function parseWithSchema<TSchema extends z.ZodTypeAny>(schema: TSchema, data: unknown): z.infer<TSchema> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Please check the highlighted fields and try again.", formatZodIssues(result.error));
  }
  return result.data;
}

const uuidSchema = z.string().uuid();

export function parseUuidParam(value: unknown, name = "id"): string {
  const result = uuidSchema.safeParse(value);
  if (!result.success) {
    throw badRequest("INVALID_ID", `Invalid ${name}`);
  }
  return result.data;
}

export function parseLimitQuery(value: unknown, fallback = 50): number {
  if (value === undefined || value === "") return fallback;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 100) {
    throw badRequest("VALIDATION_ERROR", "limit must be an integer between 1 and 100");
  }
  return num;
}
