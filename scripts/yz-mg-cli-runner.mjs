import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliEntry = path.join(projectRoot, "node_modules", "yz-mg-cli", "bin", "yz-mg-cli.mjs");

export function execYzMgCli(args, options = {}) {
  return execFileAsync(process.execPath, [cliEntry, ...args], options);
}
