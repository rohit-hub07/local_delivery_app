import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

process.env.DATABASE_URL = "postgresql://localhost:1/unused";
process.env.JWT_SECRET = "test-jwt-secret";
process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "test";
process.env.CLOUDINARY_API_SECRET = "test";
process.env.BREVO_API_KEY = "xkeysib-test-key";
process.env.BREVO_SENDER_EMAIL = "sender@example.com";
process.env.FRONTEND_URL = "oaagya://";
process.env.PUBLIC_API_URL = "https://api.example.com";

const unexpected = () => { throw new Error("Unexpected database call"); };
const db = globalThis.prisma = {
  authToken: { findUnique: unexpected, deleteMany: unexpected, create: unexpected, updateMany: unexpected },
  user: { findUnique: unexpected, findFirst: unexpected, create: unexpected, update: unexpected },
};

const { signupController } = await import("../src/controllers/user.controllers.ts");
const { verifyEmailController } = await import("../src/controllers/auth.controllers.ts");
const { verifyEmailLinkController } = await import("../src/controllers/app-link.controller.ts");

function response() {
  return {
    headers: {},
    cookieCalls: [],
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    cookie(name) { this.cookieCalls.push(name); return this; },
    clearCookie() { this.cookieCalls.push("cleared"); },
    status(n) { this.code = n; return this; },
    type(value) { this.contentType = value; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}

const signupBody = {
  name: "Test User",
  phone: "9876543210",
  email: "new@example.com",
  role: "CUSTOMER",
  address: "123 Main St",
  password: "Password123!",
  confirmPassword: "Password123!",
};

const pendingPayload = {
  name: "Test User",
  phone: "+919876543210",
  email: "new@example.com",
  address: "123 Main St",
  role: "CUSTOMER",
  passwordHash: "hashed-password",
};

test("signup creates only a pending token and sends a verification email without creating a User or cookie", async (t) => {
  let createdToken;
  t.mock.method(db.user, "findUnique", async () => null);
  t.mock.method(db.user, "create", async () => { throw new Error("User must not be created before verification"); });
  t.mock.method(db.authToken, "deleteMany", async () => ({ count: 0 }));
  t.mock.method(db.authToken, "create", async ({ data }) => {
    createdToken = data;
    return { id: "token-id" };
  });
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    sent.push(JSON.parse(options.body));
    return { ok: true };
  });

  const res = response();
  await signupController({ body: signupBody }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.user, undefined);
  assert.equal(res.cookieCalls.length, 0);
  assert.equal(createdToken.userId, null);
  assert.equal(createdToken.type, "EMAIL_VERIFICATION");
  assert.equal(createdToken.pendingEmail, "new@example.com");
  assert.equal(createdToken.pendingPhone, "+919876543210");
  assert.equal(createdToken.payload.name, "Test User");
  assert.notEqual(createdToken.payload.passwordHash, signupBody.password);
  assert.equal(createdToken.tokenHash.length, 64);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].htmlContent.includes("https://api.example.com/auth/app-link/verify-email?token="));
});

test("GET verify-email creates the verified User from a pending token and shows a confirmation page", async (t) => {
  const rawToken = "c".repeat(64);
  let createdUser;
  t.mock.method(db.authToken, "findUnique", async ({ where }) => {
    assert.equal(where.tokenHash, hashToken(rawToken));
    return {
      id: "token-id",
      userId: null,
      type: "EMAIL_VERIFICATION",
      payload: pendingPayload,
      pendingEmail: pendingPayload.email,
      pendingPhone: pendingPayload.phone,
      usedAt: null,
      expiresAt: new Date(Date.now() + 60000),
    };
  });
  t.mock.method(db.authToken, "updateMany", async () => ({ count: 1 }));
  t.mock.method(db.user, "findUnique", async () => null);
  t.mock.method(db.user, "create", async ({ data }) => {
    createdUser = data;
    return { id: "new-user", ...data };
  });

  const res = response();
  await verifyEmailLinkController({ query: { token: rawToken } }, res);
  assert.equal(res.code, 200);
  assert.equal(createdUser.emailVerified, true);
  assert.equal(createdUser.phone, pendingPayload.phone);
  assert.equal(createdUser.email, pendingPayload.email);
  assert.equal(createdUser.passwordHash, pendingPayload.passwordHash);
  assert.ok(res.body.includes("Email verified &amp; account created"));
  assert.ok(!res.body.includes("http-equiv=\"refresh\""));
});

test("repeated GET on a used pending token shows account ready when the User exists", async (t) => {
  const rawToken = "d".repeat(64);
  t.mock.method(db.authToken, "findUnique", async () => ({
    id: "token-id",
    userId: null,
    type: "EMAIL_VERIFICATION",
    payload: pendingPayload,
    pendingEmail: pendingPayload.email,
    pendingPhone: pendingPayload.phone,
    usedAt: new Date(),
    expiresAt: new Date(Date.now() + 60000),
  }));
  t.mock.method(db.user, "findFirst", async () => ({ emailVerified: true }));
  t.mock.method(db.user, "create", async () => { throw new Error("User must not be created twice"); });

  const res = response();
  await verifyEmailLinkController({ query: { token: rawToken } }, res);
  assert.equal(res.code, 200);
  assert.ok(res.body.includes("Account ready"));
});

test("POST verify-email also creates the verified User for a pending token", async (t) => {
  const rawToken = "e".repeat(64);
  t.mock.method(db.authToken, "findUnique", async () => ({
    id: "token-id",
    userId: null,
    type: "EMAIL_VERIFICATION",
    payload: pendingPayload,
    usedAt: null,
    expiresAt: new Date(Date.now() + 60000),
  }));
  t.mock.method(db.authToken, "deleteMany", async () => ({ count: 1 }));
  t.mock.method(db.user, "findUnique", async () => null);
  t.mock.method(db.user, "create", async ({ data }) => ({ id: "new-user", ...data }));

  const res = response();
  await verifyEmailController({ body: { token: rawToken } }, res);
  assert.equal(res.code, 201);
  assert.equal(res.body.user.emailVerified, true);
  assert.equal(res.cookieCalls[0], "token");
});

test("pending signup conflict at verification shows an account-exists page", async (t) => {
  const rawToken = "f".repeat(64);
  t.mock.method(db.authToken, "findUnique", async () => ({
    id: "token-id",
    userId: null,
    type: "EMAIL_VERIFICATION",
    payload: pendingPayload,
    usedAt: null,
    expiresAt: new Date(Date.now() + 60000),
  }));
  t.mock.method(db.authToken, "updateMany", async () => ({ count: 1 }));
  t.mock.method(db.user, "findUnique", async () => ({ id: "existing" }));
  t.mock.method(db.user, "create", async () => { throw new Error("Must not create duplicate User"); });

  const res = response();
  await verifyEmailLinkController({ query: { token: rawToken } }, res);
  assert.equal(res.code, 409);
  assert.ok(res.body.includes("Account already exists"));
});
