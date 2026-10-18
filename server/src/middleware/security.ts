import rateLimit from "express-rate-limit";

/**
 * Login and register: 10 attempts per 15 minutes per IP (AUTH_RATE_LIMIT overrides the count, e.g. in tests).
 * Behind Render's proxy this relies on app.set("trust proxy", 1) so the real client IP is used.
 */
export const createAuthLimiter = (limit = Number(process.env.AUTH_RATE_LIMIT) || 10) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait 15 minutes and try again." },
});
export const authLimiter = createAuthLimiter();
