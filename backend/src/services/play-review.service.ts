import "dotenv/config";
import type { OtpPurpose } from "@prisma/client";

export const customerReviewPhone = process.env.PLAY_CUSTOMER_REVIEW_PHONE?.trim() || null;
const customerReviewOtp = process.env.PLAY_CUSTOMER_REVIEW_OTP?.trim() || null;
if ((customerReviewPhone || customerReviewOtp) &&
    (!customerReviewPhone || !/^[6-9]\d{9}$/.test(customerReviewPhone) ||
     !customerReviewOtp || !/^\d{6}$/.test(customerReviewOtp))) {
  throw new Error("Invalid Play customer reviewer configuration");
}

// The shop identity stays reserved. A new user ID is issued after deletion,
// so an old session can never sign in as a recreated reviewer.
export const reviewShopId = process.env.PLAY_VENDOR_REVIEW_SHOP_ID?.trim() || null;
if (reviewShopId && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(reviewShopId)) {
  throw new Error("Invalid PLAY_VENDOR_REVIEW_SHOP_ID");
}

export function vendorReviewPhone(): string | undefined {
  const phone = process.env.PLAY_VENDOR_REVIEW_PHONE?.trim();
  if (!phone) return undefined;
  if (!reviewShopId || !/^[6-9]\d{9}$/.test(phone) || phone === customerReviewPhone) {
    throw new Error("Invalid Play vendor reviewer configuration");
  }
  return phone;
}

export function reviewRole(phone: string) {
  if (phone === vendorReviewPhone()) return "VENDOR";
  if (phone === customerReviewPhone) return "CUSTOMER";
  return null;
}

export function reviewerCode(phone: string, purpose: OtpPurpose) {
  const role = reviewRole(phone);
  if (!role) return null;
  if (purpose !== "LOGIN" && purpose !== "DELETE_ACCOUNT") {
    throw new Error("Reserved reviewer account");
  }
  if (role === "CUSTOMER") return customerReviewOtp;
  const code = process.env.PLAY_VENDOR_REVIEW_OTP?.trim();
  if (!code || !/^\d{6}$/.test(code) || code === customerReviewOtp) {
    throw new Error("Invalid Play vendor reviewer configuration");
  }
  return code;
}

export function canLinkCustomer(vendorId: string, customerPhone: string) {
  return (vendorId === reviewShopId) === (customerPhone === customerReviewPhone);
}
