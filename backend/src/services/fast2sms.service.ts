import { reviewerCode, reviewRole, reviewShopId } from "./play-review.service.js";
import { randomInt, timingSafeEqual } from "node:crypto";
import { db } from "../libs/db.js";
import type { OtpPurpose } from "@prisma/client";

// ---------------------------------------------------------------------------
// Fast2SMS OTP Service — Quick (No-DLT) route
// ---------------------------------------------------------------------------
// Sends a 6-digit OTP via the Fast2SMS Quick route (POST JSON, no DLT
// registration required). Stores the code in OtpVerification and handles
// verify / resend.
//
// Docs: https://docs.fast2sms.com
// Replace FAST2SMS_API_KEY in .env with a real key before production.
// ---------------------------------------------------------------------------

/** Generate a cryptographically random 6-digit string. */
function generateOtpCode(): string {
  return String(randomInt(100000, 1000000));
}

/** Expiry timestamp = now + OTP_EXPIRY_MINUTES (default 10). */
function buildExpiresAt(): Date {
  const minutes = Number(process.env.OTP_EXPIRY_MINUTES) || 10;
  return new Date(Date.now() + minutes * 60 * 1000);
}

function positiveEnvNumber(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function codesMatch(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class OtpAttemptError extends Error {
  readonly status = 429;
}

export class OtpRateLimitError extends Error {
  readonly status = 429;
}

/**
 * Sends an OTP SMS to `phone` using Fast2SMS Quick (No-DLT) route.
 * Returns the response body from Fast2SMS (useful for logging / debugging).
 */

interface Fast2SmsResponse {
  return: boolean;
  status_code: number;
  message: string[];
  request_id?: string;
}

async function callFast2Sms(phone: string, code: string): Promise<any> {
  const apiKey = process.env.FAST2SMS_API_KEY;

  if (!apiKey) {
    if (process.env.NODE_ENV !== "development" || process.env.ALLOW_DEMO_OTP !== "true") {
      throw new Error("SMS provider not configured");
    }
    console.log("Local development OTP:", code);
    return { return: true, status_code: 200, message: ["SMS sent successfully (demo)"] };
  }

  const response = await fetch("https://www.fast2sms.com/dev/bulkV2", {
    method: "POST",
    headers: {
      authorization: apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      route: "q",
      // Bypasses the DLT filter by removing words like "OTP" or "Verification"
      message: `Your secure pin is ${code} for accessing your account.`,
      language: "english",
      flash: 0,
      numbers: String(phone),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Fast2SMS responded with HTTP ${response.status}: ${response.statusText} - ${errorText}`
    );
  }

  const json = (await response.json()) as Fast2SmsResponse;;

  // Fast2SMS signals failure with return: false inside a 200 response.
  if (json.return === false) {
    throw new Error(
      `Fast2SMS error: ${JSON.stringify(json?.message ?? json)}`
    );
  }

  return json;
}

async function assertResendCooldown(
  phone: string,
  purpose: OtpPurpose,
  sessionId: string
): Promise<void> {
  const cooldownSeconds = positiveEnvNumber("OTP_RESEND_COOLDOWN_SECONDS", 30);
  const existing = await db.otpVerification.findFirst({
    where: { phone, purpose, sessionId },
    orderBy: { createdAt: "desc" },
  });
  if (!existing) return;

  const remainingSeconds = Math.ceil(
    cooldownSeconds - (Date.now() - new Date(existing.createdAt).getTime()) / 1000
  );
  if (remainingSeconds > 0) {
    throw new OtpRateLimitError(
      `Please wait ${remainingSeconds} second(s) before requesting another OTP.`
    );
  }
}

// ---------------------------------------------------------------------------
// Public service methods
// ---------------------------------------------------------------------------

/**
 * Sends a new OTP to `phone` for the given `purpose`.
 * Deletes any existing unverified OTPs for the same phone+purpose first so
 * there's always at most one live code per use-case.
 */
export async function sendOtp(
  phone: string,
  purpose: OtpPurpose,
  sessionId: string
): Promise<void> {
  await assertResendCooldown(phone, purpose, sessionId);

  const reviewCode = reviewerCode(phone, purpose);
  if (reviewCode) {
    // Never replace the OTP for a real account that happens to use this number.
    if (reviewRole(phone) === "VENDOR") {
      const existing = await db.user.findUnique({
        where: { phone }, select: { role: true, vendor: { select: { id: true } } },
      });
      if (existing && (existing.role !== "VENDOR" || existing.vendor?.id !== reviewShopId)) {
        throw new Error("Reviewer phone is already in use");
      }
    }
    await db.otpVerification.deleteMany({
      where: { phone, purpose, sessionId },
    });
    await db.otpVerification.create({
      data: {
        phone,
        code: reviewCode,
        purpose,
        sessionId,
        expiresAt: buildExpiresAt(),
      },
    });
    return;
  }
  // Only invalidate codes issued to this session. A different device's OTP
  // must not be invalidated by an unrelated request.
  await db.otpVerification.deleteMany({
    where: {
      phone,
      purpose,
      sessionId,
      ...(purpose === "DELETE_ACCOUNT" ? {} : { isVerified: false }),
    },
  });

  const code = generateOtpCode();
  const expiresAt = buildExpiresAt();

  // Persist the OTP BEFORE calling Fast2SMS. If the SMS fails the row is left
  // behind; the next sendOtp / resendOtp call will delete it and start fresh.
  await db.otpVerification.create({
    data: { phone, code, purpose, sessionId, expiresAt },
  });

  await callFast2Sms(phone, code);
}

/**
 * Verifies the `code` for `phone` + `purpose`.
 * On success marks the row as verified so it can't be reused.
 * Returns the verified OtpVerification record.
 *
 * Throws with a user-friendly message on any failure so the controller can
 * return it directly to the client.
 */
export async function verifyOtp(
  phone: string,
  code: string,
  purpose: OtpPurpose,
  sessionId: string
): Promise<void> {
  const record = await db.otpVerification.findFirst({
    where: { phone, purpose, sessionId, isVerified: false },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    throw new Error("Invalid OTP. Please check the code and try again.");
  }

  if (record.expiresAt < new Date()) {
    // Clean up the expired row so it doesn't clutter the table.
    await db.otpVerification.delete({ where: { id: record.id } });
    throw new Error(
      "Your OTP has expired. Please request a new one."
    );
  }

  const now = new Date();
  if (record.lockedUntil && record.lockedUntil > now) {
    const minutes = Math.ceil((record.lockedUntil.getTime() - now.getTime()) / 60000);
    throw new OtpAttemptError(
      `Too many incorrect OTP attempts. Please try again in ${minutes} minute(s).`
    );
  }

  if (record.lockedUntil && record.lockedUntil <= now) {
    await db.otpVerification.update({
      where: { id: record.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    record.failedAttempts = 0;
    record.lockedUntil = null;
  }

  if (!codesMatch(code, record.code)) {
    const maxAttempts = positiveEnvNumber("OTP_MAX_ATTEMPTS", 5);
    const failedAttempts = record.failedAttempts + 1;
    const lockedUntil = failedAttempts >= maxAttempts
      ? new Date(now.getTime() + positiveEnvNumber("OTP_LOCK_MINUTES", 15) * 60 * 1000)
      : null;

    await db.otpVerification.update({
      where: { id: record.id },
      data: {
        failedAttempts,
        ...(lockedUntil ? { lockedUntil } : {}),
      },
    });

    if (lockedUntil) {
      throw new OtpAttemptError(
        `Too many incorrect OTP attempts. Please try again in ${positiveEnvNumber("OTP_LOCK_MINUTES", 15)} minute(s).`
      );
    }
    throw new Error(
      `Invalid OTP. ${maxAttempts - failedAttempts} attempt(s) remaining.`
    );
  }

  // Mark verified — caller can use this confirmation to proceed with signup /
  // login / phone-change.
  await db.otpVerification.update({
    where: { id: record.id },
    data: { isVerified: true },
  });
}

/**
 * Resends a fresh OTP to `phone` for `purpose`.
 * Internally delegates to `sendOtp` which handles cleanup of old codes.
 */
export async function resendOtp(
  phone: string,
  purpose: OtpPurpose,
  sessionId: string
): Promise<void> {
  await sendOtp(phone, purpose, sessionId);
}
