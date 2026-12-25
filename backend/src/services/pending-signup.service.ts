import { z } from "zod";
import { db } from "../libs/db.js";
import { AuthTokenError } from "./auth-token.service.js";

export const PendingSignupPayloadSchema = z.object({
  name: z.string().trim().min(2),
  phone: z.string().min(1),
  email: z.string().email(),
  address: z.string().trim().min(2),
  role: z.enum(["CUSTOMER", "VENDOR"]),
  passwordHash: z.string().min(1),
});

export type PendingSignupPayload = z.infer<typeof PendingSignupPayloadSchema>;

export class PendingSignupConflictError extends Error {
  constructor() {
    super("Phone number or email address is already registered.");
    this.name = "PendingSignupConflictError";
  }
}

export async function createUserFromPendingSignup(payload: unknown) {
  const parsed = PendingSignupPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AuthTokenError("INVALID_TOKEN", "Invalid or already used link.");
  }

  const { name, phone, email, address, role, passwordHash } = parsed.data;
  const [existingPhone, existingEmail] = await Promise.all([
    db.user.findUnique({ where: { phone }, select: { id: true } }),
    db.user.findUnique({ where: { email }, select: { id: true } }),
  ]);
  if (existingPhone || existingEmail) {
    throw new PendingSignupConflictError();
  }

  try {
    return await db.user.create({
      data: { name, phone, email, address, role, passwordHash, emailVerified: true },
    });
  } catch (error: any) {
    if (error?.code === "P2002") {
      throw new PendingSignupConflictError();
    }
    throw error;
  }
}
