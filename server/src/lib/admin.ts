import type { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma.js";

/** ADMIN_EMAILS: comma-separated, case-insensitive. Read on every call so a config change needs no code change. */
export const adminEmails = () => (process.env.ADMIN_EMAILS ?? "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean);

/** Demo users are never admins, whatever their email. */
export const isAdmin = (user: { email: string; isDemo: boolean } | null | undefined) =>
  !!user && !user.isDemo && adminEmails().includes(user.email.toLowerCase());

/** For anyone who isn't an admin, admin routes don't exist (404, not 403). Use after requireAuth. */
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId }, select: { email: true, isDemo: true } });
    if (!isAdmin(user)) return res.status(404).json({ error: "Not found" });
    next();
  } catch (e) { next(e); }
}
