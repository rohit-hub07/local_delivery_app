-- Pre-migration check for phone normalization collisions (run before applying):
-- SELECT phone FROM "User" WHERE '+' || phone IN (SELECT phone FROM "User") OR '+91' || phone IN (SELECT phone FROM "User");
-- Resolve any duplicates before migrating so the unique index on "User"."phone" stays valid.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "email" TEXT,
ADD COLUMN "passwordHash" TEXT,
ADD COLUMN "emailVerified" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- Normalize existing phone numbers to E.164 (+91XXXXXXXXXX) without dropping data.
UPDATE "User" SET "phone" = '+' || "phone" WHERE "phone" ~ '^91[6-9][0-9]{9}$';
UPDATE "User" SET "phone" = '+91' || "phone" WHERE "phone" ~ '^[6-9][0-9]{9}$';
UPDATE "VendorCustomers" SET "customerPhone" = '+' || "customerPhone" WHERE "customerPhone" ~ '^91[6-9][0-9]{9}$';
UPDATE "VendorCustomers" SET "customerPhone" = '+91' || "customerPhone" WHERE "customerPhone" ~ '^[6-9][0-9]{9}$';

-- CreateEnum
CREATE TYPE "TokenType" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET', 'ACCOUNT_DELETION');

-- CreateTable
CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "TokenType" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthToken_userId_type_idx" ON "AuthToken"("userId", "type");

-- CreateIndex
CREATE INDEX "AuthToken_userId_type_expiresAt_idx" ON "AuthToken"("userId", "type", "expiresAt");

-- AddForeignKey
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Remove obsolete OTP purposes (signup/login/delete-account are now password + email based).
-- Unrelated CHANGE_PHONE OTP support and its table are preserved.
DELETE FROM "OtpVerification" WHERE "purpose" IN ('SIGNUP', 'LOGIN', 'DELETE_ACCOUNT');
ALTER TYPE "OtpPurpose" RENAME TO "OtpPurpose_old";
CREATE TYPE "OtpPurpose" AS ENUM ('CHANGE_PHONE');
ALTER TABLE "OtpVerification" ALTER COLUMN "purpose" TYPE "OtpPurpose" USING ("purpose"::text::"OtpPurpose");
DROP TYPE "OtpPurpose_old";
