// Installs backend and frontend dependencies.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const python = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");
const npmCli = join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");

execFileSync(python, ["-m", "pip", "install", "-r", "requirements.txt"], { cwd: join(root, "backend"), stdio: "inherit" });
execFileSync(process.execPath, [npmCli, "install"], { cwd: join(root, "frontend"), stdio: "inherit" });
