import { Router } from "express";
import { getAuth, requireAuth } from "../middleware/auth.js";
import { getGenerationForUser, listGenerationsForUser } from "../repositories/history.repo.js";
import { asyncHandler } from "../utils/async-handler.js";
import { notFound } from "../utils/errors.js";
import { parseLimitQuery, parseUuidParam } from "../utils/validate.js";

const router = Router();

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const limit = parseLimitQuery(req.query.limit, 50);
    const history = await listGenerationsForUser(auth.userId, limit);
    res.json({ history });
  }),
);

router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const id = parseUuidParam(req.params.id, "history id");
    const item = await getGenerationForUser(auth.userId, id);
    if (!item) throw notFound("Generation history item not found");
    res.json({ item });
  }),
);

export default router;
