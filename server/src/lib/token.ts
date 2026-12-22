import jwt from "jsonwebtoken";

const DEVELOPMENT_SECRET = "development-secret";

/**
 * The key that signs sessions. Production (NODE_ENV=production, or Render) must set its own: the development one is
 * in the public repo, so anyone could sign in as anyone. server.ts calls this first, so the server won't start without it.
 */
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret && secret !== DEVELOPMENT_SECRET) return process.env.JWT_SECRET!;
  if (process.env.NODE_ENV === "production" || process.env.RENDER) {
    throw new Error("JWT_SECRET is missing or still the development one. Set it to a long random value in the server's environment, then start again.");
  }
  return DEVELOPMENT_SECRET;
}

/** Session token (JWT, 30 days, like the cookies in session.ts) for a user id. */
export const signToken = (userId: string) => jwt.sign({ userId }, jwtSecret(), { expiresIn: "30d" });

/** The token's payload (userId, exp in seconds), or null when it's missing, forged or expired. */
export function verifyToken(token: string | undefined): (jwt.JwtPayload & { userId: string }) | null {
  if (!token) return null;
  try { return jwt.verify(token, jwtSecret()) as never; } catch { return null; }
}
