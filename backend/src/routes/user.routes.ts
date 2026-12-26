import express from "express";
import {
  currentUserController,
  loginController,
  logoutController,
  signupController,
  updateProfileController,
} from "../controllers/user.controllers.js";
import {
  completeAccountSetupController,
  confirmAccountDeletionController,
  forgotPasswordController,
  requestAccountDeletionController,
  requestAccountSetupController,
  resendVerificationController,
  resetPasswordController,
  verifyEmailController,
} from "../controllers/auth.controllers.js";
import {
  appLinkRedirectController,
  confirmAccountDeletionCancelController,
  confirmAccountDeletionLinkController,
  confirmAccountDeletionSubmitController,
  verifyEmailLinkController,
} from "../controllers/app-link.controller.js";
import { isAuthenticated } from "../middlewares/isAuthenticated.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { normalizePhone } from "../utils/phone.js";

const userRouter = express.Router();

const byIpAndPhone = (req: express.Request) =>
  `${req.ip || "unknown"}:${normalizePhone(req.body?.phone) || ""}`;
const byIpAndEmail = (req: express.Request) =>
  `${req.ip || "unknown"}:${String(req.body?.email || "").trim().toLowerCase()}`;
const byUser = (req: express.Request) => req.user?.id || "unknown";

userRouter.get("/app-link/verify-email", verifyEmailLinkController);
userRouter.get("/app-link/confirm-account-deletion", confirmAccountDeletionLinkController);
userRouter.get("/app-link/confirm-account-deletion/cancel", confirmAccountDeletionCancelController);
userRouter.post("/app-link/confirm-account-deletion", confirmAccountDeletionSubmitController);
userRouter.get("/app-link/:path", appLinkRedirectController);

userRouter.post("/signup", rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: "signup" }), signupController);

userRouter.post(
  "/login",
  rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: "login", keyFn: byIpAndPhone }),
  loginController
);

userRouter.post("/verify-email", rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: "verify-email" }), verifyEmailController);

userRouter.post(
  "/resend-verification",
  isAuthenticated,
  rateLimit({ windowMs: 60 * 60 * 1000, max: 3, keyPrefix: "resend-verification", keyFn: byUser }),
  resendVerificationController
);

userRouter.post(
  "/forgot-password",
  rateLimit({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: "forgot-password", keyFn: byIpAndEmail }),
  forgotPasswordController
);

userRouter.post("/reset-password", rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: "reset-password" }), resetPasswordController);

userRouter.post("/logout", isAuthenticated, logoutController);

userRouter.get("/me", isAuthenticated, currentUserController);

userRouter.patch("/update-profile", isAuthenticated, updateProfileController);

userRouter.post(
  "/request-account-deletion",
  isAuthenticated,
  rateLimit({ windowMs: 60 * 60 * 1000, max: 3, keyPrefix: "request-deletion", keyFn: byUser }),
  requestAccountDeletionController
);

userRouter.post(
  "/confirm-account-deletion",
  rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: "confirm-deletion" }),
  confirmAccountDeletionController
);

userRouter.post(
  "/request-account-setup",
  rateLimit({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: "request-setup", keyFn: byIpAndPhone }),
  requestAccountSetupController
);

userRouter.post("/complete-account-setup", rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: "complete-setup" }), completeAccountSetupController);

export default userRouter;
