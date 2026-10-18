import { prisma } from "./prisma.js";
export { formatRupees as rupees } from "./money.js";

/** Settlement updates reuse the existing SETTLEMENT_REMINDER type (no enum change needed). */
export const notify = (userId: string, message: string) =>
  prisma.notification.create({ data: { userId, type: "SETTLEMENT_REMINDER", message } });
