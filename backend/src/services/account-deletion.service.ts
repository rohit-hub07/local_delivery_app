import { db } from "../libs/db.js";
import { deleteVendorImage } from "../libs/cloudinary.js";
import { AuthTokenError, consumeAuthToken } from "./auth-token.service.js";

export class AccountDeletionUserNotFoundError extends Error {
  constructor() {
    super("User not found");
    this.name = "AccountDeletionUserNotFoundError";
  }
}

export async function deleteAccountByToken(rawToken: string): Promise<void> {
  const record = await consumeAuthToken(rawToken, "ACCOUNT_DELETION");
  if (!record.userId) {
    throw new AuthTokenError("INVALID_TOKEN", "Invalid or already used link.");
  }

  const existingUser = await db.user.findUnique({
    where: { id: record.userId },
    select: {
      id: true,
      vendor: { select: { image: true } },
    },
  });

  if (!existingUser) {
    throw new AccountDeletionUserNotFoundError();
  }

  const image = existingUser.vendor?.image;
  if (image) await deleteVendorImage(image);

  await db.$transaction(async (tx) => {
    const [vendorCount, customerLinkCount, historyCount] = await Promise.all([
      tx.vendor.count({ where: { userId: existingUser.id } }),
      tx.vendorCustomers.count({ where: { customerId: existingUser.id } }),
      tx.subscriptionHistory.count({ where: { customerId: existingUser.id } }),
    ]);

    await tx.authToken.deleteMany({ where: { userId: existingUser.id } });
    await tx.pushToken.deleteMany({ where: { userId: existingUser.id } });

    if (vendorCount === 0 && customerLinkCount === 0 && historyCount === 0) {
      await tx.user.delete({ where: { id: existingUser.id } });
    } else {
      await tx.vendorCustomers.updateMany({
        where: { customerId: existingUser.id },
        data: { customerPhone: `deleted-${existingUser.id}` },
      });
      await tx.user.update({
        where: { id: existingUser.id },
        data: {
          name: "Deleted User",
          phone: `deleted-${existingUser.id}`,
          email: null,
          passwordHash: null,
          emailVerified: false,
          address: "Deleted",
        },
      });
    }
  });
}
