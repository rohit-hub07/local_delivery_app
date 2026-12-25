import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

const customerPhone = "7000000002";
const phone = "9999999998";
const customerPassword = "customer-review-pass";
const vendorPassword = "vendor-review-pass";
process.env.PLAY_CUSTOMER_REVIEW_PHONE = customerPhone;
process.env.PLAY_CUSTOMER_REVIEW_OTP = customerPassword;
process.env.PLAY_VENDOR_REVIEW_PHONE = phone;
process.env.PLAY_VENDOR_REVIEW_OTP = vendorPassword;
process.env.DATABASE_URL = "postgresql://localhost:1/unused";
process.env.JWT_SECRET = randomUUID();
process.env.PLAY_VENDOR_REVIEW_SHOP_ID = randomUUID();
const db = globalThis.prisma = { user: {} };
const { loginController } = await import("../src/controllers/user.controllers.ts");
const { reviewShopId, canLinkCustomer, reviewRole, reviewerPassword, customerReviewPhone, vendorReviewPhone } =
  await import("../src/services/play-review.service.ts");

function response() {
  return {
    cookie(name) { this.cookieName = name; },
    status(n) { this.code = n; return this; },
    json(body) { this.body = body; },
  };
}

test("first verified login creates a dedicated vendor and repeat login reuses it", async () => {
  let user, created = 0;
  db.user.findUnique = async () => user;
  db.user.create = async ({data}) => {
    created++;
    user = { ...data, id: randomUUID(), vendor: data.vendor?.create ?? null };
    return user;
  };
  for (let i = 0; i < 2; i++) {
    const bad = response();
    await loginController({body:{phone, password: customerPassword}}, bad);
    assert.equal(bad.code, 401);
    const res = response();
    await loginController({body:{phone, password: vendorPassword}}, res);
    assert.equal(res.code, 200);
    assert.equal(res.cookieName, "token");
    assert.equal(res.body.user.role, "VENDOR");
    assert.equal(user.vendor.id, process.env.PLAY_VENDOR_REVIEW_SHOP_ID);
    assert.equal(user.vendor.businessPhone, "+919999999998");
  }
  assert.equal(created, 1);
  assert.equal(await bcrypt.compare(vendorPassword, user.passwordHash), true);
});

test("legacy accounts without a password must complete account setup", async () => {
  db.user.findUnique = async () => ({ id: "legacy", role: "CUSTOMER", passwordHash: null });
  const res = response();
  await loginController({body:{phone: "+917000000001", password: "anything"}}, res);
  assert.equal(res.code, 403);
  assert.equal(res.body.code, "PASSWORD_SETUP_REQUIRED");
  assert.equal(res.cookieName, undefined);
});

test("existing ordinary accounts cannot receive reviewer sessions", async () => {
  for (const role of ["VENDOR", "CUSTOMER"]) {
    db.user.findUnique = async () => ({ id: "ordinary", role, passwordHash: "hash", vendor: { id: randomUUID() } });
    const res = response();
    await loginController({body:{phone, password: vendorPassword}}, res);
    assert.equal(res.code, 403);
    assert.equal(res.cookieName, undefined);
  }
});

test("customer/vendor review links stay separate from real customer links", () => {
  assert.equal(canLinkCustomer(reviewShopId, customerPhone), true);
  assert.equal(canLinkCustomer(reviewShopId, "7000000001"), false);
  assert.equal(canLinkCustomer("ordinary-shop", customerPhone), false);
  assert.equal(canLinkCustomer("ordinary-shop", "7000000001"), true);
  assert.equal(reviewRole("+917000000002"), "CUSTOMER");
  assert.equal(reviewRole("+919999999998"), "VENDOR");
  assert.equal(reviewRole("+917000000001"), null);
  assert.equal(customerReviewPhone, "+917000000002");
  assert.equal(vendorReviewPhone(), "+919999999998");
  assert.equal(reviewerPassword("+917000000002"), customerPassword);
  assert.equal(reviewerPassword("+919999999998"), vendorPassword);
  assert.equal(reviewerPassword("+917000000001"), null);
});
