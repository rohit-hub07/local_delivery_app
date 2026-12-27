import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { getRequestContext } from "./request-context.js";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

function createClient(connectionString: string, max: number): PrismaClient {
  const adapter = new PrismaPg({ connectionString, max, connectionTimeoutMillis: 5000 });
  return new PrismaClient({ adapter });
}

function getWorkerClient(): PrismaClient {
  const context = getRequestContext();
  if (!context) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set");
    }
    return createClient(connectionString, 1);
  }

  if (!context.prisma) {
    const connectionString = context.hyperdriveConnectionString || process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL or HYPERDRIVE connection string is not set");
    }
    context.prisma = createClient(connectionString, 1);
  }

  return context.prisma;
}

function getNodeClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createClient(connectionString, 20);
  }

  return globalForPrisma.prisma;
}

function resolveClient(): PrismaClient {
  return getRequestContext() ? getWorkerClient() : getNodeClient();
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = resolveClient();
    return Reflect.get(client, prop, client);
  },
});
