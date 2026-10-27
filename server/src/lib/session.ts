import type { CookieOptions, NextFunction, Request, Response } from "express";
import { signToken, verifyToken } from "./token.js";

/** The login session: a JWT in an httpOnly cookie, so page scripts (and any XSS) can't read it. */
export const SESSION_COOKIE = "fs_session";
/**
 * A readable companion cookie holding only "1". It carries no secret and grants nothing: it just tells the page a
 * session probably exists, so signed-out visitors skip the GET /api/auth/me check (and its 401) entirely.
 * /api/auth/me stays the only authority on who is signed in. It always expires with the session it describes.
 */
export const HINT_COOKIE = "fs_signed_in";
const MONTH = 30 * 24 * 60 * 60 * 1000;

// Secure whenever the request came in over HTTPS (Render, behind "trust proxy"); plain http in local dev and tests.
const options = (req: Request, httpOnly: boolean): CookieOptions => ({ httpOnly, secure: req.secure, sameSite: "lax", path: "/" });

export function setSession(req: Request, res: Response, userId: string) {
  res.cookie(SESSION_COOKIE, signToken(userId), { ...options(req, true), maxAge: MONTH });
  res.cookie(HINT_COOKIE, "1", { ...options(req, false), maxAge: MONTH });
}
export function clearSession(req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE, options(req, true));
  res.clearCookie(HINT_COOKIE, options(req, false));
}
/** (Re)sets the hint so it expires exactly when the session token does (`exp`, in seconds since 1970). */
export function setHint(req: Request, res: Response, exp: number | undefined) {
  const expires = new Date((exp ?? Date.now() / 1000 + MONTH / 1000) * 1000);
  res.cookie(HINT_COOKIE, "1", { ...options(req, false), expires });
}

/**
 * Keeps the hint in step with the real session on every page load (HTML navigation, which carries the httpOnly
 * cookie): a valid session without the hint gets it back, so a missing hint can never make a valid session look
 * signed out; no valid session clears a leftover hint and any invalid session cookie.
 */
export function syncHint(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "GET" || req.path.startsWith("/api/") || !(req.headers.accept ?? "").includes("text/html")) return next();
  const token = req.cookies?.[SESSION_COOKIE];
  const session = verifyToken(token);
  const hint = req.cookies?.[HINT_COOKIE] === "1";
  if (session && !hint) setHint(req, res, session.exp);
  else if (!session && (hint || token)) clearSession(req, res);
  next();
}
