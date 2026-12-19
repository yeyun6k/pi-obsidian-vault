import { describe, expect, it } from "vitest";
import { obsidianRetrieve } from "../src/retrieval-engine.js";
import { FakeObsidianCliBackend } from "./fake-obsidian-cli.js";

describe("CJK query retrieval", () => {
  it("ranks relevant Chinese notes instead of collapsing to zero-score no_match", async () => {
    const backend = new FakeObsidianCliBackend();
    backend.addNote({ path: "数据/报表蒸馏-方法论.md", title: "报表蒸馏-方法论", content: "# 报表蒸馏方法论\n报表蒸馏的步骤与约束。" });
    backend.addNote({ path: "数据/报表蒸馏-草稿.md", title: "报表蒸馏-草稿", content: "# 报表蒸馏草稿\n草稿内容。" });
    backend.addNote({ path: "生活/随手笔记.md", title: "随手笔记", content: "# 随手笔记\n无关内容。" });

    const result = await obsidianRetrieve(backend, { query: "报表蒸馏", mode: "search", budget: "standard" });

    const topPath = result.candidates[0]?.path;
    expect(["数据/报表蒸馏-方法论.md", "数据/报表蒸馏-草稿.md"]).toContain(topPath);
    expect(result.candidates[0]?.score).toBeGreaterThan(0);
    expect(result.candidates[0]?.evidenceQuality).toBe("strong");
    expect(result.agentGuidance.resultState).not.toBe("no_match");
    expect(result.agentGuidance.bestMatch?.path).toBe(topPath);
  });
});
