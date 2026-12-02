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

function button(text, run, className = '') {
  const el = element('button', text, className);
  el.type = 'button';
  el.addEventListener('click', async () => {
    el.disabled = true;
    try { await run(); } catch (error) { report(error); }
    finally { el.disabled = false; }
  });
  return el;
}

function navButton(title, state, run, current, extra = '') {
  const el = button('', run, `cpgk-nav-button ${extra}`);
  el.append(element('span', title, 'cpgk-nav-title'));
  if (state) el.append(element('span', state, 'cpgk-nav-state'));
  if (current) el.setAttribute('aria-current', 'page');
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
      position: {width: 790, height: 590}
    };

    selected = null;
    managing = false;

    async _renderHTML() {
      const enabled = games.filter(g => isEnabled(g.id));
      const current = games.find(g => g.id === this.selected);
      this.selected = current?.id ?? null;
      if (!game.user.isGM) this.managing = false;

      const root = element('div', undefined, 'cpgk-layout');
      const sidebar = element('aside', undefined, 'cpgk-sidebar');
      const brand = element('div', undefined, 'cpgk-brand');
      const brandCopy = element('div', undefined, 'cpgk-brand-copy');
      brandCopy.append(element('strong', 'Cat’s Party Games Kit'), element('span', '派对小游戏'));
      brand.append(brandCopy);
      sidebar.append(brand);

      const nav = element('nav', undefined, 'cpgk-navigation');
      nav.setAttribute('aria-label', '派对游戏导航');
      const destinations = element('div', undefined, 'cpgk-nav-group');
      destinations.append(element('span', '总览', 'cpgk-nav-caption'));
      destinations.append(navButton('游戏大厅', '', () => {
        this.selected = null;
        this.managing = false;
        return this.render();
      }, !this.managing && !current, 'cpgk-nav-home'));
      if (game.user.isGM) destinations.append(navButton('世界设置', '', () => {
        this.selected = null;
        this.managing = true;
        return this.render();
      }, this.managing, 'cpgk-nav-settings'));
      nav.append(destinations);

      const gameGroup = element('div', undefined, 'cpgk-nav-group');
      gameGroup.append(element('span', '小游戏', 'cpgk-nav-caption'));
      for (const entry of games) {
        const available = entry.isAvailable?.() !== false;
        const active = isEnabled(entry.id);
        const state = !available ? '缺少依赖' : active ? '已开放' : '未开放';
        const tab = navButton(entry.title, state, () => {
          this.selected = entry.id;
          this.managing = false;
          return this.render();
        }, !this.managing && current?.id === entry.id, 'cpgk-nav-game');
        if (!active || !available) tab.classList.add('is-inactive');
        gameGroup.append(tab);
      }
      nav.append(gameGroup);
      sidebar.append(nav);

      const detail = element('main', undefined, 'cpgk-page');
      if (this.managing) {
        detail.classList.add('cpgk-management-page');
        const header = element('header', undefined, 'cpgk-page-header');
        header.append(element('p', '本世界', 'cpgk-eyebrow'), element('h1', '开放哪些游戏？'),
          element('p', '开关只影响当前世界。玩家可以浏览未开放游戏的规则，但不能自行启动。'));
        detail.append(header);
        const list = element('div', undefined, 'cpgk-setting-list');
        for (const entry of games) {
          const available = entry.isAvailable?.() !== false;
          const label = element('label', undefined, 'cpgk-setting-row');
          const copy = element('span', undefined, 'cpgk-setting-copy');
          copy.append(element('strong', entry.title), element('span',
            available ? entry.description : '需要先安装并启用依赖模组。', 'cpgk-setting-description'));
          const checkbox = element('input');
          checkbox.type = 'checkbox';
          checkbox.checked = isEnabled(entry.id);
          checkbox.disabled = !available;
          checkbox.setAttribute('aria-label', `开放${entry.title}`);
          checkbox.addEventListener('change', async () => {
            checkbox.disabled = true;
            try { if (game.user.isGM) await setEnabled(entry.id, checkbox.checked); }
            catch (error) { report(error); }
            finally { checkbox.checked = isEnabled(entry.id); checkbox.disabled = !available; await refreshPanel(); }
          });
          label.append(copy, checkbox);
          list.append(label);
        }
        detail.append(list);
      } else if (current) {
        detail.classList.add('cpgk-game-page');
        const available = current.isAvailable?.() !== false;
        const active = isEnabled(current.id);
        const header = element('header', undefined, 'cpgk-page-header');
        header.append(element('p', '玩法与开局', 'cpgk-eyebrow'), element('h1', current.title),
          element('p', current.description));
        const state = element('span', !available ? '缺少依赖模组' : active ? '本世界已开放' : '本世界未开放',
          `cpgk-status-pill ${!available || !active ? 'is-muted' : 'is-open'}`);
        header.append(state);
        detail.append(header);
        const launchGame = async () => {
          if (active && game.user.isGM) await start(current.id);
        };
        if (!active || !available) {
          const note = element('div', undefined, 'cpgk-callout');
          note.append(element('strong', !available ? '需要依赖模组' : '游戏尚未开放'),
            element('span', !available ? '请先安装并启用所需模组。' : '请 GM 在「世界设置」中开放此游戏。'));
          detail.append(note);
        }
        if (active && available && current.renderPanel) {
          const extra = element('section', undefined, 'cpgk-game-content');
          try { current.renderPanel(extra, {isEnabled: () => isEnabled(current.id), start: launchGame}); }
          catch (error) { extra.textContent = '游戏详情暂时无法显示。'; report(error); }
          detail.append(extra);
        }
        const actions = element('div', undefined, 'cpgk-page-actions');
        const launch = button(game.user.isGM ? '启动游戏' : '等待主持人开局', launchGame, 'cpgk-primary-button');
        launch.disabled = !game.user.isGM || !active || !available;
        actions.append(launch);
        if (!game.user.isGM) actions.append(element('span', '由 GM 选择参赛玩家并开始。', 'cpgk-action-hint'));
        detail.append(actions);
      } else {
        detail.classList.add('cpgk-home-page');
        const header = element('header', undefined, 'cpgk-home-header');
        header.append(element('p', '游戏大厅', 'cpgk-eyebrow'), element('h1', '选择一款小游戏'),
          element('p', 'GM 可以从游戏页开局；其他玩家选择游戏查看玩法并加入对局。'));
        detail.append(header);
        if (enabled.length) {
          const section = element('section', undefined, 'cpgk-quick-list');
          section.append(element('h2', `本世界已开放 · ${enabled.length} 款`));
          const list = element('div', undefined, 'cpgk-quick-grid');
          for (const entry of enabled) {
            const card = button('', () => {
              this.selected = entry.id;
              this.managing = false;
              return this.render();
            }, 'cpgk-quick-card');
            card.append(element('strong', entry.title), element('span', entry.description));
            list.append(card);
          }
          section.append(list);
          detail.append(section);
        } else {
          const empty = element('div', undefined, 'cpgk-callout');
          empty.append(element('strong', '暂时没有开放的游戏'), element('span', game.user.isGM
            ? '到「世界设置」中选择要开放的小游戏。' : '请联系 GM 开放本世界的小游戏。'));
          detail.append(empty);
        }
        if (game.user.isGM) detail.append(element('p', 'GM 可在左侧「世界设置」中调整本世界开放的游戏。', 'cpgk-footer-note'));
      }
      root.append(sidebar, detail);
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

