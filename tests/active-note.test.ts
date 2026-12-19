import { describe, expect, it } from "vitest";
import { ObsidianCliAdapter, type CommandRunner } from "../src/obsidian-cli.js";
import { obsidianRetrieve } from "../src/retrieval-engine.js";
import { FakeObsidianCliBackend } from "./fake-obsidian-cli.js";

function backendWithActive(activePath: string, activeName = "Active Note"): FakeObsidianCliBackend {
  const backend = new FakeObsidianCliBackend();
  backend.addNote({ path: activePath, title: activeName, content: "# Active Note\nCurrently open context." });
  backend.addNote({ path: "Projects/Other.md", title: "Other Note", content: "# Other Note\nUnrelated." });
  const originalFile = backend.file.bind(backend);
  backend.file = async (input) => {
    if (!input.path && !input.file) return { path: activePath, name: activeName, extension: ".md", size: 42 };
    return originalFile(input);
  };
  return backend;
}

describe("active note context", () => {
  it("reports the active note from the CLI in retrieve output and seeds it as a candidate", async () => {
    const backend = backendWithActive("Projects/Active Note.md");
    const result = await obsidianRetrieve(backend, { query: "active note", mode: "search", budget: "standard" });

    expect(result.activeNote).toEqual({ path: "Projects/Active Note.md", title: "Active Note" });
    expect(result.candidates.map((candidate) => candidate.path)).toContain("Projects/Active Note.md");
    expect(result.budget.usedChars).toBeLessThanOrEqual(result.budget.maxChars);
  });

  it("ignores an unsafe active-note path instead of leaking it", async () => {
    const backend = backendWithActive("Projects/Active Note.md");
    backend.file = async () => ({ path: "file:C:/Users/me/Secret.md", name: "Secret", extension: ".md" });
    const result = await obsidianRetrieve(backend, { query: "secret", mode: "search", budget: "tiny" });

    expect(result.activeNote).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("C:/Users/me");
  });

  it("queries the active file through the Obsidian CLI when file/path are omitted", async () => {
    const calls: string[][] = [];
    const runner: CommandRunner = async (_command, args) => {
      calls.push(args);
      return { stdout: "path\tReading/Current.md\nname\tCurrent\nextension\tmd\nsize\t12\n", stderr: "", exitCode: 0 };
    };
    const adapter = new ObsidianCliAdapter({ runner, cwd: "/vault" });
    const info = await adapter.file({});

    expect(calls[0]).toEqual(["file", "format=json"]);
    expect(info).toMatchObject({ path: "Reading/Current.md", name: "Current", size: 12 });
  });
});
