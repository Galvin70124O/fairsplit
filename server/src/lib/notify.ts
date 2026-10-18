import { prisma } from "./prisma.js";

export const rupees = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);

/** Settlement updates reuse the existing SETTLEMENT_REMINDER type (no enum change needed). */
export const notify = (userId: string, message: string) =>
  prisma.notification.create({ data: { userId, type: "SETTLEMENT_REMINDER", message } });
