ALTER TABLE "AuthToken" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "AuthToken" ADD COLUMN "payload" JSONB;
ALTER TABLE "AuthToken" ADD COLUMN "pendingEmail" TEXT;
ALTER TABLE "AuthToken" ADD COLUMN "pendingPhone" TEXT;
CREATE INDEX "AuthToken_pendingEmail_idx" ON "AuthToken"("pendingEmail");
CREATE INDEX "AuthToken_pendingPhone_idx" ON "AuthToken"("pendingPhone");
