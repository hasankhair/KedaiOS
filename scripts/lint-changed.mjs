#!/usr/bin/env node
// Kiro PostFileSave hook: lints only the file(s) named in the hook event JSON on stdin (fast), not the whole repo.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  const files = [...new Set((input.match(/[^\s"']+\.(?:tsx?|mjs)/g) ?? []).filter((f) => !f.includes("node_modules") && existsSync(f)))];
  if (!files.length) process.exit(0);
  try {
    execFileSync("npx", ["eslint", "--max-warnings=0", ...files], { stdio: ["ignore", "inherit", "inherit"] });
  } catch {
    process.exit(1);
  }
});
