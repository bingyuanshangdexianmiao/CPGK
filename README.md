# Cat‘s Party Games Kit

面向 Foundry VTT v14 的派对小游戏模组，模块 ID 为 `CPGK`。当前版本仅提供骨架：启用后不会添加按钮、弹窗或修改世界数据，不依赖特定规则系统。

## 本地启用

在 Foundry 用户数据的 `Data/modules` 下运行 `git clone https://github.com/bingyuanshangdexianmiao/CPGK.git CPGK`。已有此开发目录时无需克隆。重启 Foundry，在世界的「管理模组」中勾选 **Cat‘s Party Games Kit** 并保存。此版本不提供清单 URL 一键安装。

## 新增一个小游戏

1. 在 `scripts/features/<游戏名>/index.mjs` 编写独立功能。规则计算与 Foundry UI 分开，以便单独测试。
2. 导出一个对象，可选实现 `init()`（注册设置和事件）及 `ready()`（访问就绪的世界数据）。这两个方法不会被框架等待，请在功能内部处理异步结果与异常。
3. 在 `scripts/features/index.mjs` 导入对象并放入 `features` 数组。数组顺序即调用顺序；入口 `scripts/main.mjs` 和公共生命周期无需修改。
4. 在 `tests/` 添加测试，运行 `node --test`（推荐 Node.js 22+）。模组本身无需安装 npm 依赖或构建。
