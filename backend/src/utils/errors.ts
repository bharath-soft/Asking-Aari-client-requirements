export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code: string, message: string, details?: unknown): AppError =>
  new AppError(400, code, message, details);

export const unauthorized = (code: string, message: string): AppError => new AppError(401, code, message);

export const forbidden = (code: string, message: string): AppError => new AppError(403, code, message);

export const notFound = (message = "Resource not found"): AppError => new AppError(404, "NOT_FOUND", message);

export const conflict = (code: string, message: string): AppError => new AppError(409, code, message);

export const unprocessable = (code: string, message: string, details?: unknown): AppError =>
  new AppError(422, code, message, details);
