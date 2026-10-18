-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "recurringExpenseId" TEXT,
ADD COLUMN     "recurringPeriod" TEXT;

-- AlterTable
ALTER TABLE "RecurringExpense" ADD COLUMN     "dayOfMonth" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "lastRunAt" TIMESTAMP(3),
ADD COLUMN     "participantValues" INTEGER[];

-- CreateIndex
CREATE UNIQUE INDEX "Expense_recurringExpenseId_recurringPeriod_key" ON "Expense"("recurringExpenseId", "recurringPeriod");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_recurringExpenseId_fkey" FOREIGN KEY ("recurringExpenseId") REFERENCES "RecurringExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

