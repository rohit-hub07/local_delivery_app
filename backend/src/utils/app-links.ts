export const APP_LINK_PATHS = [
  "verify-email",
  "reset-password",
  "confirm-account-deletion",
  "account-setup",
] as const;

export type AppLinkPath = (typeof APP_LINK_PATHS)[number];

const ALLOWED_PATHS = new Set<string>(APP_LINK_PATHS);
const DEFAULT_APP_SCHEME = "oaagya";
const LEGACY_APP_SCHEME = "oaagaya";
export const APP_PACKAGE = "com.vengeace.customermanagement";

export function isAllowedAppLinkPath(path: string): path is AppLinkPath {
  return ALLOWED_PATHS.has(path);
}

export function getAppScheme(): string {
  const configured = process.env.FRONTEND_URL?.trim();
  if (configured && /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/$/.test(configured)) {
    return configured.slice(0, -3);
  }
  return DEFAULT_APP_SCHEME;
}

export function buildAppUrl(path: AppLinkPath, token: string, scheme = getAppScheme()): string {
  return `${scheme}://${path}?token=${encodeURIComponent(token)}`;
}

export function buildIntentUrl(path: AppLinkPath, token: string): string {
  return `intent://${path}?token=${encodeURIComponent(token)}#Intent;scheme=${getAppScheme()};package=${APP_PACKAGE};end`;
}

export function buildLegacyAppUrl(path: AppLinkPath, token: string): string {
  return buildAppUrl(path, token, LEGACY_APP_SCHEME);
}

export function buildEmailLink(path: AppLinkPath, token: string): string {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    const base = configured.replace(/\/+$/, "");
    return `${base}/auth/app-link/${path}?token=${encodeURIComponent(token)}`;
  }
  return buildAppUrl(path, token);
}
