import { chmodSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const entryPath = resolve(process.cwd(), "dist", "index.js");
if (existsSync(entryPath)) {
  try {
    chmodSync(entryPath, 0o755);
  } catch {
    // Ignore on platforms that do not support POSIX chmod (e.g. Windows)
  }
}
