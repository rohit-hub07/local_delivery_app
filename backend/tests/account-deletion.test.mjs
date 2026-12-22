import test from "node:test";
import assert from "node:assert/strict";

const customerPhone = "7000000002";
const customerCode = "074826";
process.env.PLAY_CUSTOMER_REVIEW_PHONE = customerPhone;
process.env.PLAY_CUSTOMER_REVIEW_OTP = customerCode;
process.env.PLAY_VENDOR_REVIEW_PHONE = "";
process.env.DATABASE_URL = "postgresql://localhost:1/unused";
process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "test";
process.env.CLOUDINARY_API_SECRET = "test";

// Use the database module's shared client hook instead of a live database.
const unexpected = () => { throw new Error("Unexpected database call"); };
const db = globalThis.prisma = {
  user: { findUnique: unexpected },
  otpVerification: {
    findFirst: unexpected, deleteMany: unexpected, create: unexpected, update: unexpected,
  },
  $transaction: unexpected,
};
const { default: cloudinary, deleteVendorImage } = await import("../src/libs/cloudinary.ts");
const { deleteAccount } = await import("../src/controllers/user.controllers.ts");
const { sendOtp, verifyOtp } = await import("../src/services/fast2sms.service.ts");
const { hashOtpSession } = await import("../src/libs/otp-session.ts");
const url = "https://res.cloudinary.com/test-cloud/image/upload/v123/vendor_profiles/shop.jpg";

test("reject unexpected Cloudinary accounts and unrelated folders", async () => {
  await assert.rejects(deleteVendorImage(url.replace("test-cloud", "other")), /Unexpected/);
  await assert.rejects(deleteVendorImage(url.replace("vendor_profiles", "other")), /Unexpected/);
});

for (const [scenario, status] of [
  ["expired", 403], ["customer", 200], ["reviewer", 200],
  ["vendor", 200], ["missing image", 200], ["provider error", 500]
]) {
  test(scenario, async (t) => {
    const hasImage = ["vendor", "missing image", "provider error"].includes(scenario);
    const phone = scenario === "reviewer" ? customerPhone : "7000000001";
    const user = { id: "user", phone, vendor: hasImage ? { image: url } : null };
    const calls = [];
    t.mock.method(db.user, "findUnique", async () => user);
    t.mock.method(db.otpVerification, "findFirst", async ({ where }) => {
      assert.equal(where.phone, phone);
      assert.equal(where.purpose, "DELETE_ACCOUNT");
      assert.equal(where.isVerified, true);
      assert.equal(where.sessionId, hashOtpSession("test-otp-session"));
      assert.ok(where.expiresAt.gt instanceof Date);
      return scenario === "expired" ? null : { id: "otp" };
    });
    t.mock.method(cloudinary.uploader, "destroy", async (id, options) => {
      assert.equal(id, "vendor_profiles/shop");
      assert.equal(options.invalidate, true);
      calls.push("image");
      if (scenario === "provider error") throw new Error("unavailable");
      return { result: scenario === "missing image" ? "not found" : "ok" };
    });
    t.mock.method(db, "$transaction", async (run) => run({
      otpVerification: {
        delete: ({where}) => { assert.equal(where.id, "otp"); calls.push("consume"); },
        deleteMany: () => calls.push("clear"),
      },
      user: { delete: ({where}) => { assert.equal(where.id, user.id); calls.push("user"); } },
    }));
    const response = {
      status(n) { this.code = n; return this; },
      clearCookie(name) { if (name === "token") calls.push("cookie"); },
      json(body) { this.body = body; },
    };
    await deleteAccount({user, cookies: { otp_session: "test-otp-session" }}, response);
    assert.equal(response.code, status);
    assert.equal(response.body.success, status === 200);
    assert.deepEqual(calls, [
      ...(hasImage ? ["image"] : []),
      ...(status === 200 ? ["consume", "clear", "user", "cookie"] : []),
    ]);
  });
}

test("reviewer verification requires an issued, unexpired OTP", async (t) => {
  let row;
  t.mock.method(db.otpVerification, "deleteMany", async () => { row = null; });
  t.mock.method(db.otpVerification, "create", async ({data}) => { row = {...data, createdAt: new Date()}; });
  t.mock.method(db.otpVerification, "findFirst", async () => row);
  t.mock.method(db.otpVerification, "update", async () => { row.isVerified = true; });
  const sessionId = hashOtpSession("test-otp-session");
  await assert.rejects(verifyOtp(customerPhone, customerCode, "LOGIN", sessionId), /Invalid OTP/);
  await sendOtp(customerPhone, "LOGIN", sessionId);
  assert.equal(row.code, customerCode);
  assert.ok(row.expiresAt > new Date());
  await verifyOtp(customerPhone, row.code, "LOGIN", sessionId);
  assert.equal(row.isVerified, true);
});
