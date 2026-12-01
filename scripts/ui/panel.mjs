let panel;

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function report(error) {
  ui.notifications.error(`派对小游戏：${error.message ?? error}`);
}

function button(text, run) {
  const el = element('button', text);
  el.type = 'button';
  el.addEventListener('click', async () => {
    el.disabled = true;
    try { await run(); } catch (error) { report(error); }
    finally { el.disabled = false; }
  });
  return el;
}

/** Refresh an open panel when a world setting changes, without opening a new one. */
export function refreshPanel() {
  if (panel?.rendered) return panel.render().catch(report);
}

/** Resolve the Foundry base class only when the user actually opens the window. */
function createPanel(games, {isEnabled, setEnabled, start}) {
  return new class PartyPanel extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: 'cpgk-party-panel', window: {title: '派对小游戏', icon: 'fa-solid fa-dice', resizable: true},
      position: {width: 640, height: 420}
    };

    selected = null;
    managing = false;

    async _renderHTML() {
      const enabled = games.filter(g => isEnabled(g.id));
      const current = games.find(g => g.id === this.selected);
      this.selected = current?.id ?? null;
      if (!game.user.isGM) this.managing = false;

      const root = element('div', undefined, 'cpgk-layout');
      const nav = element('nav');
      nav.setAttribute('aria-label', '派对游戏导航');
      const intro = button('mod介绍', () => { this.selected = null; this.managing = false; return this.render(); });
      if (!this.managing && !current) intro.setAttribute('aria-current','page');
      nav.append(intro);
      // Keep the two global destinations pinned at the top. Game entries follow.
      const manage = button('模块管理', () => { this.selected = null; this.managing = true; return this.render(); });
      manage.className = 'cpgk-manage';
      if (game.user.isGM) { if (this.managing) manage.setAttribute('aria-current', 'page'); nav.append(manage); }
      for (const entry of games) {
        const tab = button(entry.title, () => {
          this.selected = entry.id;
          this.managing = false;
          return this.render();
        });
        if (!this.managing && current?.id === entry.id) tab.setAttribute('aria-current', 'page');
        if (!isEnabled(entry.id)) tab.classList.add('cpgk-disabled-game');
        nav.append(tab);
      }

      const detail = element('section');
      if (this.managing) {
        detail.append(element('h2', '模块管理'), element('p', '选择本世界启用的小游戏。停用后，游戏将从侧栏隐藏。'));
        for (const entry of games) {
          const label = element('label');
          const checkbox = element('input');
          checkbox.type = 'checkbox';
          checkbox.checked = isEnabled(entry.id);
          const available = entry.isAvailable?.() !== false;
          checkbox.disabled = !available;
          checkbox.addEventListener('change', async () => {
            checkbox.disabled = true;
            try { if (game.user.isGM) await setEnabled(entry.id, checkbox.checked); }
            catch (error) { report(error); }
            finally { checkbox.checked = isEnabled(entry.id); checkbox.disabled = false; await refreshPanel(); }
          });
          label.append(checkbox, element('span', available ? entry.title : `${entry.title}（缺少依赖模组）`));
          detail.append(label);
        }
      } else if (current) {
        const available = current.isAvailable?.() !== false;
        detail.append(element('h2', current.title), element('p', current.description));
        const launchGame = async () => {
          if (!isEnabled(current.id)) return;
          if (game.user.isGM) await start(current.id);
        };
        if (!isEnabled(current.id)) {
          detail.append(element('p', '此小游戏当前未启用。请 GM 在「模块管理」中开启后再开始。'));
        } else if (!available) {
          detail.append(element('p', '此小游戏缺少依赖模组，暂时无法启用或启动。'));
        }
        if (isEnabled(current.id) && available && current.renderPanel) {
          const extra = element('div', undefined, 'cpgk-game-content');
          try { current.renderPanel(extra, {isEnabled: () => isEnabled(current.id), start: launchGame}); }
          catch (error) { extra.textContent = '游戏详情暂时无法显示。'; report(error); }
          detail.append(extra);
        }
        const launch = button('启动游戏', launchGame);
        launch.className = 'cpgk-launch';
        launch.disabled = !game.user.isGM || !isEnabled(current.id) || !available;
        detail.append(launch);
        if (!game.user.isGM) detail.append(element('p', '请等 GM 开局后参与游戏。'));
      } else {
        detail.append(element('h2', 'Cat‘s Party Games Kit'), element('p', '在 Foundry 世界里玩派对小游戏。主持人负责开局，玩家按各游戏的提示参与，不需要切换规则系统。'),
          element('p', `本世界已启用 ${enabled.length} / ${games.length} 个小游戏。`),
          element('p', game.user.isGM ? '在「模块管理」选择要开放的游戏，再从侧栏进入游戏页，点击「启动游戏」。' : '从侧栏选择一个小游戏查看玩法，等待主持人开局。'));
      }
      root.append(nav, detail);
      return root;
    }

    _replaceHTML(result, content) { content.replaceChildren(result); }
  }();
}

export function installPanel(games, api) {
  const open = () => {
    panel ??= createPanel(games, api);
    return panel.render({force: true}).catch(report);
  };
  Hooks.on('getSceneControlButtons', controls => {
    const tools = controls.tokens?.tools;
    if (!tools) return;
    tools.cpgkPartyPanel = {name: 'cpgkPartyPanel', title: '派对小游戏', icon: 'fa-solid fa-dice',
      order: Math.max(0, ...Object.values(tools).map(tool => tool.order ?? 0)) + 1,
      button: true, onChange: open};
  });
  // v14's rich-text composer may send <p>/cpgk</p>. ChatLog.parse strips
  // the paragraph before testing registered commands; the raw chatMessage hook does not.
  const commands = globalThis.CONFIG?.ui?.chat?.CHAT_COMMANDS;
  if (commands) commands.cpgk = {rgx: /^\s*\/cpgk\s*$/i, fn: async () => { await open(); return false; }};
  // Also support chat replacements that forward raw HTML only via chatMessage.
  Hooks.on('chatMessage', (_log, text) => {
    if (!/^\s*(?:\/cpgk|<p>\s*\/cpgk\s*<\/p>)\s*$/i.test(text)) return;
    void open();
    return false;
  });
}

