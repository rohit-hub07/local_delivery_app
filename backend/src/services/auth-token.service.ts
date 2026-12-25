import { createHash, randomBytes } from "node:crypto";
import type { Prisma, TokenType } from "@prisma/client";
import { db } from "../libs/db.js";

export const TOKEN_TTL_MS: Record<TokenType, number> = {
  EMAIL_VERIFICATION: 24 * 60 * 60 * 1000,
  PASSWORD_RESET: 20 * 60 * 1000,
  ACCOUNT_DELETION: 30 * 60 * 1000,
};

export class AuthTokenError extends Error {
  constructor(
    public readonly code: "INVALID_TOKEN" | "EXPIRED_TOKEN",
    message: string
  ) {
    super(message);
    this.name = "AuthTokenError";
  }
}

export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateRawToken(): string {
  return randomBytes(32).toString("hex");
}

export interface PendingSignupData {
  name: string;
  phone: string;
  email: string;
  address: string;
  role: "CUSTOMER" | "VENDOR";
  passwordHash: string;
}

export async function issuePendingSignupToken(data: PendingSignupData): Promise<string> {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS.EMAIL_VERIFICATION);

  await db.authToken.deleteMany({
    where: {
      OR: [
        { pendingEmail: data.email },
        { pendingPhone: data.phone },
        { userId: null, expiresAt: { lte: new Date() } },
      ],
    },
  });
  await db.authToken.create({
    data: {
      tokenHash,
      userId: null,
      type: "EMAIL_VERIFICATION",
      payload: data as unknown as Prisma.InputJsonObject,
      pendingEmail: data.email,
      pendingPhone: data.phone,
      expiresAt,
    },
  });

  return rawToken;
}

export async function issueAuthToken(
  userId: string,
  type: TokenType
): Promise<string> {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS[type]);

  await db.authToken.deleteMany({
    where: {
      userId,
      type,
      OR: [{ usedAt: { not: null } }, { expiresAt: { lte: new Date() } }],
    },
  });
  await db.authToken.deleteMany({ where: { userId, type } });
  await db.authToken.create({
    data: { tokenHash, userId, type, expiresAt },
  });

  return rawToken;
}

export async function findValidAuthToken(rawToken: string, type: TokenType) {
  const record = await db.authToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
  });

  if (!record) {
    throw new AuthTokenError("INVALID_TOKEN", "Invalid or already used link.");
  }
  if (record.type !== type || record.usedAt !== null) {
    throw new AuthTokenError("INVALID_TOKEN", "Invalid or already used link.");
  }
  if (record.expiresAt <= new Date()) {
    await db.authToken.deleteMany({ where: { id: record.id } });
    throw new AuthTokenError("EXPIRED_TOKEN", "This link has expired. Please request a new one.");
  }

  return record;
}

export async function consumeAuthToken(rawToken: string, type: TokenType) {
  const record = await findValidAuthToken(rawToken, type);

  const deleted = await db.authToken.deleteMany({
    where: {
      tokenHash: hashToken(rawToken),
      type,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
  });

  if (deleted.count !== 1) {
    throw new AuthTokenError("INVALID_TOKEN", "Invalid or already used link.");
  }

  return record;
}

export async function invalidateAuthTokens(
  userId: string,
  types?: TokenType[]
): Promise<void> {
  await db.authToken.deleteMany({
    where: { userId, ...(types ? { type: { in: types } } : {}) },
  });
}
