import http from "node:http";
import { httpServerHandler } from "cloudflare:node";
import { createApp } from "./app.js";
import { runWithRequestContext, type RequestContext } from "./libs/request-context.js";

interface WorkerEnv {
  HYPERDRIVE?: { connectionString: string };
}

const server = http.createServer(createApp());
const handler = httpServerHandler(server as unknown as Parameters<typeof httpServerHandler>[0]);
const fetchHandler = handler.fetch as (
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext
) => Response | Promise<Response>;

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const context: RequestContext = {
      hyperdriveConnectionString: env.HYPERDRIVE?.connectionString,
      pending: [],
    };

    try {
      return await runWithRequestContext(context, () =>
        Promise.resolve(fetchHandler(request, env, ctx))
      );
    } finally {
      if (context.prisma) {
        ctx.waitUntil(
          context.prisma.$disconnect().catch((error) => {
            console.error("[db] Failed to disconnect:", error);
          })
        );
      }
      if (context.pending.length > 0) {
        ctx.waitUntil(Promise.all(context.pending));
      }
    }
  },
};
