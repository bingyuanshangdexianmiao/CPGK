# 后续小游戏 TODO

依序实现，并在每个游戏完成后单独创建 PR。PR 按路线图顺序堆叠：后一个 PR 以紧邻的前一个游戏分支为 base。请先合并前序 PR，再合并下一项。

- [x] 中国象棋 — 九路十行棋盘、基本合法走子、将军/将死/困毙、GM 可参赛。
- [x] 围棋 — 9/13/19 路、提子、简单劫争、停着、认输、双方确认死子和简化数子。
- [x] 海战棋 — 秘密舰队部署、玩家专属视图、轮流攻击、命中/脱靶与胜负。
- [x] 国际象棋 — 合法走子、王车易位、吃过路兵、升变、将死/逼和及常见和棋规则。

## PR 顺序

创建 PR 后在对应条目加入链接。堆叠 PR 必须按此顺序合并，后续 PR 的差异会在合并前收敛到 main。

1. 中国象棋：[PR #17](https://github.com/bingyuanshangdexianmiao/CPGK/pull/17)
2. 围棋：[PR #18](https://github.com/bingyuanshangdexianmiao/CPGK/pull/18)（base：中国象棋 PR）
3. 海战棋：[PR #19](https://github.com/bingyuanshangdexianmiao/CPGK/pull/19)（base：围棋 PR）
4. 国际象棋：PR 已创建（base：海战棋 PR）
