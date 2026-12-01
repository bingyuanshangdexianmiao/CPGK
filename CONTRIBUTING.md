# 两个 worktree，一条集成线

Worktree 隔离的是硬盘上的文件与暂存区，不是合并历史。Astra 和 Luna 都可以完整运行工程，但不要在同一任务中各自重写公共入口。以下约定不用两个 Agent 在线互锁。

| 区域 | 谁改 |
| --- | --- |
| `scripts/features/<id>/`、`tests/<id>-*.test.mjs`、`docs/games/<id>.md` | 游戏负责人。不同游戏使用不同 id；玩法和变更记录写到自己的文件。 |
| 游戏注册表 `scripts/features/index.mjs`、根 README、`module.json`、公共 UI/API 和 CI | 每批只指定一个集成人，默认 Astra。其他贡献者在 PR 写清注册对象、显示名和说明链接；集成人将待注册游戏接入并验证后再交付。禁止整文件选 ours/theirs。 |
| 集成验证 | 只在各自工作树或新的临时集成工作树执行；不在共享 FVTT 模组目录试合并或清理。 |

## 日常流程

1. 开始新任务时先 `git status -sb`、`git fetch origin`。干净且没有未合入工作的个人分支可 `git merge --ff-only origin/main`；若不能快进，先检查分叉，不要 reset 或强推。也可从最新 `origin/main` 为新任务建短期 `feat/<agent>-<topic>` 分支，保留旧提交。
2. 开发过程中提交自己的范围；`git merge-tree --write-tree --name-only origin/main HEAD` 预演三方合并，不修改工作区或分支。退出 1 表示冲突。比较的是已提交内容，不能替代检查未提交修改。
3. 打开以 `main` 为目标的小 PR。集成人一次处理一个，合入后下一位同步新基线再验证。测试通过且 Git 能合并，并不代表业务接入已经正确：确认导出满足 [GAME-API](docs/GAME-API.md) 并实际出现在面板。
4. 若两条旧分支已冲突，可从最新 `origin/main` 建临时集成分支，在那里 `git merge --no-commit origin/agent/luna`，人工整合两个入口和说明、检查差异并测试，最后以新 PR 提交。不要改 Luna 的分支、重写历史或用 `git pull --rebase` 处理尚未核实的本地撤销提交。

## CI 与发布

- 推送 `agent/**`、`feat/**`、`fix/**` 会检查当前分支是否能合入最新 `main`；PR 在 GitHub 提供的模拟合并提交上运行测试。GitHub 不会为存在文本冲突的 PR 运行 `pull_request` 工作流，此时看 PR 的冲突提示，或使用上述本地预演。
- CI 检查 JS 语法、运行 `node --test` 并构建运行包。本地 Node 22+、Python 3 即可复现，不需要 npm 安装或运行 Foundry。真实多客户端游戏验收仍需人工。
- 发布人先通过 PR 更新版本并合入 `main`。从已核实且已合入的提交创建匹配 `module.json` 的 `vX.Y.Z` 标签并推送**该标签**；分支 push 和 PR 不发布。产物是供 Foundry 使用的 ZIP（根含清单）以及独立发布清单。无需自定义仓库密钥。
