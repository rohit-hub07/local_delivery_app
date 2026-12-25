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
process.env.FRONTEND_URL = "oaagya://";
process.env.PUBLIC_API_URL = "https://api.example.com";

const unexpected = () => { throw new Error("Unexpected database call"); };
const db = globalThis.prisma = {
  authToken: { findUnique: unexpected, deleteMany: unexpected, create: unexpected },
  pushToken: { deleteMany: unexpected },
  user: { findUnique: unexpected, delete: unexpected, update: unexpected },
      vendorCustomers: { count: unexpected, updateMany: unexpected },
      vendor: { count: unexpected },
  subscriptionHistory: { count: unexpected },
  $transaction: unexpected,
};
const { default: cloudinary, deleteVendorImage } = await import("../src/libs/cloudinary.ts");
const { confirmAccountDeletionController, requestAccountDeletionController } =
  await import("../src/controllers/auth.controllers.ts");

const url = "https://res.cloudinary.com/test-cloud/image/upload/v123/vendor_profiles/shop.jpg";
const rawToken = "a".repeat(64);

function response() {
  return {
    status(n) { this.code = n; return this; },
    clearCookie() { this.cookieName = "token"; },
    json(body) { this.body = body; },
  };
}

test("reject unexpected Cloudinary accounts and unrelated folders", async () => {
  await assert.rejects(deleteVendorImage(url.replace("test-cloud", "other")), /Unexpected/);
  await assert.rejects(deleteVendorImage(url.replace("vendor_profiles", "other")), /Unexpected/);
});

for (const [scenario, status] of [
  ["customer", 200], ["vendor", 200], ["reviewer", 200],
  ["missing image", 200], ["provider error", 500],
]) {
  test(`confirm deletion: ${scenario}`, async (t) => {
    const hasImage = ["vendor", "missing image", "provider error"].includes(scenario);
    const linked = ["vendor", "reviewer"].includes(scenario);
    const user = { id: "user", vendor: hasImage ? { image: url } : null };
    const calls = [];

    t.mock.method(db.authToken, "findUnique", async ({ where }) => {
      assert.equal(where.tokenHash, hashToken(rawToken));
      return { id: "token", userId: user.id, type: "ACCOUNT_DELETION", usedAt: null, expiresAt: new Date(Date.now() + 60000) };
    });
    t.mock.method(db.authToken, "deleteMany", async ({ where }) => {
      assert.equal(where.tokenHash, hashToken(rawToken));
      assert.equal(where.type, "ACCOUNT_DELETION");
      assert.ok(where.usedAt === null);
      assert.ok(where.expiresAt.gt instanceof Date);
      calls.push("consume");
      return { count: 1 };
    });
    t.mock.method(db.user, "findUnique", async () => user);
    t.mock.method(cloudinary.uploader, "destroy", async (id, options) => {
      assert.equal(id, "vendor_profiles/shop");
      assert.equal(options.invalidate, true);
      calls.push("image");
      if (scenario === "provider error") throw new Error("unavailable");
      return { result: scenario === "missing image" ? "not found" : "ok" };
    });
    t.mock.method(db, "$transaction", async (run) => run({
      vendor: { count: async () => (scenario === "vendor" ? 1 : 0) },
      vendorCustomers: {
        count: async () => (scenario === "reviewer" ? 1 : 0),
        updateMany: ({ where, data }) => {
          assert.equal(where.customerId, user.id);
          assert.equal(data.customerPhone, `deleted-${user.id}`);
          calls.push("anonymize-links");
        },
      },
      subscriptionHistory: { count: async () => 0 },
      authToken: { deleteMany: async () => { calls.push("clear-tokens"); } },
      pushToken: { deleteMany: async () => { calls.push("clear-push"); } },
      user: {
        delete: ({ where }) => {
          assert.equal(where.id, user.id);
          calls.push("hard-delete");
        },
        update: ({ where, data }) => {
          assert.equal(where.id, user.id);
          assert.equal(data.name, "Deleted User");
          assert.equal(data.phone, `deleted-${user.id}`);
          assert.equal(data.email, null);
          assert.equal(data.passwordHash, null);
          assert.equal(data.emailVerified, false);
          calls.push("anonymize");
        },
      },
    }));

    const res = response();
    await confirmAccountDeletionController({ body: { token: rawToken } }, res);
    assert.equal(res.code, status);
    assert.equal(res.body.success, status === 200);
    if (status === 200) assert.equal(res.cookieName, "token");
    assert.deepEqual(calls, [
      "consume",
      ...(hasImage ? ["image"] : []),
      ...(status === 200 ? ["clear-tokens", "clear-push", ...(linked ? ["anonymize-links", "anonymize"] : ["hard-delete"])] : []),
    ]);
  });
}

test("expired deletion token returns 410 without deleting anything", async (t) => {
  t.mock.method(db.authToken, "findUnique", async () => ({
    id: "token", userId: "user", type: "ACCOUNT_DELETION", usedAt: null, expiresAt: new Date(Date.now() - 1000),
  }));
  t.mock.method(db.authToken, "deleteMany", async () => ({ count: 1 }));
  const res = response();
  await confirmAccountDeletionController({ body: { token: rawToken } }, res);
  assert.equal(res.code, 410);
  assert.equal(res.body.code, "EXPIRED_TOKEN");
  assert.equal(res.cookieName, undefined);
});

test("request deletion requires a verified email and sends a single-use Brevo link", async (t) => {
  t.mock.method(db.user, "findUnique", async () => ({
    id: "user", name: "Test User", email: "user@example.com", emailVerified: false,
  }));
  const unverified = response();
  await requestAccountDeletionController({ user: { id: "user" } }, unverified);
  assert.equal(unverified.code, 400);

  t.mock.method(db.user, "findUnique", async () => ({
    id: "user", name: "Test User", email: "user@example.com", emailVerified: true,
  }));
  t.mock.method(db.authToken, "deleteMany", async () => ({ count: 0 }));
  t.mock.method(db.authToken, "create", async ({ data }) => {
    assert.equal(data.userId, "user");
    assert.equal(data.type, "ACCOUNT_DELETION");
    assert.equal(data.tokenHash.length, 64);
  });
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    sent.push(JSON.parse(options.body));
    return { ok: true };
  });

  const res = response();
  await requestAccountDeletionController({ user: { id: "user" } }, res);
  assert.equal(res.code, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].subject, "Confirm deletion of your OAaGaya account");
  assert.ok(sent[0].htmlContent.includes("https://api.example.com/auth/app-link/confirm-account-deletion?token="));
  assert.equal(sent[0].sender.email, "sender@example.com");
});
