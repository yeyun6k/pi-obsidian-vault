import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ObsidianCliAdapter, type CommandRunner } from "../src/obsidian-cli.js";
import { registerObsidianVault } from "../src/index.js";
import { loadConfig } from "../src/config.js";

const REAL = process.env.OBSIDIAN_SMOKE_REAL === "1";
const ACTIVE_NOTE = "Projects/Active Note.md";

function fakePi() {
  const tools = new Map<string, any>();
  const commands = new Map<string, any>();
  return {
    tools,
    commands,
    registerTool(tool: any) { tools.set(tool.name, tool); },
    registerCommand(name: string, command: any) { commands.set(name, command); },
  };
}

const approvalContext = {
  ui: {
    select(_title: string, options: string[]) { return options[0]; },
    confirm() { return true; },
  },
};

const readyAppController = {
  async ensureOpen() {
    return { ok: true, status: "ready", alreadyOpen: true, launched: false, message: "stub app ready", warnings: [], errors: [], retryable: false };
  },
};

async function callTool(pi: ReturnType<typeof fakePi>, name: string, params: any, approve = false) {
  const tool = pi.tools.get(name);
  if (!tool) throw new Error(`missing tool ${name}`);
  const response = approve
    ? await tool.execute("smoke", params, undefined, undefined, approvalContext)
    : await tool.execute("smoke", params);
  return response.details;
}

async function listMarkdownFiles(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(rel: string) {
    const dir = path.join(root, ...rel.split("/").filter(Boolean));
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const next = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(next);
      else if (entry.name.toLowerCase().endsWith(".md")) out.push(next);
    }
  }
  await walk("");
  return out.sort();
}

function parseArgs(args: string[]): { command: string; params: Map<string, string> } {
  const [command = "", ...rest] = args;
  const params = new Map<string, string>();
  for (const token of rest) {
    const index = token.indexOf("=");
    if (index > 0) params.set(token.slice(0, index), token.slice(index + 1));
  }
  return { command, params };
}

function makeTempVaultRunner(vaultRoot: string, activePath: string): CommandRunner {
  return async (_command, args) => {
    const { command, params } = parseArgs(args);
    const files = await listMarkdownFiles(vaultRoot);
    const read = (rel: string) => readFile(path.join(vaultRoot, ...rel.split("/")), "utf8");
    const fileInfo = async (rel: string) => {
      const info = await stat(path.join(vaultRoot, ...rel.split("/")));
      const base = path.posix.basename(rel, ".md");
      return [
        `path\t${rel}`,
        `name\t${base}`,
        `extension\tmd`,
        `size\t${info.size}`,
        `modified\t${Math.floor(info.mtimeMs)}`,
        `created\t${Math.floor(info.birthtimeMs)}`,
        "",
      ].join("\n");
    };
    if (command === "version") return { stdout: "1.15.1 (smoke fixture)", stderr: "", exitCode: 0 };
    if (command === "help") return { stdout: "smoke fixture", stderr: "", exitCode: 0 };
    if (command === "file") {
      const explicit = params.get("path");
      const byName = params.get("file");
      const rel = explicit ?? (byName ? files.find((file) => path.posix.basename(file, ".md").toLowerCase() === byName.toLowerCase()) : activePath);
      if (!rel || !files.includes(rel)) return { stdout: "", stderr: "Error: No active file. Use file=<name> or path=<path> to specify a file.", exitCode: 0 };
      return { stdout: await fileInfo(rel), stderr: "", exitCode: 0 };
    }
    if (command === "files") {
      const folder = params.get("folder");
      const matched = folder ? files.filter((file) => file.startsWith(`${folder.replace(/\/$/, "")}/`)) : files;
      return { stdout: `${matched.join("\n")}\n`, stderr: "", exitCode: 0 };
    }
    if (command === "folders") {
      const folders = new Set<string>();
      for (const file of files) {
        const dir = path.posix.dirname(file);
        if (dir !== ".") folders.add(dir);
      }
      return { stdout: `${[...folders].sort().join("\n")}\n`, stderr: "", exitCode: 0 };
    }
    if (command === "search") {
      const query = (params.get("query") ?? "").toLowerCase();
      const matched: string[] = [];
      for (const file of files) {
        const content = (await read(file)).toLowerCase();
        if (file.toLowerCase().includes(query) || content.includes(query)) matched.push(file);
      }
      return { stdout: JSON.stringify(matched), stderr: "", exitCode: 0 };
    }
    if (command === "search:context") {
      const query = (params.get("query") ?? "").toLowerCase();
      const groups: Array<{ file: string; matches: Array<{ line: number; text: string }> }> = [];
      for (const file of files) {
        const lines = (await read(file)).split(/\r?\n/);
        const matches = lines.map((text, index) => ({ line: index + 1, text })).filter((item) => item.text.toLowerCase().includes(query));
        if (matches.length > 0) groups.push({ file, matches });
      }
      return { stdout: JSON.stringify(groups), stderr: "", exitCode: 0 };
    }
    if (command === "aliases") return { stdout: JSON.stringify({ aliases: [] }), stderr: "", exitCode: 0 };
    if (command === "tags") return { stdout: JSON.stringify({ tags: [] }), stderr: "", exitCode: 0 };
    if (command === "properties") return { stdout: JSON.stringify([]), stderr: "", exitCode: 0 };
    if (command === "recents") {
      // Include a file: absolute entry to exercise the redaction/filter rail.
      return { stdout: `${activePath}\nfile:C:/Users/smoke/Secret.md\nProjects/Other.md\n`, stderr: "", exitCode: 0 };
    }
    if (command === "read") {
      const rel = params.get("path") ?? "";
      if (!files.includes(rel)) return { stdout: "", stderr: "not found", exitCode: 1 };
      return { stdout: await read(rel), stderr: "", exitCode: 0 };
    }
    if (command === "outline") {
      const rel = params.get("path") ?? "";
      const lines = (await read(rel)).split(/\r?\n/);
      const headings = lines.map((text, index) => {
        const match = /^(#{1,6})\s+(.+)$/.exec(text);
        return match ? { text: match[2], level: match[1]?.length ?? 1, line: index + 1 } : undefined;
      }).filter(Boolean);
      return { stdout: JSON.stringify({ headings }), stderr: "", exitCode: 0 };
    }
    if (command === "links" || command === "backlinks") return { stdout: JSON.stringify([]), stderr: "", exitCode: 0 };
    return { stdout: "{}", stderr: "", exitCode: 0 };
  };
}

async function seedTempVault(root: string): Promise<void> {
  await mkdir(path.join(root, "Projects"), { recursive: true });
  await writeFile(path.join(root, "Projects", "Active Note.md"), "# Active Note\n\n## Context\nCurrently open context marker: smoke-active-marker.\n", "utf8");
  await writeFile(path.join(root, "Projects", "Other.md"), "# Other\n\n## Notes\nUnrelated note.\n", "utf8");
}

function assertNoLeak(value: unknown, vaultRoot: string): void {
  const text = JSON.stringify(value);
  expect(text).not.toContain(vaultRoot);
  expect(text).not.toContain(vaultRoot.replace(/\\/g, "/"));
  expect(text).not.toMatch(/file:[A-Za-z]:[\\/]/);
}

describe.skipIf(REAL)("smoke: temporary vault (all 8 tools + active note + session invariants)", () => {
  it("drives every public tool against a temp vault through the real CLI adapter contract", async () => {
    const sessionBefore = { id: process.env.PI_SESSION_ID, file: process.env.PI_SESSION_FILE };
    const base = await mkdtemp(path.join(os.tmpdir(), "pi-obsidian-smoke-"));
    const vaultRoot = path.join(base, "vault");
    try {
      await seedTempVault(vaultRoot);
      const adapter = new ObsidianCliAdapter({ cwd: vaultRoot, runner: makeTempVaultRunner(vaultRoot, ACTIVE_NOTE) });
      const pi = fakePi();
      registerObsidianVault(pi as any, {
        backend: adapter,
        appController: readyAppController as any,
        env: { OBSIDIAN_VAULT_PATH: vaultRoot, OBSIDIAN_AUTO_OPEN: "false" },
        configPath: path.join(base, "obsidian-vault.json"),
      });

      const config = await callTool(pi, "obsidian_config", { operation: "status" });
      expect(config).toMatchObject({ status: "success", operation: "status", configured: true });
      assertNoLeak(config, vaultRoot);

      const recents = await adapter.recents();
      expect(recents.recents.map((item) => item.path)).toEqual([ACTIVE_NOTE, "Projects/Other.md"]);
      assertNoLeak(recents, vaultRoot);

      const retrieve = await callTool(pi, "obsidian_retrieve", { query: "smoke-active-marker active note", mode: "search", budget: "standard" });
      expect(retrieve.activeNote).toEqual({ path: ACTIVE_NOTE, title: "Active Note" });
      expect(retrieve.candidates.map((candidate: any) => candidate.path)).toContain(ACTIVE_NOTE);
      assertNoLeak(retrieve, vaultRoot);

      const note = await callTool(pi, "obsidian_retrieve", { mode: "note", path: ACTIVE_NOTE, budget: "tiny" });
      expect(note).toMatchObject({ status: "success", path: ACTIVE_NOTE });
      assertNoLeak(note, vaultRoot);

      const validateProposed = await callTool(pi, "obsidian_validate", { target: "proposed_content", content: "# Draft\n\nBody\n" });
      expect(validateProposed).toMatchObject({ status: "success", valid: true });
      const validateExisting = await callTool(pi, "obsidian_validate", { target: "existing_note", path: ACTIVE_NOTE, budget: "tiny" });
      expect(validateExisting).toMatchObject({ status: "success", target: "existing_note", path: ACTIVE_NOTE });
      assertNoLeak(validateExisting, vaultRoot);

      const plan = await callTool(pi, "obsidian_plan", { operations: [{ tool: "obsidian_write", operation: "create", path: "Smoke/Plan.md", content: "# Plan\n" }] });
      expect(plan).toMatchObject({ status: "success", valid: true, summary: { previewOnly: true } });
      assertNoLeak(plan, vaultRoot);

      const writePreview = await callTool(pi, "obsidian_write", { operation: "create", path: "Smoke/Plan.md", content: "# Plan\n\nLine one.\n" });
      expect(writePreview).toMatchObject({ status: "preview", committed: false });
      const writeCommit = await callTool(pi, "obsidian_write", { operation: "create", path: "Smoke/Plan.md", content: "# Plan\n\nLine one.\n", dryRun: false }, true);
      expect(writeCommit).toMatchObject({ status: "success", committed: true });
      assertNoLeak([writePreview, writeCommit], vaultRoot);

      const editPreview = await callTool(pi, "obsidian_edit", { operation: "replace_exact_text", path: "Smoke/Plan.md", oldText: "Line one.", newText: "Line two." });
      expect(editPreview).toMatchObject({ status: "preview", committed: false });
      const editCommit = await callTool(pi, "obsidian_edit", { operation: "replace_exact_text", path: "Smoke/Plan.md", oldText: "Line one.", newText: "Line two.", dryRun: false }, true);
      expect(editCommit).toMatchObject({ status: "success", committed: true });
      expect(await readFile(path.join(vaultRoot, "Smoke", "Plan.md"), "utf8")).toContain("Line two.");
      assertNoLeak([editPreview, editCommit], vaultRoot);

      await callTool(pi, "obsidian_write", { operation: "create_folder", path: "Smoke/Archive", dryRun: false }, true);
      const managePreview = await callTool(pi, "obsidian_manage", { operation: "move_note", fromPath: "Smoke/Plan.md", toPath: "Smoke/Archive/Plan.md" });
      expect(managePreview).toMatchObject({ status: "preview", committed: false });
      const manageCommit = await callTool(pi, "obsidian_manage", { operation: "move_note", fromPath: "Smoke/Plan.md", toPath: "Smoke/Archive/Plan.md", dryRun: false }, true);
      expect(manageCommit).toMatchObject({ status: "success", committed: true });
      assertNoLeak([managePreview, manageCommit], vaultRoot);

      const destroyPreview = await callTool(pi, "obsidian_destroy", { operation: "delete_note", path: "Smoke/Archive/Plan.md" });
      expect(destroyPreview).toMatchObject({ status: "preview", committed: false });
      const destroyCommit = await callTool(pi, "obsidian_destroy", { operation: "delete_note", path: "Smoke/Archive/Plan.md", dryRun: false }, true);
      expect(destroyCommit).toMatchObject({ status: "success", committed: true });
      assertNoLeak([destroyPreview, destroyCommit], vaultRoot);

      expect(process.env.PI_SESSION_ID).toBe(sessionBefore.id);
      expect(process.env.PI_SESSION_FILE).toBe(sessionBefore.file);
      process.stdout.write(`SMOKE_TEMP_OK tools=${pi.tools.size} commands=${pi.commands.size} activeNote=${ACTIVE_NOTE} sessionUnchanged=${process.env.PI_SESSION_ID === sessionBefore.id}\n`);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!REAL)("smoke: real vault (opt-in, read-only + dryRun only)", () => {
  it("reads real Obsidian CLI data, observes activeNote, and never mutates the vault", async () => {
    const sessionBefore = { id: process.env.PI_SESSION_ID, file: process.env.PI_SESSION_FILE };
    const envVault = process.env.OBSIDIAN_SMOKE_VAULT?.trim() || process.env.OBSIDIAN_VAULT_PATH?.trim();
    const vaultSource = envVault ? "env-override" : "auto-detected";
    const config = await loadConfig({ env: { ...process.env, ...(envVault ? { OBSIDIAN_VAULT_PATH: envVault } : {}) }, configPath: path.join(os.tmpdir(), "pi-obsidian-smoke-missing.json") });
    const vaultRoot = config.vaultRoot;
    expect(vaultRoot, "set OBSIDIAN_SMOKE_VAULT or enable Obsidian Desktop auto-detect").toBeTruthy();
    const root = vaultRoot!;

    const adapter = new ObsidianCliAdapter({ cwd: root, cliPath: config.cliPath, timeoutMs: config.cliTimeoutMs });
    const health = await adapter.checkHealth();
    expect(health.available, `Obsidian CLI health failed: ${health.errors.join("; ")}`).toBe(true);

    const pi = fakePi();
    registerObsidianVault(pi as any, {
      backend: adapter,
      appController: readyAppController as any,
      env: { ...process.env, OBSIDIAN_VAULT_PATH: root, OBSIDIAN_AUTO_OPEN: "false" },
      configPath: path.join(os.tmpdir(), "pi-obsidian-smoke-missing.json"),
    });

    const active = await adapter.file({}).catch(() => undefined);
    const activePath = active?.path && active.path.endsWith(".md") ? active.path : undefined;
    const activeFile = activePath ? path.join(root, ...activePath.split("/")) : undefined;
    const activeBefore = activeFile ? await readFile(activeFile, "utf8") : undefined;

    const status = await callTool(pi, "obsidian_config", { operation: "status" });
    expect(status).toMatchObject({ status: "success", configured: true });
    assertNoLeak(status, root);

    const query = process.env.OBSIDIAN_SMOKE_QUERY?.trim() || active?.name || "project";
    const retrieve = await callTool(pi, "obsidian_retrieve", { query, mode: "search", budget: "tiny" });
    expect(retrieve.mode).toBe("search");
    assertNoLeak(retrieve, root);
    if (activePath) expect(retrieve.activeNote?.path).toBe(activePath);

    const notePath = process.env.OBSIDIAN_SMOKE_NOTE?.trim() || activePath || retrieve.candidates.find((c: any) => c.selectedRef?.path)?.selectedRef?.path;
    expect(notePath, "provide OBSIDIAN_SMOKE_NOTE or have an active note / retrievable note").toBeTruthy();
    const noteFile = path.join(root, ...notePath!.split("/"));
    const noteBefore = await readFile(noteFile, "utf8");
    const noteStatBefore = await stat(noteFile);

    const note = await callTool(pi, "obsidian_retrieve", { mode: "note", path: notePath, budget: "tiny" });
    expect(note).toMatchObject({ status: "success", path: notePath });
    assertNoLeak(note, root);

    const validateExisting = await callTool(pi, "obsidian_validate", { target: "existing_note", path: notePath, budget: "tiny" });
    expect(validateExisting).toMatchObject({ status: "success", target: "existing_note", path: notePath });
    const validateProposed = await callTool(pi, "obsidian_validate", { target: "proposed_content", content: "# Real vault smoke\n\nBody\n" });
    expect(validateProposed).toMatchObject({ status: "success", valid: true });
    assertNoLeak([validateExisting, validateProposed], root);

    const previewPath = `_pi_smoke_preview/Smoke ${Date.now()}.md`;
    const plan = await callTool(pi, "obsidian_plan", { operations: [{ tool: "obsidian_write", operation: "create", path: previewPath, content: "# Smoke\n" }] });
    expect(plan).toMatchObject({ status: "success", valid: true, summary: { previewOnly: true } });
    assertNoLeak(plan, root);

    const writePreview = await callTool(pi, "obsidian_write", { operation: "create", path: previewPath, content: "# Smoke\n", dryRun: true });
    expect(writePreview).toMatchObject({ status: "preview", dryRun: true, committed: false });
    assertNoLeak(writePreview, root);
    await expect(stat(path.join(root, ...previewPath.split("/")))).rejects.toThrow();

    const editPreview = await callTool(pi, "obsidian_edit", { operation: "replace_exact_text", path: notePath, oldText: "__PI_SMOKE_NONEXISTENT_TEXT__", newText: "x", dryRun: true });
    expect(editPreview.committed).toBe(false);
    assertNoLeak(editPreview, root);

    const managePreview = await callTool(pi, "obsidian_manage", { operation: "move_note", fromPath: notePath, toPath: `_pi_smoke_preview/Moved ${Date.now()}.md`, dryRun: true });
    expect(managePreview.committed).toBe(false);
    assertNoLeak(managePreview, root);

    const destroyPreview = await callTool(pi, "obsidian_destroy", { operation: "delete_note", path: notePath, dryRun: true });
    expect(destroyPreview).toMatchObject({ status: "preview", dryRun: true, committed: false });
    assertNoLeak(destroyPreview, root);

    expect(await readFile(noteFile, "utf8")).toBe(noteBefore);
    expect((await stat(noteFile)).mtimeMs).toBe(noteStatBefore.mtimeMs);
    if (activeFile && activeBefore !== undefined) expect(await readFile(activeFile, "utf8")).toBe(activeBefore);
    expect(process.env.PI_SESSION_ID).toBe(sessionBefore.id);
    expect(process.env.PI_SESSION_FILE).toBe(sessionBefore.file);

    process.stdout.write(`SMOKE_REAL_OK vault=${vaultSource} activeNote=${activePath ?? "(none)"} note=${notePath} query=${JSON.stringify(query)} cli=${health.version ?? "unknown"} sessionUnchanged=${process.env.PI_SESSION_ID === sessionBefore.id}\n`);
  });
});
