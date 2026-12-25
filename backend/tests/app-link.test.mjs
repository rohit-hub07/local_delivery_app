import test from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL = "postgresql://localhost:1/unused";
process.env.FRONTEND_URL = "oaagya://";
process.env.PUBLIC_API_URL = "https://api.example.com";

const unexpected = () => { throw new Error("Unexpected database call on GET"); };
globalThis.prisma = {
  authToken: { findUnique: unexpected, deleteMany: unexpected, create: unexpected },
  user: { findUnique: unexpected, update: unexpected, delete: unexpected },
};

const { appLinkRedirectController } = await import("../src/controllers/app-link.controller.ts");
const { APP_LINK_PATHS, APP_PACKAGE, buildEmailLink, buildAppUrl, buildIntentUrl, buildLegacyAppUrl } =
  await import("../src/utils/app-links.ts");

const token = "a".repeat(64);

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    status(n) { this.code = n; return this; },
    type(value) { this.contentType = value; return this; },
    send(body) { this.body = body; return this; },
  };
}

test("allowlisted paths render a bridge HTML page with an Open OAaGaya link", () => {
  for (const path of APP_LINK_PATHS) {
    const res = response();
    appLinkRedirectController({ params: { path }, query: { token } }, res);
    assert.equal(res.code, 200);
    assert.equal(res.contentType, "html");
    assert.equal(res.headers["cache-control"], "no-store, no-cache, must-revalidate, private");
    assert.equal(res.headers["referrer-policy"], "no-referrer");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    const appUrl = `oaagya://${path}?token=${token}`;
    const intentUrl = `intent://${path}?token=${token}#Intent;scheme=oaagya;package=${APP_PACKAGE};end`;
    const legacyUrl = `oaagaya://${path}?token=${token}`;
    assert.ok(res.body.includes(`content="0;url=${intentUrl}"`));
    assert.ok(res.body.includes(`href="${intentUrl}">Open OAaGaya</a>`));
    assert.ok(res.body.includes('alt="OAaGaya" style="width:60px;height:60px;object-fit:contain;"'));
    assert.ok(res.body.includes(`href="${appUrl}">Direct app link</a>`));
    assert.ok(res.body.includes(`href="${legacyUrl}">Older dev build?</a>`));
    assert.ok(res.body.includes(`window.location.replace(${JSON.stringify(intentUrl)});`));
    assert.equal(buildIntentUrl(path, token), intentUrl);
    assert.equal(buildLegacyAppUrl(path, token), legacyUrl);
  }
});

for (const path of ["arbitrary", "javascript:alert(1)", "..%2Fadmin", "verify-email%2Fextra", ""]) {
  test(`reject invalid path ${JSON.stringify(path)}`, () => {
    const res = response();
    appLinkRedirectController({ params: { path }, query: { token } }, res);
    assert.equal(res.code, 400);
    assert.ok(!res.body.includes("oaagya://"));
    assert.ok(!res.body.includes("intent://"));
  });
}

for (const badToken of ["", undefined, "x".repeat(257), ["a", "b"]]) {
  test(`reject invalid token ${JSON.stringify(badToken)}`, () => {
    const res = response();
    appLinkRedirectController({ params: { path: "verify-email" }, query: { token: badToken } }, res);
    assert.equal(res.code, 400);
    assert.ok(!res.body.includes("oaagya://"));
    assert.ok(!res.body.includes("intent://"));
  });
}

test("URL-encodes token values before embedding in the app link", () => {
  const res = response();
  appLinkRedirectController({ params: { path: "reset-password" }, query: { token: "a+b/c=d&e" } }, res);
  assert.equal(res.code, 200);
  assert.ok(res.body.includes("oaagya://reset-password?token=a%2Bb%2Fc%3Dd%26e"));
});

test("FRONTEND_URL scheme-only override controls the bridge target scheme", () => {
  const previous = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = "exp+customer-management://";
  try {
    const res = response();
    appLinkRedirectController({ params: { path: "verify-email" }, query: { token } }, res);
    assert.equal(res.code, 200);
    assert.ok(res.body.includes(`exp+customer-management://verify-email?token=${token}`));
    assert.equal(buildAppUrl("verify-email", token), `exp+customer-management://verify-email?token=${token}`);
  } finally {
    process.env.FRONTEND_URL = previous;
  }
});

test("email links use the HTTPS bridge and fall back to the app scheme", () => {
  assert.equal(
    buildEmailLink("verify-email", token),
    `https://api.example.com/auth/app-link/verify-email?token=${token}`
  );
  const previous = process.env.PUBLIC_API_URL;
  delete process.env.PUBLIC_API_URL;
  try {
    assert.equal(buildEmailLink("reset-password", token), `oaagya://reset-password?token=${token}`);
  } finally {
    if (previous !== undefined) process.env.PUBLIC_API_URL = previous;
  }
});
