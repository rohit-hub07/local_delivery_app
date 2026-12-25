import "dotenv/config";
import { normalizePhone } from "../utils/phone.js";

export const customerReviewPhone =
  normalizePhone(process.env.PLAY_CUSTOMER_REVIEW_PHONE?.trim() || "") || null;
const customerReviewPassword = process.env.PLAY_CUSTOMER_REVIEW_OTP?.trim() || null;
if ((customerReviewPhone || customerReviewPassword) &&
    (!customerReviewPhone || !customerReviewPassword)) {
  throw new Error("Invalid Play customer reviewer configuration");
}

// The shop identity stays reserved. A new user ID is issued after deletion,
// so an old session can never sign in as a recreated reviewer.
export const reviewShopId = process.env.PLAY_VENDOR_REVIEW_SHOP_ID?.trim() || null;
if (reviewShopId && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(reviewShopId)) {
  throw new Error("Invalid PLAY_VENDOR_REVIEW_SHOP_ID");
}

export function vendorReviewPhone(): string | undefined {
  const phone = normalizePhone(process.env.PLAY_VENDOR_REVIEW_PHONE?.trim() || "");
  if (!phone) return undefined;
  if (!reviewShopId || phone === customerReviewPhone) {
    throw new Error("Invalid Play vendor reviewer configuration");
  }
  return phone;
}

export function reviewRole(phone: string) {
  if (phone === vendorReviewPhone()) return "VENDOR";
  if (phone === customerReviewPhone) return "CUSTOMER";
  return null;
}

export function reviewerPassword(phone: string): string | null {
  const role = reviewRole(phone);
  if (!role) return null;
  if (role === "CUSTOMER") return customerReviewPassword;
  const password = process.env.PLAY_VENDOR_REVIEW_OTP?.trim();
  if (!password || password === customerReviewPassword) {
    throw new Error("Invalid Play vendor reviewer configuration");
  }
  return password;
}

export function canLinkCustomer(vendorId: string, customerPhone: string) {
  return (vendorId === reviewShopId) === (normalizePhone(customerPhone) === customerReviewPhone);
}
