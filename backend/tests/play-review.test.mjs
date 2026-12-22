import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const customerPhone = "7000000002";
const customerCode = "074826";
process.env.PLAY_CUSTOMER_REVIEW_PHONE = customerPhone;
process.env.PLAY_CUSTOMER_REVIEW_OTP = customerCode;
process.env.DATABASE_URL = "postgresql://localhost:1/unused";
process.env.JWT_SECRET = randomUUID();
process.env.PLAY_VENDOR_REVIEW_SHOP_ID = randomUUID();
process.env.NODE_ENV = "development";
process.env.ALLOW_DEMO_OTP = "true";
process.env.FAST2SMS_API_KEY = "";
const db = globalThis.prisma = { user: {}, otpVerification: {} };
const { loginController } = await import("../src/controllers/user.controllers.ts");
const { sendOtp, verifyOtp } = await import("../src/services/fast2sms.service.ts");
const { reviewShopId, canLinkCustomer, reviewRole, reviewerCode } =
  await import("../src/services/play-review.service.ts");
const { hashOtpSession } = await import("../src/libs/otp-session.ts");

const phone = "9999999998";
const code = "205173";
process.env.PLAY_VENDOR_REVIEW_PHONE = phone;
process.env.PLAY_VENDOR_REVIEW_OTP = code;

function response() {
  return {
    cookie(name) { this.cookieName = name; },
    clearCookie() {},
    status(n) { this.code = n; return this; },
    json(body) { this.body = body; },
  };
}

const sessionCookie = "test-otp-session";
const otpSession = { cookies: { otp_session: sessionCookie } };
const sessionId = hashOtpSession(sessionCookie);

function mockOtpStore() {
  const rows = new Map();
  const key = ({ phone, purpose, sessionId }) => `${phone}:${purpose}:${sessionId}`;
  db.otpVerification.deleteMany = async ({ where }) => {
    rows.delete(key(where));
  };
  db.otpVerification.create = async ({ data }) => {
    const row = {
      ...data,
      id: randomUUID(),
      isVerified: false,
      failedAttempts: 0,
      lockedUntil: null,
      createdAt: new Date(),
    };
    rows.set(key(data), row);
    return row;
  };
  db.otpVerification.findFirst = async ({ where }) => rows.get(key(where)) ?? null;
  db.otpVerification.update = async ({ where, data }) => {
    const row = [...rows.values()].find((item) => item.id === where.id);
    if (!row) throw new Error("OTP row not found");
    Object.assign(row, data);
    return row;
  };
  db.otpVerification.delete = async ({ where }) => {
    for (const [rowKey, row] of rows) {
      if (row.id === where.id) rows.delete(rowKey);
    }
  };
  return rows;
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
  db.otpVerification.create = async ({data}) => { otp = {...data, id: "test", isVerified: false, createdAt: new Date()}; };
  db.otpVerification.findFirst = async ({where}) =>
    otp && where.phone === otp.phone && where.purpose === otp.purpose &&
    (!where.code || where.code === otp.code) &&
    (!where.sessionId || where.sessionId === otp.sessionId) &&
    where.isVerified === otp.isVerified ? otp : null;
  db.otpVerification.update = async ({data}) => { Object.assign(otp, data); };
  db.otpVerification.delete = async () => { otp = null; };
  for (let i = 0; i < 2; i++) {
    await sendOtp(phone, "LOGIN", sessionId);
    await assert.rejects(verifyOtp(phone, customerCode, "LOGIN", sessionId), /Invalid OTP/);
    const before = response();
    await loginController({body:{phone}, ...otpSession}, before);
    assert.equal(before.code, 403);
    await verifyOtp(phone, code, "LOGIN", sessionId);
    const res = response();
    await loginController({body:{phone}, ...otpSession}, res);
    assert.equal(res.code, 200);
    assert.equal(res.cookieName, "token");
    assert.equal(res.body.user.role, "VENDOR");
    assert.equal(user.vendor.id, process.env.PLAY_VENDOR_REVIEW_SHOP_ID);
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
  assert.equal(canLinkCustomer(reviewShopId, customerPhone), true);
  assert.equal(canLinkCustomer(reviewShopId, "7000000001"), false);
  assert.equal(canLinkCustomer("ordinary-shop", customerPhone), false);
  assert.equal(canLinkCustomer("ordinary-shop", "7000000001"), true);
  assert.equal(reviewRole(customerPhone), "CUSTOMER");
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

test("OTP verification is bound to the session that requested it", async () => {
  const rows = mockOtpStore();
  const otpPhone = "7000000003";
  await sendOtp(otpPhone, "LOGIN", sessionId);
  const row = rows.get(`${otpPhone}:LOGIN:${sessionId}`);

  await assert.rejects(
    verifyOtp(otpPhone, row.code, "LOGIN", hashOtpSession("different-session")),
    /Invalid OTP/
  );
  assert.equal(row.isVerified, false);

  await verifyOtp(otpPhone, row.code, "LOGIN", sessionId);
  assert.equal(row.isVerified, true);
});

test("OTP verification attempts are limited and lock the OTP", async () => {
  process.env.OTP_MAX_ATTEMPTS = "2";
  process.env.OTP_LOCK_MINUTES = "1";
  const rows = mockOtpStore();
  const otpPhone = "7000000004";
  await sendOtp(otpPhone, "LOGIN", sessionId);
  const row = rows.get(`${otpPhone}:LOGIN:${sessionId}`);

  await assert.rejects(
    verifyOtp(otpPhone, "111111", "LOGIN", sessionId),
    /Invalid OTP\. 1 attempt\(s\) remaining/
  );
  await assert.rejects(
    verifyOtp(otpPhone, "111111", "LOGIN", sessionId),
    /Too many incorrect OTP attempts/
  );
  assert.equal(row.failedAttempts, 2);
  assert.ok(row.lockedUntil > new Date());
  await assert.rejects(
    verifyOtp(otpPhone, row.code, "LOGIN", sessionId),
    /Too many incorrect OTP attempts/
  );
  assert.equal(row.isVerified, false);

  delete process.env.OTP_MAX_ATTEMPTS;
  delete process.env.OTP_LOCK_MINUTES;
});
