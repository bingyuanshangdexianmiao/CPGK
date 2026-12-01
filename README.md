# Cat‘s Party Games Kit

面向 Foundry VTT v14 的派对小游戏模组，模块 ID 为 `CPGK`。不依赖特定规则系统。

## 主面板

点击场景左侧 Token 工具栏的骰子按钮，或在聊天框输入 `/cpgk`。默认打开「mod介绍」。GM 在「模块管理」中为当前世界分别开启或关闭小游戏；侧栏选择已启用的游戏，点击 **启动游戏**。玩家可查看玩法，不能改设置或代替 GM 开局。「谁是卧底」关闭时暂停收取操作，原聊天记录保留；重新启用后可在原主持标签页继续。

## 谁是卧底

GM 在聊天框输入 `/卧底`，勾选至少三名在线玩家并填写两个不同的提示词。系统随机选一名卧底，每人只收到自己词语的密语，不显示身份。请用不同的 Foundry 用户账号参赛。

- 公开聊天卡显示发言顺序。轮到自己时可打字或通过已有语音发言，点击「我说完了」交棒；GM 也可代为结束当前发言。模组不录音、不接入语音。
- 全员说完后，在同一张卡上选择一名其他存活玩家、确认投票。每人一票，不能改票。收齐后公布各人得票数；最高票唯一则出局，并列则无人出局，进入下一轮。
- 卧底出局时平民胜；卧底存活且仅剩两人时卧底胜。终局揭晓身份和两组词。
- 主持人须保持在线。刷新原标签页可继续；关闭标签页或换浏览器不能接管旧局。玩家中途掉线可用原账号回来投票。若无法继续，GM 再次输入 `/卧底` 可提前结束本局，然后重新开局。

## 你画我猜

此小游戏依赖 [CanvasScribble（随绘幕布）](https://github.com/kagangtuya-star/fvtt-canvas-scribble)，模块 ID 为 `canvas-scribble`。请安装并启用该模组；未启用时「模块管理」会禁用本游戏开关，无法启动。GM 从主面板启动游戏并选择画手，题目会私聊给画手；其他玩家在聊天栏猜词。画手用 CanvasScribble 绘图。语音交流由玩家自行安排，CPGK 不接入语音。

## 本地启用

在 Foundry 用户数据的 `Data/modules` 下运行 `git clone https://github.com/bingyuanshangdexianmiao/CPGK.git CPGK`。已有此开发目录时无需克隆。重启 Foundry，在世界的「管理模组」中勾选 **Cat‘s Party Games Kit** 并保存。此版本不提供清单 URL 一键安装。

## 新增一个小游戏

1. 在 `scripts/features/<游戏名>/index.mjs` 编写独立功能。规则计算与 Foundry UI 分开，以便单独测试。
2. 按[小游戏接入规范](docs/GAME-API.md)提供 `id`、`title`、`description`、`start()`。可选 `renderPanel` 扩展操作页，无需复制开关或启动按钮。
3. 在 `scripts/features/index.mjs` 导入对象并放入 `features` 数组。数组顺序即调用顺序；入口 `scripts/main.mjs` 和公共生命周期无需修改。
4. 在 `tests/` 添加测试，运行 `node --test`（推荐 Node.js 22+）。模组本身无需安装 npm 依赖或构建。

