-- AlterTable
ALTER TABLE "OtpVerification"
ADD COLUMN     "sessionId" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "failedAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lockedUntil" TIMESTAMP(3);

-- Drop old index
DROP INDEX "OtpVerification_phone_code_key";

-- CreateIndex
CREATE UNIQUE INDEX "OtpVerification_phone_code_sessionId_key" ON "OtpVerification"("phone", "code", "sessionId");

-- CreateIndex
CREATE INDEX "OtpVerification_phone_purpose_sessionId_idx" ON "OtpVerification"("phone", "purpose", "sessionId");
