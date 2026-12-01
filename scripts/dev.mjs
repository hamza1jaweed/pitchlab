// Starts the FastAPI backend and the Vite frontend together; Ctrl+C stops both.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const python = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");

const procs = [
  ["api", python, ["-m", "uvicorn", "app.main:app", "--reload", "--port", "8000"], join(root, "backend")],
  ["web", process.execPath, [join("node_modules", "vite", "bin", "vite.js"), "--port", "5173"], join(root, "frontend")],
].map(([name, cmd, args, cwd]) => {
  const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
  const tag = (chunk) => chunk.toString().split(/\r?\n/).filter(Boolean).forEach((line) => console.log(`[${name}] ${line}`));
  child.stdout.on("data", tag);
  child.stderr.on("data", tag);
  child.on("exit", (code) => {
    console.log(`[${name}] exited with code ${code}`);
    shutdown();
  });
  return child;
});

function shutdown() {
  for (const p of procs) if (p.exitCode === null) p.kill();
  process.exitCode = 0;
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
