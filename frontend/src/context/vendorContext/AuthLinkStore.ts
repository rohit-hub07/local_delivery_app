import { create } from "zustand";

export type AuthLinkType = "VERIFY_EMAIL" | "RESET_PASSWORD" | "ACCOUNT_DELETION" | "ACCOUNT_SETUP";

export type AuthLink = {
  type: AuthLinkType;
  token: string;
} | null;

interface AuthLinkState {
  link: AuthLink;
  setLink: (link: AuthLink) => void;
}

export const useAuthLinkStore = create<AuthLinkState>((set) => ({
  link: null,
  setLink: (link) => set({ link }),
}));

export function parseAuthLink(url: string): AuthLink {
  try {
    const parsed = new URL(url);
    const token = parsed.searchParams.get("token");
    if (!token) return null;

    const path = parsed.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
    const host = parsed.host.toLowerCase();
    const target = path || host;

    if (target.includes("verify-email")) return { type: "VERIFY_EMAIL", token };
    if (target.includes("reset-password")) return { type: "RESET_PASSWORD", token };
    if (target.includes("confirm-account-deletion") || target.includes("delete-account")) {
      return { type: "ACCOUNT_DELETION", token };
    }
    if (target.includes("account-setup")) return { type: "ACCOUNT_SETUP", token };
    return null;
  } catch {
    return null;
  }
}
