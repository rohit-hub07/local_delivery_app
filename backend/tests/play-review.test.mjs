import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

process.env.DATABASE_URL = "postgresql://localhost:1/unused";
process.env.JWT_SECRET = randomUUID();
const db = globalThis.prisma = { user: {}, otpVerification: {} };
const { loginController } = await import("../src/controllers/user.controllers.ts");
const { sendOtp, verifyOtp } = await import("../src/services/fast2sms.service.ts");
const { reviewShopId, canLinkCustomer, reviewRole, reviewerCode } =
  await import("../src/services/play-review.service.ts");

const phone = "9999999998";
const code = "205173";
process.env.PLAY_VENDOR_REVIEW_PHONE = phone;
process.env.PLAY_VENDOR_REVIEW_OTP = code;

function response() {
  return {
    cookie(name) { this.cookieName = name; },
    status(n) { this.code = n; return this; },
    json(body) { this.body = body; },
  };
}

test("first verified login creates a dedicated vendor and repeat login reuses it", async () => {
  let user, otp, created = 0;
  db.user.findUnique = async () => user;
  db.user.create = async ({data}) => {
    created++;
    user = { ...data, id: randomUUID(), vendor: data.vendor.create };
    return user;
  };
  db.otpVerification.deleteMany = async () => { otp = null; };
  db.otpVerification.create = async ({data}) => { otp = {...data, id: "test", isVerified: false}; };
  db.otpVerification.findFirst = async ({where}) =>
    otp && where.phone === otp.phone && where.purpose === otp.purpose &&
    where.code === otp.code && where.isVerified === otp.isVerified ? otp : null;
  db.otpVerification.update = async () => { otp.isVerified = true; };
  db.otpVerification.delete = async () => { otp = null; };
  for (let i = 0; i < 2; i++) {
    await sendOtp(phone, "LOGIN");
    await assert.rejects(verifyOtp(phone, "123456", "LOGIN"), /Invalid OTP/);
    const before = response();
    await loginController({body:{phone}}, before);
    assert.equal(before.code, 403);
    await verifyOtp(phone, code, "LOGIN");
    const res = response();
    await loginController({body:{phone}}, res);
    assert.equal(res.code, 200);
    assert.equal(res.cookieName, "token");
    assert.equal(res.body.user.role, "VENDOR");
    assert.equal(user.vendor.id, reviewShopId);
    assert.equal(user.vendor.businessPhone, phone);
    assert.equal(otp, null);
  }
  assert.equal(created, 1);
});

test("existing ordinary accounts cannot receive reviewer codes or sessions", async () => {
  for (const role of ["VENDOR", "CUSTOMER"]) {
    db.user.findUnique = async () => ({role, vendor: {id: randomUUID()}});
    await assert.rejects(sendOtp(phone, "LOGIN"), /already in use/);
    db.otpVerification.findFirst = async () => ({id: "test"});
    const res = response();
    await loginController({body:{phone}}, res);
    assert.equal(res.code, 403);
    assert.equal(res.cookieName, undefined);
  }
});

test("customer/vendor review links stay separate from real customer links", () => {
  assert.equal(canLinkCustomer(reviewShopId, "9999999999"), true);
  assert.equal(canLinkCustomer(reviewShopId, "7000000001"), false);
  assert.equal(canLinkCustomer("ordinary-shop", "9999999999"), false);
  assert.equal(canLinkCustomer("ordinary-shop", "7000000001"), true);
  assert.equal(reviewRole("9999999999"), "CUSTOMER");
  assert.equal(reviewRole("7000000001"), null);
  assert.throws(() => reviewerCode(phone, "SIGNUP"), /Reserved/);
  assert.equal(reviewerCode(phone, "DELETE_ACCOUNT"), code);
});

test("disabled review shop cannot be entered through normal SMS login", async () => {
  delete process.env.PLAY_VENDOR_REVIEW_PHONE;
  db.user.findUnique = async () => ({role:"VENDOR", vendor:{id:reviewShopId}});
  db.otpVerification.findFirst = async () => ({id: "test"});
  const res = response();
  await loginController({body:{phone}}, res);
  assert.equal(res.code, 403);
  assert.equal(res.cookieName, undefined);
});
