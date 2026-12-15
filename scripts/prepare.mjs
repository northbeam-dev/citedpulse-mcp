import { chmodSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const entryPath = resolve(root, "dist", "index.js");
const tscBin = resolve(
  root,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tsc.cmd" : "tsc"
);

if (existsSync(tscBin)) {
  const result = spawnSync(tscBin, ["-p", "tsconfig.json"], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
} else if (!existsSync(entryPath)) {
  console.error(
    "citedpulse-mcp: TypeScript compiler not found and dist/index.js is missing."
  );
  process.exit(1);
}

if (existsSync(entryPath)) {
  try {
    chmodSync(entryPath, 0o755);
  } catch {
    // Ignore on platforms that do not support POSIX chmod
  }
}
