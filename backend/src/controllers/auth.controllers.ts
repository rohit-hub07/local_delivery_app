import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Request, Response } from "express";
import { db } from "../libs/db.js";
import { clearAuthCookie, setAuthCookie } from "../utils/auth-cookie.js";
import { normalizePhone } from "../utils/phone.js";
import { EmailSchema, PasswordConfirmationSchema, PasswordSchema, PhoneSchema, TokenSchema } from "../utils/validation.js";
import {
  AuthTokenError,
  consumeAuthToken,
  invalidateAuthTokens,
  issueAuthToken,
} from "../services/auth-token.service.js";
import {
  AccountDeletionUserNotFoundError,
  deleteAccountByToken,
} from "../services/account-deletion.service.js";
import {
  createUserFromPendingSignup,
  PendingSignupConflictError,
} from "../services/pending-signup.service.js";
import {
  sendAccountDeletionEmail,
  sendAccountSetupEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../services/email.service.js";

const VerifyEmailSchema = z.object({ token: TokenSchema });
const ForgotPasswordSchema = z.object({ email: EmailSchema });
const ResetPasswordSchema = z.object({ token: TokenSchema }).and(PasswordConfirmationSchema);
const AccountSetupRequestSchema = z.object({ phone: PhoneSchema, email: EmailSchema });

const GENERIC_FORGOT_RESPONSE =
  "If an account exists for this email address and it is verified, we've sent password reset instructions.";
const GENERIC_SETUP_RESPONSE =
  "If this phone number needs account setup, we've sent instructions to the registered email.";

function toUserPayload(user: {
  id: string;
  name: string;
  phone: string;
  role: string;
  address: string;
  email?: string | null;
  emailVerified?: boolean;
}) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    role: user.role,
    address: user.address,
    email: user.email ?? null,
    emailVerified: user.emailVerified ?? false,
  };
}

function tokenErrorResponse(res: Response, error: unknown) {
  if (error instanceof AuthTokenError) {
    return res.status(error.code === "EXPIRED_TOKEN" ? 410 : 400).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
  console.error("Token handling failed");
  return res.status(500).json({ success: false, message: "Internal Server Error" });
}

export const verifyEmailController = async (req: Request, res: Response) => {
  try {
    const parsed = VerifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    let record;
    try {
      record = await consumeAuthToken(parsed.data.token, "EMAIL_VERIFICATION");
    } catch (error) {
      return tokenErrorResponse(res, error);
    }

    if (record.payload) {
      try {
        const newUser = await createUserFromPendingSignup(record.payload);
        setAuthCookie(res, newUser.id);
        return res.status(201).json({
          success: true,
          message: "Account created and email verified successfully.",
          user: toUserPayload(newUser),
        });
      } catch (error) {
        if (error instanceof PendingSignupConflictError) {
          return res.status(409).json({ success: false, message: error.message });
        }
        throw error;
      }
    }

    if (!record.userId) {
      return tokenErrorResponse(res, new AuthTokenError("INVALID_TOKEN", "Invalid or already used link."));
    }

    const user = await db.user.findUnique({
      where: { id: record.userId },
      select: { id: true, email: true, emailVerified: true },
    });

    if (!user || !user.email) {
      return res.status(400).json({ success: false, message: "Invalid verification link." });
    }
    if (user.emailVerified) {
      return res.status(200).json({ success: true, message: "Email is already verified." });
    }

    await db.user.update({
      where: { id: user.id },
      data: { emailVerified: true },
    });

    return res.status(200).json({ success: true, message: "Email verified successfully." });
  } catch (error: any) {
    console.error("Email verification failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const resendVerificationController = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const account = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, name: true, email: true, emailVerified: true },
    });

    if (!account) {
      return res.status(401).json({ success: false, message: "User not found" });
    }
    if (account.emailVerified) {
      return res.status(400).json({ success: false, message: "Email is already verified." });
    }
    if (!account.email) {
      return res.status(400).json({ success: false, message: "No email address on this account." });
    }

    const token = await issueAuthToken(account.id, "EMAIL_VERIFICATION");
    try {
      await sendVerificationEmail({ to: account.email, name: account.name, token });
    } catch (error: any) {
      console.error("Failed to resend verification email:", error?.message);
      return res.status(502).json({
        success: false,
        message: "Could not send verification email. Please try again later.",
      });
    }

    return res.status(200).json({ success: true, message: "Verification email sent." });
  } catch (error: any) {
    console.error("Resend verification failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const forgotPasswordController = async (req: Request, res: Response) => {
  try {
    const parsed = ForgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, emailVerified: true, passwordHash: true },
    });

    if (user && user.email && user.emailVerified && user.passwordHash) {
      try {
        const token = await issueAuthToken(user.id, "PASSWORD_RESET");
        await sendPasswordResetEmail({ to: user.email, name: user.name, token });
      } catch (error: any) {
        console.error("Failed to send password reset email:", error?.message);
      }
    }

    return res.status(200).json({ success: true, message: GENERIC_FORGOT_RESPONSE });
  } catch (error: any) {
    console.error("Forgot password failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const resetPasswordController = async (req: Request, res: Response) => {
  try {
    const parsed = ResetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    const { token, password } = parsed.data;
    let record;
    try {
      record = await consumeAuthToken(token, "PASSWORD_RESET");
    } catch (error) {
      return tokenErrorResponse(res, error);
    }

    if (!record.userId) {
      return tokenErrorResponse(res, new AuthTokenError("INVALID_TOKEN", "Invalid or already used link."));
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await db.user.update({
      where: { id: record.userId },
      data: { passwordHash },
    });
    await invalidateAuthTokens(record.userId);
    clearAuthCookie(res);

    return res.status(200).json({
      success: true,
      message: "Password reset successfully. Please log in with your new password.",
    });
  } catch (error: any) {
    console.error("Password reset failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const requestAccountDeletionController = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const account = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, name: true, email: true, emailVerified: true },
    });

    if (!account || !account.email || !account.emailVerified) {
      return res.status(400).json({
        success: false,
        message: "A verified email address is required to confirm account deletion.",
      });
    }

    const token = await issueAuthToken(account.id, "ACCOUNT_DELETION");
    try {
      await sendAccountDeletionEmail({ to: account.email, name: account.name, token });
    } catch (error: any) {
      console.error("Failed to send account deletion email:", error?.message);
      return res.status(502).json({
        success: false,
        message: "Could not send confirmation email. Please try again later.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Confirmation email sent. Open the link in the email to permanently delete your account.",
    });
  } catch (error: any) {
    console.error("Account deletion request failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const confirmAccountDeletionController = async (req: Request, res: Response) => {
  try {
    const parsed = VerifyEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    await deleteAccountByToken(parsed.data.token);
    clearAuthCookie(res);
    return res.status(200).json({ success: true, message: "Account deleted successfully" });
  } catch (error: any) {
    if (error instanceof AuthTokenError) {
      return tokenErrorResponse(res, error);
    }
    if (error instanceof AccountDeletionUserNotFoundError) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    console.error("Account deletion failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const requestAccountSetupController = async (req: Request, res: Response) => {
  try {
    const parsed = AccountSetupRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    const phone = normalizePhone(parsed.data.phone)!;
    const { email } = parsed.data;
    const user = await db.user.findUnique({
      where: { phone },
      select: { id: true, name: true, email: true, passwordHash: true },
    });

    if (user && !user.passwordHash && (!user.email || user.email === email)) {
      const emailOwner = await db.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (!emailOwner || emailOwner.id === user.id) {
        if (!user.email) {
          await db.user.update({ where: { id: user.id }, data: { email } });
        }
        try {
          const token = await issueAuthToken(user.id, "EMAIL_VERIFICATION");
          await sendAccountSetupEmail({ to: email, name: user.name, token });
        } catch (error: any) {
          console.error("Failed to send account setup email:", error?.message);
        }
      }
    }

    return res.status(200).json({ success: true, message: GENERIC_SETUP_RESPONSE });
  } catch (error: any) {
    console.error("Account setup request failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const completeAccountSetupController = async (req: Request, res: Response) => {
  try {
    const parsed = z.object({ token: TokenSchema }).and(PasswordConfirmationSchema).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    const { token, password } = parsed.data;
    let record;
    try {
      record = await consumeAuthToken(token, "EMAIL_VERIFICATION");
    } catch (error) {
      return tokenErrorResponse(res, error);
    }

    if (!record.userId || record.payload) {
      return tokenErrorResponse(res, new AuthTokenError("INVALID_TOKEN", "Invalid or already used link."));
    }

    const user = await db.user.findUnique({
      where: { id: record.userId },
      select: { id: true, name: true, phone: true, role: true, address: true, email: true, emailVerified: true, passwordHash: true },
    });

    if (!user || !user.email) {
      return res.status(400).json({ success: false, message: "Invalid setup link." });
    }
    if (user.passwordHash) {
      return res.status(400).json({ success: false, message: "Account is already set up. Please log in." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash, emailVerified: true },
    });
    await invalidateAuthTokens(user.id);
    setAuthCookie(res, user.id);

    return res.status(200).json({
      success: true,
      message: "Account setup complete.",
      user: toUserPayload({ ...user, emailVerified: true }),
    });
  } catch (error: any) {
    console.error("Account setup failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
