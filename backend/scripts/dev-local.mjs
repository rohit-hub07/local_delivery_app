import { spawn } from "node:child_process";

const children = [
  spawn("npx", ["tsx", "watch", "src/index.ts"], { stdio: "inherit", shell: true }),
  spawn("npx", ["tsx", "watch", "src/socket-server.ts"], { stdio: "inherit", shell: true }),
];

let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

for (const child of children) {
  child.on("exit", (code) => {
    if (!shuttingDown) {
      shutdown();
      process.exit(code ?? 1);
    }
  });
}
