import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "../libs/db.js";
import { clearAuthCookie, setAuthCookie } from "../utils/auth-cookie.js";
import { normalizeEmail, normalizePhone } from "../utils/phone.js";
import { EmailSchema, PasswordSchema, PasswordConfirmationSchema, PhoneSchema } from "../utils/validation.js";
import { hashToken, issueAuthToken, issuePendingSignupToken } from "../services/auth-token.service.js";
import { sendVerificationEmail } from "../services/email.service.js";
import { reviewRole, reviewShopId, reviewerPassword } from "../services/play-review.service.js";
import type { Request, Response } from "express";

const SignupSchema = z.object({
  name: z.string().trim().min(2, { message: "Name must be at least 2 characters long" }),
  phone: PhoneSchema,
  email: EmailSchema,
  address: z.string().trim().min(2, { message: "Address must be at least 2 characters long" }),
  role: z.enum(["CUSTOMER", "VENDOR"]).default("CUSTOMER"),
  password: PasswordSchema,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords do not match.",
  path: ["confirmPassword"],
});

const LoginSchema = z.object({
  phone: PhoneSchema,
  password: z.string().min(1, { message: "Password is required." }),
});

const UpdateUserProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters long").optional(),
  address: z.string().trim().min(2, "Address must be at least 2 characters long").optional(),
});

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

export const signupController = async (req: Request, res: Response) => {
  try {
    const parsed = SignupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    const { name, address, role, password } = parsed.data;
    const phone = normalizePhone(parsed.data.phone)!;
    const email = normalizeEmail(parsed.data.email);

    if (reviewRole(phone)) {
      return res.status(409).json({ success: false, message: "Use login for this account." });
    }

    const [existingPhone, existingEmail] = await Promise.all([
      db.user.findUnique({ where: { phone }, select: { id: true } }),
      db.user.findUnique({ where: { email }, select: { id: true } }),
    ]);

    if (existingPhone) {
      return res.status(409).json({ success: false, message: "Phone number is already registered." });
    }
    if (existingEmail) {
      return res.status(409).json({ success: false, message: "Email address is already registered." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const token = await issuePendingSignupToken({ name, phone, email, address, role, passwordHash });

    try {
      await sendVerificationEmail({ to: email, name, token });
    } catch (error: any) {
      await db.authToken.deleteMany({ where: { tokenHash: hashToken(token) } }).catch(() => {});
      console.error("Failed to send verification email:", error?.message);
      return res.status(502).json({
        success: false,
        message: "Could not send the verification email. Please try again.",
      });
    }

    return res.status(200).json({
      message: "Check your email to verify your address and finish creating your account.",
      success: true,
    });
  } catch (error: any) {
    console.error("Signup failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const loginController = async (req: Request, res: Response) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    const phone = normalizePhone(parsed.data.phone)!;
    const { password } = parsed.data;
    const reviewer = reviewRole(phone);
    if (reviewer === "VENDOR" && !reviewShopId) {
      return res.status(503).json({ success: false, message: "Review shop unavailable." });
    }
    const reviewPassword = reviewerPassword(phone);

    const include = { vendor: { select: { id: true } } };
    let user = await db.user.findUnique({ where: { phone }, include });
    const isReviewShop = user?.vendor?.id === reviewShopId;
    if (user && ((reviewer && user.role !== reviewer) ||
        isReviewShop !== (reviewer === "VENDOR"))) {
      return res.status(403).json({ success: false, message: "Review account unavailable." });
    }

    if (!user && reviewer) {
      const reviewerHash = reviewPassword ? await bcrypt.hash(reviewPassword, 10) : null;
      user = await db.user.create({
        data: {
          name: reviewer === "VENDOR" ? "Google Vendor Reviewer" : "Google Reviewer",
          phone,
          passwordHash: reviewerHash,
          emailVerified: false,
          role: reviewer,
          address: "Test Address, India",
          ...(reviewer === "VENDOR" && reviewShopId ? {
            vendor: {
              create: {
                id: reviewShopId,
                businessName: "OAaGaya Review Shop",
                businessPhone: phone,
              },
            },
          } : {}),
        },
        include,
      });
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid phone number or password.",
      });
    }

    if (!user.passwordHash) {
      return res.status(403).json({
        success: false,
        code: "PASSWORD_SETUP_REQUIRED",
        message: "This account needs a password set before signing in.",
      });
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({
        success: false,
        message: "Invalid phone number or password.",
      });
    }

    setAuthCookie(res, user.id);

    return res.status(200).json({
      message: "Login successful",
      success: true,
      user: toUserPayload(user),
    });
  } catch (error: any) {
    console.error("Login failed:", error?.message);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

export const logoutController = async (req: Request, res: Response) => {
  try {
    clearAuthCookie(res);
    return res.status(200).json({
      message: "User logout successfully!",
      success: true,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message, success: false });
  }
};

export const currentUserController = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(404).json({ message: "Unauthorize", success: false });
    }
    return res.status(200).json({
      message: "User data fetched successfully!",
      success: true,
      user,
    });
  } catch (error: any) {
    return res.status(500).json({ message: "Internal server error", success: false });
  }
};

export const updateProfileController = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized", success: false });
    }

    const parsed = UpdateUserProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
    }

    const { name, address } = parsed.data;
    const data: { name?: string; address?: string } = {};
    if (name !== undefined) data.name = name;
    if (address !== undefined) data.address = address;

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ message: "No fields to update", success: false });
    }

    const updatedUser = await db.user.update({
      where: { id: user.id },
      data,
      select: { id: true, name: true, phone: true, role: true, address: true, email: true, emailVerified: true },
    });

    return res.status(200).json({
      message: "Profile updated successfully!",
      success: true,
      user: updatedUser,
    });
  } catch (error: any) {
    console.error("Error updating user profile:", error?.message);
    return res.status(500).json({ message: "Internal server error", success: false });
  }
};
