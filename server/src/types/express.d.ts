import type { JwtPayload } from "jsonwebtoken";
declare global { namespace Express { interface Request { auth?: JwtPayload & { userId: string }; authVia?: "cookie" | "bearer" } } }
export {};
