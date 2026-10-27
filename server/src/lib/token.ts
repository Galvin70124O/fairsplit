import jwt from "jsonwebtoken";

const secret = () => process.env.JWT_SECRET || "development-secret";

/** Session token (JWT, 30 days, like the cookies in session.ts) for a user id. */
export const signToken = (userId: string) => jwt.sign({ userId }, secret(), { expiresIn: "30d" });

/** The token's payload (userId, exp in seconds), or null when it's missing, forged or expired. */
export function verifyToken(token: string | undefined): (jwt.JwtPayload & { userId: string }) | null {
  if (!token) return null;
  try { return jwt.verify(token, secret()) as never; } catch { return null; }
}
