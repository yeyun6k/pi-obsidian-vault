import { execSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const raw = execSync("npm pack --dry-run --json", { encoding: "utf8" });
const parsed = JSON.parse(raw);
const entry = Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0];
const files = (entry?.files ?? []).map((file) => file.path.split(path.sep).join("/"));
const required = [
  "package.json",
  "README.md",
  "LICENSE",
  "CHANGELOG.md",
  "SECURITY.md",
  "RELEASE.md",
  "src/index.ts",
  "src/path-safety.ts",
  "src/target-lock.ts",
  "skills/obsidian-research/SKILL.md",
  "assets/pi-obsidian-vault-cover.png",
];
const forbiddenPrefixes = ["tests/", "scripts/", ".github/", "docs/", "node_modules/", ".pi/"];
const missing = required.filter((file) => !files.includes(file));
const forbidden = files.filter((file) => forbiddenPrefixes.some((prefix) => file.startsWith(prefix)));
if (missing.length > 0 || forbidden.length > 0) {
  console.error(JSON.stringify({ missing, forbidden }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, fileCount: files.length, files: files.slice(0, 200) }, null, 2));
