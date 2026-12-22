import type { User } from "@gfa/shared";

export interface AuthContext {
  user: User;
  userId: string;
  sessionTokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export {};
