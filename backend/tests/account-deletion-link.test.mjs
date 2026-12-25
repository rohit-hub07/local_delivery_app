import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

process.env.DATABASE_URL = "postgresql://localhost:1/unused";
process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "test";
process.env.CLOUDINARY_API_SECRET = "test";
process.env.BREVO_API_KEY = "xkeysib-test-key";
process.env.BREVO_SENDER_EMAIL = "sender@example.com";

const unexpected = () => { throw new Error("Unexpected database call"); };
const db = globalThis.prisma = {
  authToken: { findUnique: unexpected, deleteMany: unexpected },
  pushToken: { deleteMany: unexpected },
  user: { findUnique: unexpected, delete: unexpected, update: unexpected },
  vendorCustomers: { count: unexpected, updateMany: unexpected },
  vendor: { count: unexpected },
  subscriptionHistory: { count: unexpected },
  $transaction: unexpected,
};

const {
  confirmAccountDeletionCancelController,
  confirmAccountDeletionLinkController,
  confirmAccountDeletionSubmitController,
} = await import("../src/controllers/app-link.controller.ts");

const rawToken = "b".repeat(64);

function response() {
  return {
    headers: {},
    cookieCalls: [],
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    cookie(name) { this.cookieCalls.push(name); return this; },
    clearCookie() { this.cookieCalls.push("cleared"); },
    status(n) { this.code = n; return this; },
    type(value) { this.contentType = value; return this; },
    send(body) { this.body = body; return this; },
  };
}

function validRecord(overrides = {}) {
  return {
    id: "token-id",
    userId: "user-id",
    type: "ACCOUNT_DELETION",
    usedAt: null,
    expiresAt: new Date(Date.now() + 60000),
    ...overrides,
  };
}

test("GET deletion link asks for confirmation without deleting anything", async (t) => {
  t.mock.method(db.authToken, "findUnique", async ({ where }) => {
    assert.equal(where.tokenHash, hashToken(rawToken));
    return validRecord();
  });
  t.mock.method(db.user, "findUnique", async () => ({ id: "user-id" }));
  t.mock.method(db.authToken, "deleteMany", async () => { throw new Error("Must not consume token on GET"); });
  t.mock.method(db.$transaction, "apply", async () => { throw new Error("Must not delete on GET"); });

  const res = response();
  await confirmAccountDeletionLinkController({ query: { token: rawToken } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.headers["cache-control"], "no-store, no-cache, must-revalidate, private");
  assert.ok(res.body.includes("Delete your account?"));
  assert.ok(res.body.includes("Yes, delete my account permanently"));
  assert.ok(res.body.includes("No, keep my account"));
  assert.ok(res.body.includes(`name="token" value="${rawToken}"`));
  assert.ok(res.body.includes('src="data:image/png;base64,'));
  assert.ok(!res.body.includes('font-weight:700;">!<'));
});

test("GET deletion link rejects expired, used, and wrong-type tokens", async (t) => {
  const expired = validRecord({ expiresAt: new Date(Date.now() - 1000) });
  const deleteMany = t.mock.method(db.authToken, "deleteMany", async () => ({ count: 1 }));
  t.mock.method(db.authToken, "findUnique", async () => expired);

  const expiredRes = response();
  await confirmAccountDeletionLinkController({ query: { token: rawToken } }, expiredRes);
  assert.equal(expiredRes.code, 410);
  assert.equal(deleteMany.mock.callCount(), 1);

  t.mock.method(db.authToken, "findUnique", async () => validRecord({ usedAt: new Date() }));
  const usedRes = response();
  await confirmAccountDeletionLinkController({ query: { token: rawToken } }, usedRes);
  assert.equal(usedRes.code, 400);
  assert.ok(usedRes.body.includes("Link already used"));

  t.mock.method(db.authToken, "findUnique", async () => validRecord({ type: "EMAIL_VERIFICATION" }));
  const wrongTypeRes = response();
  await confirmAccountDeletionLinkController({ query: { token: rawToken } }, wrongTypeRes);
  assert.equal(wrongTypeRes.code, 400);
  assert.ok(wrongTypeRes.body.includes("Invalid link"));
});

test("GET cancel page keeps the account and does not consume the token", async (t) => {
  t.mock.method(db.authToken, "deleteMany", async () => { throw new Error("Must not consume token"); });
  const res = response();
  confirmAccountDeletionCancelController({}, res);
  assert.equal(res.code, 200);
  assert.ok(res.body.includes("Account kept"));
});

test("POST confirmation deletes the account and shows 'Account deleted permanently'", async (t) => {
  let deletedUserId;
  t.mock.method(db.authToken, "findUnique", async ({ where }) => {
    assert.equal(where.tokenHash, hashToken(rawToken));
    return validRecord();
  });
  t.mock.method(db.authToken, "deleteMany", async () => ({ count: 1 }));
  t.mock.method(db.user, "findUnique", async () => ({ id: "user-id", vendor: { image: null } }));
  t.mock.method(db.pushToken, "deleteMany", async () => ({ count: 1 }));
  t.mock.method(db.vendor, "count", async () => 0);
  t.mock.method(db.vendorCustomers, "count", async () => 0);
  t.mock.method(db.subscriptionHistory, "count", async () => 0);
  t.mock.method(db, "$transaction", async (callback) => {
    await callback({
      authToken: { deleteMany: db.authToken.deleteMany },
      pushToken: { deleteMany: db.pushToken.deleteMany },
      vendor: { count: db.vendor.count },
      vendorCustomers: { count: db.vendorCustomers.count, updateMany: db.vendorCustomers.updateMany },
      subscriptionHistory: { count: db.subscriptionHistory.count },
      user: {
        delete: async ({ where }) => { deletedUserId = where.id; },
        update: db.user.update,
      },
    });
  });

  const res = response();
  await confirmAccountDeletionSubmitController({ body: { token: rawToken } }, res);
  assert.equal(res.code, 200);
  assert.equal(deletedUserId, "user-id");
  assert.equal(res.cookieCalls[0], "cleared");
  assert.ok(res.body.includes("Account deleted permanently"));
});

test("POST confirmation rejects invalid tokens with an HTML error page", async (t) => {
  t.mock.method(db.authToken, "findUnique", async () => null);
  const res = response();
  await confirmAccountDeletionSubmitController({ body: { token: rawToken } }, res);
  assert.equal(res.code, 400);
  assert.ok(res.body.includes("Invalid link"));
});
