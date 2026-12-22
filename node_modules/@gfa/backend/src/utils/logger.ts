import pino from "pino";
import { config } from "../config/env.js";

export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "req.headers['x-csrf-token']",
      "res.headers['set-cookie']",
      "headers.authorization",
      "headers.cookie",
      "password",
      "access_token",
      "refresh_token",
      "accessToken",
      "refreshToken",
      "id_token",
      "idToken",
      "client_secret",
      "clientSecret",
      "apiKey",
      "api_key",
    ],
    censor: "[REDACTED]",
  },
  base: { service: "gfa-backend" },
});
