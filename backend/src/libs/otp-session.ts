import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";

export const OTP_SESSION_COOKIE = "otp_session";

const OTP_SESSION_TTL_MS = 30 * 60 * 1000;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: OTP_SESSION_TTL_MS,
  };
}

export function hashOtpSession(sessionId: string): string {
  return createHash("sha256").update(sessionId).digest("hex");
}

export function otpSessionHashFromRequest(req: Request): string | null {
  const sessionId = req.cookies?.[OTP_SESSION_COOKIE];
  return typeof sessionId === "string" && sessionId.length > 0
    ? hashOtpSession(sessionId)
    : null;
}

export function ensureOtpSession(req: Request, res: Response): string {
  const existing = otpSessionHashFromRequest(req);
  if (existing) return existing;

  const sessionId = randomBytes(32).toString("hex");
  res.cookie(OTP_SESSION_COOKIE, sessionId, cookieOptions());
  return hashOtpSession(sessionId);
}

export function clearOtpSessionCookie(res: Response): void {
  res.clearCookie(OTP_SESSION_COOKIE, cookieOptions());
}
