import type { Response } from "express";
import jwt from "jsonwebtoken";

const COOKIE_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;

export function signAuthToken(userId: string): string {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET as string, { expiresIn: "60d" });
}

export function setAuthCookie(res: Response, userId: string): void {
  const token = signAuthToken(userId);
  res.cookie("token", token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    expires: new Date(Date.now() + COOKIE_MAX_AGE_MS),
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: new Date(0),
  });
}
