# 小游戏接入规范 · v0.2

供 Astra、Luna 和后续贡献者共用。接口、行为或测试约定变更时，在同一次提交更新本文和玩家说明。两个开发分支各用自己的 worktree；仅合并注册表中新增的条目，不要用整份旧注册表覆盖其他游戏。

## 最小接入

在 `scripts/features/<id>/index.mjs` 导出游戏对象，并将其加入 `scripts/features/index.mjs` 的 `features` 数组。注册后自动拥有独立的世界开关、侧栏页面和 GM 启动按钮，无需改核心或 UI。规则代码不依赖 Foundry，全局对象只在生命周期或交互回调内访问。

```js
export const example = {
  id: 'example', title: '示例游戏', description: '介绍人数、目标与玩法。',
  isAvailable() { return true; },
  init(ctx) {
    // 每次世界加载仅注册一次监听器。命令启动请调用 ctx.start() 并处理拒绝。
    // 处理发言、投票、网络请求前，每次调用 ctx.isEnabled()，不要缓存布尔值。
  },
  async start() { /* 此处打开游戏自己的创建/主持面板，不要再调用 ctx.start()。 */ },
  renderPanel(container, {isEnabled, start}) { /* 可选：同步追加本游戏的说明与控件。 */ }
};
```

| 成员 | 契约 |
| --- | --- |
| `id`, `title`, `description` | 必填。id 全局唯一，以小写字母开头，仅含小写字母、数字与连字符。已发布的 id 不应重命名，否则世界开关无法沿用。 |
| `isAvailable()` | 可选。返回 `false` 时，游戏默认为关闭、不能启动或被 GM 启用；依赖模组未启用时可用此项阻止开放。 |
| `start()` | 必填。返回值或 Promise 均可；主面板和命令共用同一个启动逻辑。核心先检查当前用户为 GM 且游戏已启用。 |
| `init(ctx)` / `ready()` | 可选同步生命周期。init 即使游戏关闭也会运行，以便重新启用时无需刷新。ready 可访问世界数据。 |
| `ctx.isEnabled()` / `ctx.start()` | 已绑定当前游戏。前者实时读取世界设置，后者返回 Promise 并校验权限、开关。 |
| `onEnabledChange(enabled)` | 可选。设置变化时刷新此游戏的其他界面；不重复注册 Hooks。默认约定为暂停并保留状态，不删除对局。 |
| `renderPanel(container, ctx)` | 可选同步 DOM 扩展。容器每次渲染重新创建，不持有旧节点、不重复挂全局监听器。ctx 含该游戏的 `isEnabled()`、`start()`。通用启动按钮由面板负责。用户文字用 `textContent`，不要作为 HTML 注入。 |

## 状态、权限和测试

- 每个游戏独享 Foundry 世界布尔设置 `CPGK.enabled-<id>`（默认开启）。只让 GM 修改；不要直接改其他游戏的设置。设置不是保密存储，不放词语、角色或票据。
- 除 UI 禁用外，命令、旧卡、队列、消息处理也应校验开关；变更对局前独立验证发送者、轮次与动作。长时间打开的表单提交前应再次检查。已发出的密语和既有聊天记录不会因关闭而删除。
- 网络优化以模组调用 Foundry 文档 API 的次数、更新字段及大小做回归断言；这些值不是 WebSocket 实际字节或端到端延迟。实机对照方法见[多客户端网络验收](network-validation.md)。
- 测试入口：`node --test`。每个游戏提供独立规则测试和至少一个出入 Foundry 边界的流程测试。手工验收：以 GM 和玩家分别打开 `/cpgk`，检查管理权限；停用后试旧卡、聊天快捷命令，再启用验证恢复；用两个游戏时核对开关互不影响。

