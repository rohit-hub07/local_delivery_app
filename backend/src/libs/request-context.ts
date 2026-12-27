import { AsyncLocalStorage } from "node:async_hooks";
import type { PrismaClient } from "@prisma/client";

export interface RequestContext {
  hyperdriveConnectionString?: string;
  prisma?: PrismaClient;
  pending: Promise<unknown>[];
}

const requestStorage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(context: RequestContext, fn: () => T): T {
  return requestStorage.run(context, fn);
}

export function getRequestContext(): RequestContext | undefined {
  return requestStorage.getStore();
}

export function trackBackgroundWork(promise: Promise<unknown>): void {
  getRequestContext()?.pending.push(promise);
}
