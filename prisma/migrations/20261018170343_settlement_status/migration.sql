-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

-- AlterTable
ALTER TABLE "Settlement" ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "method" TEXT,
ADD COLUMN     "reference" TEXT,
ADD COLUMN     "status" "SettlementStatus" NOT NULL DEFAULT 'PENDING';

