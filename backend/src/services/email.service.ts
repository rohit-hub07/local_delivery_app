import dotenv from "dotenv";
import { buildEmailLink, isAllowedAppLinkPath } from "../utils/app-links.js";

dotenv.config();

interface EmailRecipient {
  to: string;
  name: string;
  token: string;
}

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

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

function buildLink(path: string, token: string): string {
  if (!isAllowedAppLinkPath(path)) {
    throw new Error(`Unsupported app link path: ${path}`);
  }
  return buildEmailLink(path, token);
}

function renderTemplate(options: {
  heading: string;
  body: string;
  buttonLabel: string;
  link: string;
  expiryNote: string;
  name: string;
}): { html: string; text: string } {
  const safeName = escapeHtml(options.name || "there");
  const safeHeading = escapeHtml(options.heading);
  const safeBody = escapeHtml(options.body);
  const safeLink = escapeHtml(options.link);
  const safeButton = escapeHtml(options.buttonLabel);
  const safeExpiry = escapeHtml(options.expiryNote);

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:24px;background:#F4F6FB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0F172A;">
  <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:16px;padding:32px;border:1px solid #E5E7EB;">
    <h1 style="font-size:22px;margin:0 0 16px;color:#0F172A;">${safeHeading}</h1>
    <p style="font-size:15px;line-height:24px;color:#475569;margin:0 0 16px;">Hi ${safeName},</p>
    <p style="font-size:15px;line-height:24px;color:#475569;margin:0 0 24px;">${safeBody}</p>
    <a href="${safeLink}" style="display:inline-block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:15px;padding:14px 24px;border-radius:12px;">${safeButton}</a>
    <p style="font-size:13px;line-height:20px;color:#6B7280;margin:24px 0 8px;">${safeExpiry}</p>
    <p style="font-size:12px;line-height:18px;color:#94A3B8;margin:0;">If the button doesn't work, copy this link into your browser:<br><span style="word-break:break-all;">${safeLink}</span></p>
  </div>
</body>
</html>`;

  const text = `${safeHeading}\n\nHi ${safeName},\n\n${safeBody}\n\n${safeLink}\n\n${safeExpiry}`;
  return { html, text };
}

async function sendBrevoEmail(options: {
  to: string;
  name: string;
  subject: string;
  htmlContent: string;
  textContent: string;
}): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || "OAaGaya";

  if (!apiKey || !senderEmail) {
    throw new Error("Brevo email provider is not configured");
  }

  if (!apiKey.startsWith("xkeysib-")) {
    throw new Error("BREVO_API_KEY must be a Brevo v3 API key (starts with xkeysib-); SMTP keys (xsmtpsib-) cannot be used with the REST API");
  }

  const response = await fetch(BREVO_ENDPOINT, {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: options.to, name: options.name || options.to }],
      subject: options.subject,
      htmlContent: options.htmlContent,
      textContent: options.textContent,
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Brevo rejected the email (HTTP ${response.status}): ${details}`);
  }
}

export async function sendVerificationEmail({ to, name, token }: EmailRecipient): Promise<void> {
  const link = buildLink("verify-email", token);
  const content = renderTemplate({
    heading: "Verify your email address",
    body: "Thanks for signing up! Please confirm your email address to secure your account and enable password recovery.",
    buttonLabel: "Verify email",
    link,
    expiryNote: "This link expires in 24 hours. If you didn't create an account, you can ignore this email.",
    name,
  });
  await sendBrevoEmail({ to, name, subject: "Verify your OAaGaya email", htmlContent: content.html, textContent: content.text });
}

export async function sendPasswordResetEmail({ to, name, token }: EmailRecipient): Promise<void> {
  const link = buildLink("reset-password", token);
  const content = renderTemplate({
    heading: "Reset your password",
    body: "We received a request to reset your OAaGaya password. Open the link below to choose a new password.",
    buttonLabel: "Reset password",
    link,
    expiryNote: "This link expires in 20 minutes. If you didn't request a password reset, you can ignore this email and your password will stay unchanged.",
    name,
  });
  await sendBrevoEmail({ to, name, subject: "Reset your OAaGaya password", htmlContent: content.html, textContent: content.text });
}

export async function sendAccountDeletionEmail({ to, name, token }: EmailRecipient): Promise<void> {
  const link = buildLink("confirm-account-deletion", token);
  const content = renderTemplate({
    heading: "Confirm account deletion",
    body: "We received a request to permanently delete your OAaGaya account. This action cannot be undone. Confirm below to proceed.",
    buttonLabel: "Delete my account",
    link,
    expiryNote: "This link expires in 30 minutes. If you didn't request account deletion, you can ignore this email and your account will not be deleted.",
    name,
  });
  await sendBrevoEmail({ to, name, subject: "Confirm deletion of your OAaGaya account", htmlContent: content.html, textContent: content.text });
}

export async function sendAccountSetupEmail({ to, name, token }: EmailRecipient): Promise<void> {
  const link = buildLink("account-setup", token);
  const content = renderTemplate({
    heading: "Finish setting up your account",
    body: "We're upgrading to phone + password sign-in. Confirm your email and choose a password to keep access to your account.",
    buttonLabel: "Complete setup",
    link,
    expiryNote: "This link expires in 24 hours. If you didn't request this, you can ignore this email.",
    name,
  });
  await sendBrevoEmail({ to, name, subject: "Finish setting up your OAaGaya account", htmlContent: content.html, textContent: content.text });
}
