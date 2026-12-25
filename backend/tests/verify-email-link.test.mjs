import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

process.env.DATABASE_URL = "postgresql://localhost:1/unused";
const db = globalThis.prisma = {
  authToken: { findUnique: async () => null, updateMany: async () => ({ count: 0 }), deleteMany: async () => ({ count: 0 }) },
  user: { findUnique: async () => null, update: async () => ({}) },
};

const { verifyEmailLinkController } = await import("../src/controllers/app-link.controller.ts");

const token = "b".repeat(64);

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    status(n) { this.code = n; return this; },
    type(value) { this.contentType = value; return this; },
    send(body) { this.body = body; return this; },
  };
}

test("GET verify-email marks the user verified and shows a confirmation page without redirecting", async (t) => {
  const calls = [];
  const record = {
    id: "token-id",
    userId: "user-id",
    type: "EMAIL_VERIFICATION",
    usedAt: null,
    expiresAt: new Date(Date.now() + 60000),
  };

  t.mock.method(db.authToken, "findUnique", async ({ where }) => {
    assert.equal(where.tokenHash, hashToken(token));
    return record;
  });
  t.mock.method(db.user, "findUnique", async () => ({ id: "user-id", emailVerified: false }));
  t.mock.method(db.authToken, "updateMany", async ({ where, data }) => {
    assert.equal(where.id, "token-id");
    assert.equal(where.usedAt, null);
    assert.ok(where.expiresAt.gt instanceof Date);
    assert.ok(data.usedAt instanceof Date);
    calls.push("mark-used");
    return { count: 1 };
  });
  t.mock.method(db.user, "update", async ({ where, data }) => {
    assert.equal(where.id, "user-id");
    assert.equal(data.emailVerified, true);
    calls.push("verify-user");
    return { id: "user-id", emailVerified: true };
  });

  const res = response();
  await verifyEmailLinkController({ query: { token } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.contentType, "html");
  assert.equal(res.headers["cache-control"], "no-store, no-cache, must-revalidate, private");
  assert.deepEqual(calls, ["mark-used", "verify-user"]);
  assert.ok(res.body.includes("Email verified"));
  assert.ok(res.body.includes('src="data:image/png;base64,'));
  assert.ok(!res.body.includes('font-weight:700;">OK<'));
  assert.ok(res.body.includes("go back to the app"));
  assert.ok(!res.body.includes("oaagya://"));
  assert.ok(!res.body.includes("http-equiv=\"refresh\""));
});

test("repeated GET with an already-used token shows success when the user is verified", async (t) => {
  t.mock.method(db.authToken, "findUnique", async () => ({
    id: "token-id",
    userId: "user-id",
    type: "EMAIL_VERIFICATION",
    usedAt: new Date(),
    expiresAt: new Date(Date.now() + 60000),
  }));
  t.mock.method(db.user, "findUnique", async () => ({ id: "user-id", emailVerified: true }));
  t.mock.method(db.user, "update", async () => { throw new Error("Unexpected user update"); });

  const res = response();
  await verifyEmailLinkController({ query: { token } }, res);
  assert.equal(res.code, 200);
  assert.ok(res.body.includes("already verified"));
});

test("expired token returns 410 and does not verify the user", async (t) => {
  t.mock.method(db.authToken, "findUnique", async () => ({
    id: "token-id",
    userId: "user-id",
    type: "EMAIL_VERIFICATION",
    usedAt: null,
    expiresAt: new Date(Date.now() - 1000),
  }));
  t.mock.method(db.authToken, "deleteMany", async () => ({ count: 1 }));
  t.mock.method(db.user, "update", async () => { throw new Error("Unexpected user update"); });

  const res = response();
  await verifyEmailLinkController({ query: { token } }, res);
  assert.equal(res.code, 410);
  assert.ok(res.body.includes("Link expired"));
});

for (const badToken of ["", undefined, "x".repeat(257)]) {
  test(`invalid token ${JSON.stringify(badToken)} shows an error page`, async (t) => {
    t.mock.method(db.authToken, "findUnique", async () => { throw new Error("Unexpected lookup"); });
    const res = response();
    await verifyEmailLinkController({ query: { token: badToken } }, res);
    assert.equal(res.code, 400);
    assert.ok(res.body.includes("Invalid link"));
  });
}

test("wrong token type is rejected without verifying the user", async (t) => {
  t.mock.method(db.authToken, "findUnique", async () => ({
    id: "token-id",
    userId: "user-id",
    type: "PASSWORD_RESET",
    usedAt: null,
    expiresAt: new Date(Date.now() + 60000),
  }));
  t.mock.method(db.user, "update", async () => { throw new Error("Unexpected user update"); });

  const res = response();
  await verifyEmailLinkController({ query: { token } }, res);
  assert.equal(res.code, 400);
  assert.ok(res.body.includes("Invalid link"));
});
