import "dotenv/config";
import type { OtpPurpose } from "@prisma/client";

export const customerReviewPhone = "9999999999";
// The shop identity stays reserved. A new user ID is issued after deletion,
// so an old session can never sign in as a recreated reviewer.
export const reviewShopId = "419603eb-cc8c-4711-bdd6-e417de68b06a";

export function vendorReviewPhone(): string | undefined {
  const phone = process.env.PLAY_VENDOR_REVIEW_PHONE?.trim();
  if (!phone) return undefined;
  if (!/^[6-9]\d{9}$/.test(phone) || phone === customerReviewPhone) {
    throw new Error("Invalid Play vendor reviewer configuration");
  }
  return phone;
}

export function reviewRole(phone: string) {
  if (phone === customerReviewPhone) return "CUSTOMER";
  if (phone === vendorReviewPhone()) return "VENDOR";
  return null;
}

export function reviewerCode(phone: string, purpose: OtpPurpose) {
  const role = reviewRole(phone);
  if (!role) return null;
  if (purpose !== "LOGIN" && purpose !== "DELETE_ACCOUNT") {
    throw new Error("Reserved reviewer account");
  }
  if (role === "CUSTOMER") return "123456";
  const code = process.env.PLAY_VENDOR_REVIEW_OTP?.trim();
  if (!code || !/^\d{6}$/.test(code) || code === "123456") {
    throw new Error("Invalid Play vendor reviewer configuration");
  }
  return code;
}

export function canLinkCustomer(vendorId: string, customerPhone: string) {
  return (vendorId === reviewShopId) === (customerPhone === customerReviewPhone);
}
