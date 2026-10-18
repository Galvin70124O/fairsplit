import { Router, type RequestHandler } from "express";

/**
 * Express 4 ignores the promise an async handler returns, so a thrown error (zod, calculateSplit,
 * Prisma) became an unhandled rejection that crashed the whole server. This router forwards
 * rejections to next(), so the `errors` middleware answers with a 4xx/5xx instead.
 */
export function createRouter() {
  const router = Router();
  for (const method of ["get", "post", "put", "patch", "delete"] as const) {
    const original = router[method].bind(router) as (...args: unknown[]) => Router;
    (router as any)[method] = (path: unknown, ...handlers: RequestHandler[]) =>
      original(path, ...handlers.map(h => ((req, res, next) => {
        try { Promise.resolve(h(req, res, next)).catch(next); } catch (e) { next(e); }
      }) as RequestHandler));
  }
  return router;
}
