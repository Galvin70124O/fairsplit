import type { CookieOptions, Request, Response } from "express";
import { signToken } from "./token.js";

/** The login session: a JWT in an httpOnly cookie, so page scripts (and any XSS) can't read it. */
export const SESSION_COOKIE = "fs_session";
/**
 * A readable companion cookie holding only "1". It carries no secret and grants nothing: it just tells the page a
 * session probably exists, so signed-out visitors skip the GET /api/auth/me check (and its 401) entirely.
 * /api/auth/me stays the only authority on who is signed in.
 */
export const HINT_COOKIE = "fs_signed_in";
const WEEK = 7 * 24 * 60 * 60 * 1000;

// Secure whenever the request came in over HTTPS (Render, behind "trust proxy"); plain http in local dev and tests.
const options = (req: Request, httpOnly: boolean): CookieOptions => ({ httpOnly, secure: req.secure, sameSite: "lax", path: "/" });

export function setSession(req: Request, res: Response, userId: string) {
  res.cookie(SESSION_COOKIE, signToken(userId), { ...options(req, true), maxAge: WEEK });
  res.cookie(HINT_COOKIE, "1", { ...options(req, false), maxAge: WEEK });
}
export function clearSession(req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE, options(req, true));
  res.clearCookie(HINT_COOKIE, options(req, false));
}
