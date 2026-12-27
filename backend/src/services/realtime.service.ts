import { trackBackgroundWork } from "../libs/request-context.js";

export const REALTIME_EVENTS = [
  "Updated_Product_response",
  "vendor_update_response",
  "new_request_created",
  "request_cancelled",
  "update_vendor_product",
  "customer_subscribed_product",
  "customer_unsubcribed_product",
  "requests_auto_rejected",
  "vendor_added_customer",
  "customer_removed",
] as const;

export type RealtimeEvent = (typeof REALTIME_EVENTS)[number];

export function emitToUser(userId: string, event: RealtimeEvent, payload: unknown): void {
  const socketServerUrl = process.env.SOCKET_SERVER_URL?.trim();
  const secret = process.env.SOCKET_INTERNAL_SECRET?.trim();

  if (!socketServerUrl || !secret) {
    console.warn(
      "[realtime] SOCKET_SERVER_URL or SOCKET_INTERNAL_SECRET is not configured; skipping event:",
      event
    );
    return;
  }

  const work = fetch(`${socketServerUrl.replace(/\/+$/, "")}/internal/emit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-secret": secret,
    },
    body: JSON.stringify({ room: String(userId), event, payload }),
  })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Socket bridge responded with HTTP ${response.status}`);
      }
    })
    .catch((error) => {
      console.error("[realtime] Failed to emit", event, "to", userId, error);
    });

  trackBackgroundWork(work);
}
