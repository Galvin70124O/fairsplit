import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { SESSION_COOKIE } from "../lib/session.js";

/**
 * Normal users are signed in by the httpOnly session cookie. A Bearer token is accepted only for demo users:
 * a demo workspace runs in its own tab with a token in sessionStorage, while the admin's tab keeps the cookie.
 * Both reach the server from the same browser, so when a Bearer token is present it wins (otherwise the demo
 * tab would act as the admin); a real user's JWT sent as Bearer is refused.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    const token = bearer ?? req.cookies?.[SESSION_COOKIE];
    if (!token) return res.status(401).json({ error: "Authentication required" });
    let payload: NonNullable<Request["auth"]>;
    try { payload = jwt.verify(token, process.env.JWT_SECRET || "development-secret") as never; }
    catch { return res.status(401).json({ error: "Invalid or expired session" }); }
    if (bearer) {
      const user = await prisma.user.findUnique({ where: { id: payload.userId }, select: { isDemo: true } });
      if (!user?.isDemo) return res.status(401).json({ error: "Please sign in again" });
    }
    req.auth = payload;
    req.authVia = bearer ? "bearer" : "cookie";
    next();
  } catch (e) { next(e); }
}
