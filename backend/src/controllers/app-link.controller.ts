import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Request, Response } from "express";
import { db } from "../libs/db.js";
import { clearAuthCookie } from "../utils/auth-cookie.js";
import { AuthTokenError, hashToken } from "../services/auth-token.service.js";
import { AccountDeletionUserNotFoundError, deleteAccountByToken } from "../services/account-deletion.service.js";
import { createUserFromPendingSignup, PendingSignupConflictError } from "../services/pending-signup.service.js";
import { buildAppUrl, buildIntentUrl, buildLegacyAppUrl, isAllowedAppLinkPath } from "../utils/app-links.js";

const APP_LOGO_DATA_URI = (() => {
  const logoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../assets/oAaGaya.png");
  try {
    return `data:image/png;base64,${readFileSync(logoPath).toString("base64")}`;
  } catch {
    return "";
  }
})();

const APP_LOGO_HTML = APP_LOGO_DATA_URI
  ? `<img src="${APP_LOGO_DATA_URI}" alt="OAaGaya" style="width:60px;height:60px;object-fit:contain;">`
  : "";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

export function appLinkRedirectController(req: Request, res: Response): Response {
  const path = String(req.params?.path ?? "");
  const token = typeof req.query?.token === "string" ? req.query.token : "";

  if (!isAllowedAppLinkPath(path) || !token || token.length > 256) {
    return res.status(400).type("text/plain").send("Invalid link.");
  }

  const intentUrl = buildIntentUrl(path, token);
  const appUrl = buildAppUrl(path, token);
  const legacyUrl = buildLegacyAppUrl(path, token);
  const safeIntentUrl = escapeHtml(intentUrl);
  const safeAppUrl = escapeHtml(appUrl);
  const safeLegacyUrl = escapeHtml(legacyUrl);

  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="refresh" content="0;url=${safeIntentUrl}">
  <title>Open OAaGaya</title>
</head>
<body>
  <div style="margin:0 auto 16px;width:72px;height:72px;border-radius:36px;background:#F0FDF4;border:2px solid #15803D;display:flex;align-items:center;justify-content:center;">${APP_LOGO_HTML}</div>
  <p>Opening OAaGaya...</p>
  <p><a href="${safeIntentUrl}">Open OAaGaya</a></p>
  <p><a href="${safeAppUrl}">Direct app link</a> &middot; <a href="${safeLegacyUrl}">Older dev build?</a></p>
  <script>window.location.replace(${JSON.stringify(intentUrl)});</script>
</body>
</html>`;

  return res.status(200).type("html").send(html);
}

function setLinkHeaders(res: Response): void {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

function renderConfirmationPage(token: string): string {
  const safeToken = escapeHtml(token);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Delete your account - OAaGaya</title>
</head>
<body style="margin:0;padding:24px;background:#F4F6FB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0F172A;">
  <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:16px;padding:32px;border:1px solid #E5E7EB;text-align:center;">
    <div style="display:inline-flex;align-items:center;justify-content:center;width:72px;height:72px;border-radius:36px;background:#FEF2F2;border:2px solid #B91C1C;">${APP_LOGO_HTML}</div>
    <h1 style="font-size:22px;margin:16px 0 12px;color:#B91C1C;">Delete your account?</h1>
    <p style="font-size:15px;line-height:24px;color:#475569;margin:0 0 24px;">Are you sure you want to permanently delete your OAaGaya account? Your account details and personal data will be removed and this cannot be undone.</p>
    <form method="POST" action="/auth/app-link/confirm-account-deletion" style="margin:0 0 12px;">
      <input type="hidden" name="token" value="${safeToken}">
      <button type="submit" style="width:100%;padding:14px 20px;border:0;border-radius:10px;background:#B91C1C;color:#FFFFFF;font-size:15px;font-weight:600;cursor:pointer;">Yes, delete my account permanently</button>
    </form>
    <form method="GET" action="/auth/app-link/confirm-account-deletion/cancel" style="margin:0;">
      <button type="submit" style="width:100%;padding:14px 20px;border:1px solid #E5E7EB;border-radius:10px;background:#FFFFFF;color:#334155;font-size:15px;font-weight:600;cursor:pointer;">No, keep my account</button>
    </form>
  </div>
</body>
</html>`;
}

function renderStatusPage(title: string, message: string, success: boolean): string {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const color = success ? "#15803D" : "#B91C1C";
  const background = success ? "#F0FDF4" : "#FEF2F2";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle} - OAaGaya</title>
</head>
<body style="margin:0;padding:24px;background:#F4F6FB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0F172A;">
  <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:16px;padding:32px;border:1px solid #E5E7EB;text-align:center;">
    <div style="display:inline-flex;align-items:center;justify-content:center;width:72px;height:72px;border-radius:36px;background:${background};border:2px solid ${color};">${APP_LOGO_HTML}</div>
    <h1 style="font-size:22px;margin:16px 0 12px;color:${color};">${safeTitle}</h1>
    <p style="font-size:15px;line-height:24px;color:#475569;margin:0;">${safeMessage}</p>
  </div>
</body>
</html>`;
}

export async function verifyEmailLinkController(req: Request, res: Response): Promise<Response> {
  const token = typeof req.query?.token === "string" ? req.query.token : "";

  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!token || token.length > 256) {
    return res.status(400).type("html").send(
      renderStatusPage("Invalid link", "This verification link is invalid. Please request a new one in the app.", false)
    );
  }

  try {
    const record = await db.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!record || record.type !== "EMAIL_VERIFICATION") {
      return res.status(400).type("html").send(
        renderStatusPage("Invalid link", "This verification link is invalid. Please request a new one in the app.", false)
      );
    }

    if (!record.usedAt && record.expiresAt <= new Date()) {
      await db.authToken.deleteMany({ where: { id: record.id } });
      return res.status(410).type("html").send(
        renderStatusPage("Link expired", "This verification link has expired. Please request a new one in the app.", false)
      );
    }

    if (record.usedAt) {
      const existingUser = record.pendingEmail || record.pendingPhone
        ? await db.user.findFirst({
            where: {
              OR: [
                ...(record.pendingEmail ? [{ email: record.pendingEmail }] : []),
                ...(record.pendingPhone ? [{ phone: record.pendingPhone }] : []),
              ],
            },
            select: { emailVerified: true },
          })
        : record.userId
          ? await db.user.findUnique({ where: { id: record.userId }, select: { emailVerified: true } })
          : null;

      return existingUser?.emailVerified
        ? res.status(200).type("html").send(
            renderStatusPage(
              record.payload ? "Account ready" : "Email verified",
              record.payload
                ? "Your email has been verified and your account is ready. You can now log in to the app with your phone number and password."
                : "Your email is already verified. You can now go back to the app.",
              true
            )
          )
        : res.status(400).type("html").send(
            renderStatusPage("Link already used", "Please request a new verification email in the app.", false)
          );
    }

    if (!record.userId && !record.payload) {
      return res.status(400).type("html").send(
        renderStatusPage("Invalid link", "This verification link is invalid. Please request a new one in the app.", false)
      );
    }

    const claimed = await db.authToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) {
      return res.status(400).type("html").send(
        renderStatusPage("Link already used", "Please request a new verification email in the app.", false)
      );
    }

    if (record.payload) {
      try {
        await createUserFromPendingSignup(record.payload);
        return res.status(200).type("html").send(
          renderStatusPage(
            "Email verified & account created",
            "Your email has been verified and your account is ready. You can now log in to the app with your phone number and password.",
            true
          )
        );
      } catch (error) {
        if (error instanceof PendingSignupConflictError) {
          return res.status(409).type("html").send(
            renderStatusPage("Account already exists", "An account with this phone number or email already exists. Please log in to the app.", false)
          );
        }
        throw error;
      }
    }

    const user = await db.user.findUnique({
      where: { id: record.userId! },
      select: { id: true, emailVerified: true },
    });
    if (!user) {
      return res.status(400).type("html").send(
        renderStatusPage("Invalid link", "This account no longer exists.", false)
      );
    }

    await db.user.update({ where: { id: user.id }, data: { emailVerified: true } });
    return res.status(200).type("html").send(
      renderStatusPage("Email verified", "Your email has been verified. You can now go back to the app.", true)
    );
  } catch (error) {
    console.error("Email verification link failed");
    return res.status(500).type("html").send(
      renderStatusPage("Something went wrong", "Please try again later or request a new link in the app.", false)
    );
  }
}

export async function confirmAccountDeletionLinkController(req: Request, res: Response): Promise<Response> {
  const token = typeof req.query?.token === "string" ? req.query.token : "";
  setLinkHeaders(res);

  if (!token || token.length > 256) {
    return res.status(400).type("html").send(
      renderStatusPage("Invalid link", "This account deletion link is invalid. Please request a new one in the app.", false)
    );
  }

  try {
    const record = await db.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!record || record.type !== "ACCOUNT_DELETION") {
      return res.status(400).type("html").send(
        renderStatusPage("Invalid link", "This account deletion link is invalid. Please request a new one in the app.", false)
      );
    }

    if (record.expiresAt <= new Date() && !record.usedAt) {
      await db.authToken.deleteMany({ where: { id: record.id } });
      return res.status(410).type("html").send(
        renderStatusPage("Link expired", "This account deletion link has expired. Please request a new one in the app.", false)
      );
    }

    if (record.usedAt) {
      return res.status(400).type("html").send(
        renderStatusPage("Link already used", "This account deletion link has already been used.", false)
      );
    }

    if (!record.userId) {
      return res.status(400).type("html").send(
        renderStatusPage("Invalid link", "This account deletion link is invalid. Please request a new one in the app.", false)
      );
    }

    const user = await db.user.findUnique({ where: { id: record.userId }, select: { id: true } });
    if (!user) {
      return res.status(404).type("html").send(
        renderStatusPage("Account not found", "This account no longer exists.", false)
      );
    }

    return res.status(200).type("html").send(renderConfirmationPage(token));
  } catch (error) {
    console.error("Account deletion link failed");
    return res.status(500).type("html").send(
      renderStatusPage("Something went wrong", "Please try again later or request a new link in the app.", false)
    );
  }
}

export function confirmAccountDeletionCancelController(_req: Request, res: Response): Response {
  setLinkHeaders(res);
  return res.status(200).type("html").send(
    renderStatusPage("Account kept", "Your account has not been deleted. You can close this page.", true)
  );
}

export async function confirmAccountDeletionSubmitController(req: Request, res: Response): Promise<Response> {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  setLinkHeaders(res);

  if (!token || token.length > 256) {
    return res.status(400).type("html").send(
      renderStatusPage("Invalid link", "This account deletion link is invalid. Please request a new one in the app.", false)
    );
  }

  try {
    await deleteAccountByToken(token);
    clearAuthCookie(res);
    return res.status(200).type("html").send(
      renderStatusPage(
        "Account deleted permanently",
        "Your OAaGaya account and personal data have been permanently deleted. You can close this page.",
        true
      )
    );
  } catch (error) {
    if (error instanceof AuthTokenError) {
      return res.status(error.code === "EXPIRED_TOKEN" ? 410 : 400).type("html").send(
        renderStatusPage(
          error.code === "EXPIRED_TOKEN" ? "Link expired" : "Invalid link",
          error.code === "EXPIRED_TOKEN"
            ? "This account deletion link has expired. Please request a new one in the app."
            : "This account deletion link is invalid or has already been used.",
          false
        )
      );
    }
    if (error instanceof AccountDeletionUserNotFoundError) {
      return res.status(404).type("html").send(
        renderStatusPage("Account not found", "This account no longer exists.", false)
      );
    }
    console.error("Account deletion failed");
    return res.status(500).type("html").send(
      renderStatusPage("Something went wrong", "Please try again later or request a new link in the app.", false)
    );
  }
}
