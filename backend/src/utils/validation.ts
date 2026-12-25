import { z } from "zod";
import { normalizeEmail, normalizePhone } from "./phone.js";

export const PhoneSchema = z
  .string()
  .trim()
  .refine((value) => normalizePhone(value) !== null, {
    message: "Enter a valid phone number (10-digit Indian number or E.164 format).",
  });

export const EmailSchema = z
  .string()
  .trim()
  .transform(normalizeEmail)
  .pipe(z.email({ message: "Enter a valid email address." }))
  .refine((value) => value.length <= 254, {
    message: "Email address is too long.",
  });

export const PasswordSchema = z
  .string()
  .min(8, { message: "Password must be at least 8 characters long." })
  .max(72, { message: "Password must be at most 72 characters long." });

export const PasswordConfirmationSchema = z
  .object({
    password: PasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const TokenSchema = z.string().trim().min(1, { message: "Token is required." });
