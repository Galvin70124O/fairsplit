import jwt from "jsonwebtoken";
/** Session token (JWT, 7 days) for a user id. */
export const signToken = (userId: string) => jwt.sign({ userId }, process.env.JWT_SECRET || "development-secret", { expiresIn: "7d" });
