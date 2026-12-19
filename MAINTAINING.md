# MAINTAINING.md — 给未来 AI 维护会话的手册

本仓库是 `pi-obsidian-vault` 的社区 fork（上游：`https://github.com/itscool2b/pi-obsidian-vault`，基线 commit `23ddf80` / 0.2.3）。目标：**在不放宽 `SECURITY.md` 安全模型的前提下，由 AI 持续维护兼容性、修 bug、做小步安全增强**。用户负责决策与验收。

## 0. 先读什么

1. `SECURITY.md` — 安全模型与红线（不可协商）。
2. `README.md` 的 **Fork differences** — 本 fork 相对上游的行为差异。
3. `docs/FORK_CHANGES.md` — 可复现的 diff 与真实环境审计结论。
4. `docs/UPSTREAM.md` — 上游同步流程。
5. `CHANGELOG.md` / `RELEASE.md` — 版本策略与发布门禁。

## 1. 身份、版本与远端

- 包名仍为 `pi-obsidian-vault`（上游 npm 名已占用；**本 fork 不发布 npm**，除非用户明确批准改名/scope 并再次确认发布）。
- 版本策略：`<x.y.z>-fork.N`，当前 `0.3.0-fork.1`。不得复用/冒充上游版本号。
- 远端：`upstream` = 上游仓库；`origin` = 待用户提供 GitHub 用户名/仓库名后添加（仓库文档目前用 `YOUR_GITHUB_USER` 占位符，推送前统一替换 `package.json` repository/homepage/bugs、README、SECURITY、RELEASE、`.github/ISSUE_TEMPLATE/config.yml` 等）。
- 保留上游 git 历史、作者署名（含 PR #1 作者 Eugen Schmalz 的 commit 作者信息）、`LICENSE`（MIT）。
- 公共分支（`main` 等）**不 force-push**。改动走分支/PR。
- 本地 git 身份已配置为仓库级 `Kris <kris@local>`（与用户其他仓库一致；如需改由用户决定）。

## 2. 快速验证命令（改完必跑）

```bash
npm ci
npm run check        # tsc --noEmit + vitest run（当前基线约 83 files / 340 tests；Windows 非特权下 8 skipped）
npm run smoke        # 临时 vault 冒烟：8 工具 + activeNote + 脱敏 + 会话不变量
npm run pack:check   # npm pack --dry-run 内容断言（scripts/verify-pack.mjs）
npm pack --dry-run   # 人工查看包内容
```

真 vault 冒烟（opt-in，只读 + dryRun，绝不提交；用户明确要求时才跑）：

```bash
OBSIDIAN_SMOKE_REAL=1 OBSIDIAN_SMOKE_VAULT="C:/K_Vault/Cv" OBSIDIAN_SMOKE_QUERY=报表 npm run smoke
```

Windows 上 `npm run check` 的 6 个 symlink 测试因本机无 Developer Mode/管理员权限返回 EPERM，由 `tests/symlink-support.ts` 显式 skip；Ubuntu CI 会完整运行它们。不要把 skip 改成假通过，也不要删掉 Linux 侧覆盖。

## 3. 架构地图（改哪里）

| 模块 | 文件 | 职责/注意点 |
| --- | --- | --- |
| 扩展入口、8 个工具、2 个 slash 命令 | `src/index.ts` | Pi `registerTool` / `registerCommand`；**人机审批流程**（`requestMutationApproval` / `requestDestructionApproval`，`Auto-write this session` 与 `Auto-destroy this session` 分离）在此；改审批必须配测试 |
| Pi SDK 导入 | `src/index.ts`、`package.json` | 使用 `@earendil-works/pi-ai` 与 `@earendil-works/pi-coding-agent`；`typebox` 为 host-provided peer |
| Obsidian CLI 适配器 | `src/obsidian-cli.ts` | 唯一允许 `spawn` 的文件；`READ_ONLY_COMMANDS` 白名单；`shell:false`；解析器对 JSON/TSV/纯文本容错；`file` 无 path 参数 = 当前活动笔记；`recents`/`files` 输出经 `safeMarkdownPath` 过滤 |
| 路径安全 | `src/path-safety.ts` | 拒绝绝对路径、`..`、隐藏路径、`.obsidian`、通配/批量、非 `.md`、URI scheme（`file:`）与 Windows drive 前缀（`C:`）；**改动必须极小 + 测试** |
| 目标锁 | `src/target-lock.ts` | 进程内串行化同一目标；不得删/弱化 |
| 检索 | `src/retrieval-engine.ts`、`candidate-collector.ts`、`metadata-enricher.ts`、`ranker.ts`、`agent-guidance.ts`、`context-packer.ts`、`note-inspection.ts`、`relationship-engine.ts` | 只读、候选优先、预算化；`activeNote` 在 `retrieval-engine.ts` 检测并挂到输出（`withActiveNote`），仅 search/project/graph/context 路径查询；不合格路径丢弃 |
| 校验/计划 | `src/validation-engine.ts`、`note-validation.ts`、`plan-engine.ts` | 只读；plan 永不执行 |
| 写/编辑/管理/销毁引擎 | `src/write-engine.ts`、`edit-engine.ts`、`manage-engine.ts`、`destroy-engine.ts`、`vault-*.ts`、各 `*-editor.ts` | 本地文件系统操作；保持 no-overwrite、提交前重新校验包含关系、copy 字节保持、trash 可恢复、destroy 仅显式操作 |
| 桌面应用预检/自动打开 | `src/obsidian-app.ts` | 集中式桌面检测/打开；`obsidian-app.ts` 是第二个允许 spawn 的文件（no-shell-network 测试白名单） |
| 自动探测 vault | `src/vault-auto-detect.ts` | 读取 Obsidian Desktop `obsidian.json`，在多个 `open` vault 中选 `ts` 最新；已知可能与用户实际窗口不一致，详见 `docs/FORK_CHANGES.md` |
| 配置 | `src/config.ts` | 唯一普通持久设置 `vaultPath`（`~/.pi/agent/obsidian-vault.json`）；env 仅 dev/test override 与自动打开/超时控制 |
| 测试 | `tests/`（83 个测试文件） | `FakeObsidianCliBackend` + 临时 vault；审批 helper 在 `tests/write-test-utils.ts`；symlink 探测在 `tests/symlink-support.ts` |
| 冒烟 | `scripts/smoke.test.ts`、`vitest.smoke.config.ts` | 临时 vault 默认；真 vault 仅 `OBSIDIAN_SMOKE_REAL=1` |
| 打包校验 | `scripts/verify-pack.mjs` | `files` 白名单与包内容断言 |

## 4. 外部依赖变更时查哪里、怎么改、怎么验

### 4.1 Pi SDK / Extension API 变化（如命名空间、工具参数/ctx.ui 形状）

1. 查本机 Pi 文档与源码：`<pi 安装目录>/docs/extensions.md`、`docs/packages.md`、`dist/core/extensions/loader.js`（当前本机 `C:\Users\Kris\AppData\Roaming\npm\node_modules\@earendil-works\pi-coding-agent`；Pi 1.10.0）。
2. 改 `package.json` 的 `peerDependencies`（host-provided 用 `"*"`，勿放 `dependencies`）与 `devDependencies`，以及 `src/index.ts` 的 import；跑 `npm install` 更新 lockfile。
3. 验证类型：`npm run typecheck`。验证 Pi 真加载（隔离 agent dir + RPC，无需 API key）：
   ```bash
   TMP=$(mktemp -d)
   { printf '%s\n' '{"id":"1","type":"get_commands"}' '{"id":"2","type":"prompt","message":"/obsidian-vault status"}'; sleep 3; } \
     | PI_CODING_AGENT_DIR="$TMP" PI_OFFLINE=1 pi --agent-dir "$TMP" --no-session --no-skills --no-prompt-templates --no-themes --no-context-files --no-extensions -e ./src/index.ts --mode rpc
   rm -rf "$TMP"
   ```
   预期：`get_commands` 返回 `obsidian-vault` / `obsidian`，`/obsidian-vault status` 以 extension command 方式处理并发出 `extension_ui_request` notify。
4. 注意：Pi loader 目前仍把旧 `@mariozechner/*` 映射到新包，但**不要依赖 legacy 别名**；保持 `@earendil-works/*`。
5. `ctx.ui` 审批契约：`select(title, options)` 返回选项字符串；写/编辑/管理选项为 `Yes, write this time` 等（见 `src/index.ts` 常量 `APPROVAL_*`），销毁为 `Yes, destroy` / `No` / `Auto-destroy this session`。改动必须更新 `tests/write-test-utils.ts` 的 approvalContext 并跑全量测试。

### 4.2 Obsidian CLI 变化（本机审计版本 1.15.1，2026-12-19）

1. 先用只读命令看真实输出与退出码：
   ```bash
   obsidian help
   obsidian version
   cd /path/to/vault && obsidian file            # 无 path 参数 = active file（可能输出 "Error: No active file..."）
   obsidian files ext=md limit=5 format=json     # 实测 1.15.1 仍可能返回纯文本
   obsidian recents format=json                 # 实测 1.15.1 返回纯文本，且可能包含 file:C:/...
   ```
   注意 Obsidian CLI 通过 **cwd 或 `vault=<name>`** 选 vault；不要假设 `format=json` 一定生效。
2. 任何新 CLI 命令：必须先确认是只读命令，再加入 `src/obsidian-cli.ts` 的 `READ_ONLY_COMMANDS`；参数必须经 `normalizeVaultRelativePath`/`normalizeVaultFolder`；解析器需兼容 JSON/TSV/纯文本并做 `safeMarkdownPath` 过滤；新增测试覆盖危险输出（绝对路径 / `file:` / 非 md）。
3. 绝不把 CLI 调用暴露成任意命令执行；保持 `spawn(..., { shell:false })`、超时、输出大小上限、`OB...` 仅启动预检白名单。
4. 验证：`npm run check` + 真实 vault opt-in smoke（见上）。真 vault 输出里不得出现 vaultRoot、`file:C:/...`、绝对路径或 CLI 路径。

### 4.3 Obsidian Desktop 自动探测 / 自动打开

- `src/vault-auto-detect.ts` 读 `obsidian.json`（Windows `%APPDATA%/obsidian/obsidian.json`），多个 `open:true` 时选 `ts` 最大者；实测机器上同时有 Newcomer/Cv/Note，自动探测选了无 active note 的 Newcomer，而 Cv 有活动笔记。用户可用 `/obsidian-vault set-vault` 固定。若未来要改选“有活动笔记/最近工作”的 vault，属于行为变更：先写测试、改 `vault-auto-detect.ts`，并确认不放宽安全模型（不改 `.obsidian` 目标限制）。
- `src/obsidian-app.ts` 的检测/启动是该模块唯一职责；不要把桌面启动逻辑挪到别处。

### 4.4 依赖升级（Pi / TypeScript / Vitest / @types/node）

- `npm ci` → `npm run check` → `npm run smoke` → `npm run pack:check`。
- 注意 `npm install` 在 Windows 会拦截部分 install scripts（koffi/protobufjs 等）警告；不影响本仓库测试。
- 本机 Node 26 下 `child_process.spawn*` 直接 spawn `npm.cmd` 会 `EINVAL`（Windows 新行为）；`scripts/verify-pack.mjs` 已改用 `execSync("npm pack --dry-run --json")`，新脚本注意避免直接 spawn `.cmd`。
- 依赖升级 PR 由 Dependabot 每月检查（`.github/dependabot.yml`）；合并前仍以 `npm run check` 红绿为准。

## 5. 改动工作流（建议）

1. 先读相关测试与 `SECURITY.md`；能用小测试复现就先写红测试。
2. 最小实现；安全敏感文件（`path-safety.ts`、`target-lock.ts`、`index.ts` 审批、`obsidian-cli.ts` 白名单/spawn）改动必须极小并带专项测试。
3. `npm run check` → `npm run smoke` →（涉及打包/元数据时）`npm run pack:check`。
4. 更新 `CHANGELOG.md`（fork 段）、必要时 `README.md`/`SECURITY.md`/`RELEASE.md`/`docs/FORK_CHANGES.md`。
5. conventional commit（如 `fix(path-safety): ...`、`feat(retrieval): ...`、`test: ...`、`docs: ...`）；不 force-push；不发布 npm；不创建/改 GitHub 远端除非用户明确确认。

## 6. 红线（禁止）

- 禁止放宽 `SECURITY.md`：无 shell、无网络、无覆盖、读写审批分离、销毁审批独立、输出脱敏、无宽泛扫描/转储、无自动链接重写、无模板/批量/事务执行。
- 禁止在 `src/obsidian-cli.ts` 之外添加 `child_process`/`spawn`/`exec`；禁止 `shell: true`；禁止 `fetch`/network；禁止在检索/校验模块使用 `readdir`/`readFile`/glob（`tests/no-shell-network.test.ts` 会扫描源码）。
- 禁止放宽 `path-safety.ts`（尤其绝对路径、`..`、隐藏、`.obsidian`、通配/批量、`file:`/drive 前缀）；禁止删除 symlink containment 重新校验。
- 禁止让 `dryRun: true` 在 auto-write/auto-destroy 下提交；禁止 Auto-write 授权 `obsidian_destroy`。
- 禁止把真实 vault 写进提交的测试/文档；真 vault 检查只能 opt-in 且只读/`dryRun`。
- 禁止在输出/错误/文档示例中泄露 vaultRoot、绝对本地路径、CLI 路径、密钥、锁 key、shell/network 细节、堆栈。
- 禁止删改上游历史、作者署名、LICENSE；禁止在公共分支 force-push；禁止用上游版本号发布到 npm 或冒充上游仓库 URL。
- 禁止自动执行 `npm publish`、创建 GitHub 仓库、改包名等对外/不可逆动作（先问用户）。

## 7. 当前已知问题 / 待决策（截至 2026-12-19）

- 仓库 URL 仍是占位符 `YOUR_GITHUB_USER`：创建 fork 仓库后需全局替换并补 `origin` remote、跑 git 源安装验证（干净隔离 agent dir 下 `pi install git:github.com/<user>/pi-obsidian-vault`）。
- 上游 PR #1 仍未合并；若上游合并，同步时避免重复。
- 中文查询检索质量：真实 Obsidian CLI 1.15.1 搜索输出缺少结构化信号，`obsidian_retrieve` 对中文 query 可能出现 score 0 / weakOnly；属于既有排序/解析限制，若要修需单独设计测试（未在本次范围）。
- `obsidian_aliases` / `tags` 等无 `path` 参数会走 CLI 的“活动文件/整库”默认行为，需对照 `obsidian help` 实测；本次审计确认 `file` 无 path = active file。
- Windows 非特权环境下 symlink 测试 skip；CI Ubuntu 全跑。若要在本机全跑，需要用户开启 Developer Mode 或提权运行测试（不要静默自动提权）。
- `npm run smoke` 默认使用 `scripts/smoke.test.ts` 的临时 vault + 注入 runner；真实 CLI 路径只在 `OBSIDIAN_SMOKE_REAL=1` 下验证。
- `/reload` 是 TUI 内建命令，RPC 模式下会被当普通 prompt（需 API key）；验证安装生效可用新开隔离 Pi RPC 会话或让用户 TUI 里 `/reload` 后 `/obsidian-vault status`。
