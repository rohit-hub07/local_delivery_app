import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import dotenv from "dotenv";
import { Server } from "socket.io";

dotenv.config();

const PORT = Number(process.env.SOCKET_PORT) || 5001;
const INTERNAL_SECRET = process.env.SOCKET_INTERNAL_SECRET?.trim();

let io: Server;

const server = http.createServer((req, res) => {
  const pathname = (req.url || "").split("?")[0];

  if (pathname === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  if (pathname === "/internal/emit" && req.method === "POST") {
    if (!INTERNAL_SECRET) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Socket bridge secret is not configured" }));
      return;
    }

    const provided = String(req.headers["x-internal-secret"] ?? "");
    const expectedBuffer = Buffer.from(INTERNAL_SECRET);
    const providedBuffer = Buffer.from(provided);
    if (
      providedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString();
      if (body.length > 1_000_000) {
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body) as {
          room?: unknown;
          event?: unknown;
          payload?: unknown;
        };
        if (typeof parsed.room !== "string" || typeof parsed.event !== "string") {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "room and event are required" }));
          return;
        }

        io.to(parsed.room).emit(parsed.event, parsed.payload);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON" }));
      }
    });
    return;
  }

  if (!pathname.startsWith("/socket.io/")) {
    res.writeHead(404);
    res.end();
  }
});

io = new Server(server, { cors: { origin: "*" } });

io.on("connection", (socket) => {
  socket.on("join_room", (userId) => {
    socket.join(String(userId));
  });
});

server.listen(PORT, () => {
  console.log(`Socket.IO server listening on port: ${PORT}`);
});
