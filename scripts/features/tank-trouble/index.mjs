import { createLatestStream } from '../../core/realtime-stream.mjs';
import { createMatch, predictTank, setInput, stepMatch, TILE } from './rules.mjs';

const ID = 'tank-trouble';
const QUERY = 'CPGK.tankTrouble.';
const SOCKET = 'module.CPGK';
const MAX_SNAPSHOT_BULLETS = 12;
const COUNTER_MODULUS = 1_000_000;
let enabled = () => false;
let match = null;
let tickHandle = null;
let stateStream = null;
let inputStream = null;
let stateSequence = 0;
let inputSequence = 0;
let fireSequence = 0;
let lastRemoteSequence = -1;
const lastInputSequence = new Map();
const lastFireSequence = new Map();
let ownInput = {};
let inputTimer = null;
let heartbeatHandle = null;
let lastUiKey = null;
let app = null;
const remoteTracks = new Map();
let stateReceivedAt = 0;

const storeKey = () => `CPGK.tank-trouble:${game.world.id}:${game.user.id}`;
const escape = value => foundry.utils.escapeHTML(String(value));
const senderId = sender => typeof sender === 'string' ? sender : sender?.id;
const nextCounter = value => (value + 1) % COUNTER_MODULUS;
const isNewerCounter = (value, previous) => previous === undefined
  ? value > 0
  : (value - previous + COUNTER_MODULUS) % COUNTER_MODULUS > 0
    && (value - previous + COUNTER_MODULUS) % COUNTER_MODULUS < COUNTER_MODULUS / 2;

function stopStreams() {
  stateStream?.close();
  inputStream?.close();
  stateStream = null;
  inputStream = null;
}

function compactSnapshot() {
  const players = match.playerOrder;
  const winner = match.winner ? players.indexOf(match.winner) : -1;
  const tanks = players.map(id => {
    const tank = match.tanks[id];
    const angle = Math.round(((tank.angle % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) * 255 / (Math.PI * 2));
    return [Math.round(tank.x / 2), Math.round(tank.y / 2), angle, tank.alive ? 1 : 0, tank.score];
  });
  const bullets = match.bullets.slice(-MAX_SNAPSHOT_BULLETS).map(bullet => [
    Math.round(bullet.x / 2), Math.round(bullet.y / 2), Math.round(bullet.vx * 2), Math.round(bullet.vy * 2)
  ]);
  return {r: match.id, n: stateSequence++, p: match.phase === 'playing' ? 1 : 0, w: winner, t: tanks, b: bullets};
}

function startStateStream() {
  stateStream?.close();
  stateStream = createLatestStream({
    hz: 15,
    maxBytes: 512,
    connected: () => Boolean(game.socket?.connected),
    send: json => game.socket.emit(SOCKET, json)
  });
}

function publishState() {
  if (!match || !stateStream) return;
  stateStream.offer(compactSnapshot());
  stateStream.flush();
}

function pushBootstrap() {
  if (!match) return;
  for (const id of match.playerOrder) {
    const user = game.users.get(id);
    if (user?.active && user.id !== game.user.id) {
      void user.query(`${QUERY}join`, match, {timeout: 1000}).catch(() => {});
    }
  }
}

function stopLoop() {
  clearInterval(tickHandle);
  tickHandle = null;
  stateStream?.close();
  stateStream = null;
}

function persist() {
  try { sessionStorage.setItem(storeKey(), JSON.stringify(match)); } catch {}
}

function tick() {
  if (!enabled() || !match || match.phase !== 'playing' || !game.user.isGM) {
    stopLoop();
    return;
  }
  match = stepMatch(match, Date.now());
  if (match.tick % 30 === 0) persist();
  publishState();
  if (match.phase === 'finished') {
    sessionStorage.removeItem(storeKey());
    ui.notifications.info(match.winner ? `${match.tanks[match.winner].name} 赢得坦克动荡！` : '坦克动荡结束，平局。');
    publishState();
    stopLoop();
    pushBootstrap();
  }
}

function beginLoop() {
  stopLoop();
  if (!match || match.phase !== 'playing' || !game.user.isGM) return;
  startStateStream();
  publishState();
  tickHandle = setInterval(tick, 1000 / 30);
}

function receiveInput(command, options = {}) {
  const id = senderId(options.sender);
  if (!enabled() || !game.user.isGM || !match || command?.r !== match.id || !id) return false;
  const sender = game.users.get(id);
  if (!sender?.active || !match.tanks[id] || !Number.isInteger(command.n) || command.n < 0 || command.n >= COUNTER_MODULUS
      || !isNewerCounter(command.n, lastInputSequence.get(id))) return false;
  lastInputSequence.set(id, command.n);
  const bits = command.b | 0;
  const input = {
    up: Boolean(bits & 1), down: Boolean(bits & 2), left: Boolean(bits & 4), right: Boolean(bits & 8),
    fire: Number.isInteger(command.f) && command.f >= 0 && command.f < COUNTER_MODULUS
      && isNewerCounter(command.f, lastFireSequence.get(id) ?? 0),
    mode: bits & 32 ? 'mouse' : 'keyboard',
    mouse: bits & 32 && Number.isInteger(command.x) && Number.isInteger(command.y)
      ? {x: command.x / 255 * match.width, y: command.y / 255 * match.height} : null
  };
  if (input.fire) lastFireSequence.set(id, command.f);
  setInput(match, id, input);
  return true;
}

function receiveJoin(data, options = {}) {
  const sender = senderId(options.sender);
  if (!enabled() || !sender) return false;
  if (game.user.isGM) {
    if (data?.join !== true || !match || match.phase !== 'playing') return false;
    const user = game.users.get(sender);
    if (!user?.active) return false;
    if (match.tanks[sender]) {
      lastInputSequence.delete(sender);
      lastFireSequence.delete(sender);
    }
    return match;
  }
  if (sender !== game.users.activeGM?.id || !data?.id || !data?.tanks || !Array.isArray(data.playerOrder)) return false;
  match = data;
  lastRemoteSequence = -1;
  remoteTracks.clear();
  stateReceivedAt = performance.now();
  renderOpenGame();
  ensureInputStream();
  return true;
}

function decodeSnapshot(raw) {
  if (game.user.isGM) return false;
  let packet;
  try { packet = JSON.parse(raw); } catch { return false; }
  if (!match || packet?.r !== match.id || !Number.isSafeInteger(packet.n) || packet.n <= lastRemoteSequence
      || !Array.isArray(packet.t) || packet.t.length !== match.playerOrder.length || !Array.isArray(packet.b)) return false;
  lastRemoteSequence = packet.n;
  const receivedAt = performance.now();
  match.playerOrder.forEach((id, index) => {
    const [x, y, angle, alive, score] = packet.t[index];
    const tank = match.tanks[id];
    if (!tank || ![x, y, angle, alive, score].every(Number.isFinite)) return;
    const next = {x:x*2,y:y*2,angle:angle/255*Math.PI*2,alive:Boolean(alive),score};
    const track = remoteTracks.get(id) ?? [];
    track.push({state:next,at:receivedAt});
    if(track.length>3)track.shift();
    remoteTracks.set(id,track);
    Object.assign(tank,next);
  });
  match.bullets = packet.b.slice(0, MAX_SNAPSHOT_BULLETS).filter(b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite))
    .map(([x, y, vx, vy]) => ({x: x * 2, y: y * 2, vx: vx / 2, vy: vy / 2}));
  match.phase = packet.p ? 'playing' : 'finished';
  match.winner = packet.w >= 0 ? match.playerOrder[packet.w] ?? null : null;
  stateReceivedAt = receivedAt;
  renderOpenGame();
  return true;
}

async function launch() {
  if (!game.user.isGM) throw new Error('只有 GM 可以开始坦克动荡。');
  if (match?.phase === 'playing') throw new Error('当前对局还没有结束。');
  const users = [...game.users].filter(user => user.active);
  if (users.length < 2) throw new Error('至少需要两个在线参赛账号。');
  const form = await foundry.applications.api.DialogV2.prompt({
    window: {title: '坦克动荡 · PvP 开局'},
    content: `<div class="cpgk-dialog-form"><p class="cpgk-dialog-intro">选择 2 至 5 名参赛账号，GM 也可以加入。子弹会在迷宫墙壁间反弹。</p><fieldset><legend>参赛玩家</legend><div class="cpgk-dialog-options">${users.map((user, index) => `<label class="cpgk-check-row"><input type="checkbox" name="players" value="${escape(user.id)}" ${index < 5 ? 'checked' : ''}> <span>${escape(user.name)}${user.isGM ? '（GM）' : ''}</span></label>`).join('')}</div></fieldset></div>`,
    ok: {label: '开始对战', callback: (_event, button) => new FormData(button.form)},
    rejectClose: false
  });
  if (!form || !enabled()) return;
  const players = form.getAll('players').map(id => game.users.get(id)).filter(user => user?.active);
  if (players.length < 2 || players.length > 5) throw new Error('请选择 2 至 5 个在线参赛账号。');
  const id = foundry.utils.randomID(6);
  match = createMatch(players.map(({id, name}) => ({id, name})), id);
  stateSequence = 0;
  inputSequence = 0;
  fireSequence = 0;
  lastInputSequence.clear();
  lastFireSequence.clear();
  persist();
  pushBootstrap();
  beginLoop();
  renderOpenGame();
}

function ensureInputStream() {
  if (game.user.isGM || inputStream) return;
  inputStream = createLatestStream({
    hz: 10,
    maxBytes: 64,
    connected: () => Boolean(game.users.activeGM?.active && game.socket?.connected),
    send: json => {
      const host = game.users.activeGM;
      if (host) void host.query(`${QUERY}input`, JSON.parse(json), {timeout: 1000}).catch(() => {});
    }
  });
}

function sendInput() {
  if (!match || match.phase !== 'playing' || !match.tanks[game.user.id]) return;
  clearTimeout(inputTimer);
  inputTimer = setTimeout(() => {
    let bits = (ownInput.up ? 1 : 0) | (ownInput.down ? 2 : 0) | (ownInput.left ? 4 : 0)
      | (ownInput.right ? 8 : 0) | (localStorage.getItem('CPGK.tank-trouble.mode') === 'mouse' ? 32 : 0);
    const command = {r: match.id, n: inputSequence, b: bits, f: fireSequence};
    inputSequence = nextCounter(inputSequence);
    if (bits & 32 && ownInput.mouse) {
      command.x = Math.round(ownInput.mouse.x / match.width * 255);
      command.y = Math.round(ownInput.mouse.y / match.height * 255);
    }
    if (game.user.isGM) receiveInput(command, {sender: game.user.id});
    else {
      ensureInputStream();
      inputStream?.offer(command);
      inputStream?.flush();
    }
  }, 20);
}

function renderOpenGame() {
  if (!app) return;
  const key = match ? `${match.id}:${match.phase}` : 'waiting';
  if (lastUiKey !== key) {
    lastUiKey = key;
    void app.render({force: true});
  }
}

async function requestMatch() {
  if (game.user.isGM || !game.users.activeGM) return;
  try {
    const state = await game.users.activeGM.query(`${QUERY}join`, {join: true}, {timeout: 3000});
    if (state?.id && state.tanks) receiveJoin(state, {sender: game.users.activeGM});
  } catch {}
}

function createGameWindow() {
  if (app) return app;
  app = new class TankTroubleWindow extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {id: 'cpgk-tank-trouble', window: {title: '坦克动荡', icon: 'fa-solid fa-tank', resizable: true}, position: {width: 650, height: 520}};
    async _renderHTML() {
      if (this._listeners) {
        window.removeEventListener('keydown', this._listeners.keydown);
        window.removeEventListener('keyup', this._listeners.keyup);
        clearInterval(heartbeatHandle);
      }
      const root = document.createElement('section');
      root.className = 'cpgk-tank-game';
      if (!match) { root.classList.add('cpgk-waiting'); root.textContent = game.user.isGM ? '从游戏页面启动一局后，对战场地会显示在这里。' : '等待 GM 开始对局。'; return root; }
      const status = document.createElement('p');
      status.className = 'cpgk-game-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      status.classList.add(match.phase === 'playing' ? 'is-active' : 'is-finished');
      status.textContent = match.phase === 'playing'
        ? (match.tanks[game.user.id] ? '你已入场，请选择操控方式。' : '观战中。')
        : `对局结束 · ${match.winner ? `${match.tanks[match.winner]?.name} 获胜` : '平局'}`;
      const controls = document.createElement('label');
      controls.className = 'cpgk-tank-toolbar';
      controls.textContent = '驾驶方式 ';
      const select = document.createElement('select');
      select.innerHTML = '<option value="keyboard">键盘：方向键/WASD 转向行驶，空格开火</option><option value="mouse">鼠标：指向目的地驾驶，点击开火</option>';
      const savedMode = localStorage.getItem('CPGK.tank-trouble.mode');
      select.value = savedMode === 'mouse' ? 'mouse' : 'keyboard';
      select.addEventListener('change', () => localStorage.setItem('CPGK.tank-trouble.mode', select.value));
      controls.append(select);
      const canvas = document.createElement('canvas');
      canvas.width = match.width;
      canvas.height = match.height;
      canvas.tabIndex = 0;
      canvas.setAttribute('aria-label', '坦克动荡迷宫');
      const help = document.createElement('p');
      help.className = 'cpgk-tank-help';
      help.textContent = '键盘模式：先点击场地，再用方向键或 WASD 行驶，空格开火。鼠标模式：移动指针驾驶，点击场地开火。';
      root.append(status, controls, canvas, help);
      requestAnimationFrame(() => draw(canvas));
      canvas.addEventListener('pointermove', event => {
        const rect = canvas.getBoundingClientRect();
        ownInput.mouse = {x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height};
        sendInput();
      });
      canvas.addEventListener('pointerdown', () => { canvas.focus(); fireSequence = nextCounter(fireSequence); sendInput(); });
      const keyMap = {ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'};
      const keydown = event => {
        if (document.activeElement !== canvas) return;
        if (keyMap[event.code]) { event.preventDefault(); ownInput[keyMap[event.code]] = true; sendInput(); }
        else if (event.code === 'Space' && !event.repeat) { event.preventDefault(); fireSequence = nextCounter(fireSequence); sendInput(); }
      };
      const keyup = event => { if (keyMap[event.code]) { ownInput[keyMap[event.code]] = false; sendInput(); } };
      const blur = () => { for (const key of Object.keys(ownInput)) if (key !== 'mouse') ownInput[key] = false; sendInput(); };
      window.addEventListener('keydown', keydown);
      window.addEventListener('keyup', keyup);
      canvas.addEventListener('blur', blur);
      this._listeners = {keydown, keyup};
      ensureInputStream();
      heartbeatHandle = setInterval(sendInput, 100);
      return root;
    }
    _replaceHTML(result, content) { content.replaceChildren(result); }
    async _onClose(options) {
      if (this._listeners) {
        window.removeEventListener('keydown', this._listeners.keydown);
        window.removeEventListener('keyup', this._listeners.keyup);
      }
      clearInterval(heartbeatHandle);
      clearTimeout(inputTimer);
      inputStream?.close();
      inputStream = null;
      return super._onClose(options);
    }
  }();
  return app;
}

function draw(canvas) {
  if (!canvas.isConnected || !match) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#15191e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  match.map.forEach((row, y) => [...row].forEach((cell, x) => {
    if (cell !== '#') return;
    ctx.fillStyle = '#6a7480';
    ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
    ctx.strokeStyle = '#858f99';
    ctx.strokeRect(x * TILE + .5, y * TILE + .5, TILE - 1, TILE - 1);
  }));
  for (const bullet of match.bullets) {
    ctx.fillStyle = '#fff4b0';
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const tank of Object.values(match.tanks)) {
    if (!tank.alive) continue;
    let display = tank;
    if (!game.user.isGM && tank.id === game.user.id) {
      const mode = localStorage.getItem('CPGK.tank-trouble.mode') ?? 'keyboard';
      display = predictTank(tank,{...ownInput,mode},Math.min(.2,(performance.now()-stateReceivedAt)/1000));
    } else if (!game.user.isGM) {
      const track = remoteTracks.get(tank.id);
      if (track?.length) {
        const renderAt = performance.now()-120;
        let left=track[0],right=track[track.length-1];
        if(renderAt<left.at)right=left;
        else for(let i=1;i<track.length;i++)if(renderAt<=track[i].at){left=track[i-1];right=track[i];break;}
        const duration = right.at-left.at;
        const progress = duration>0?Math.max(0,Math.min(1,(renderAt-left.at)/duration)):1;
        const delta = Math.atan2(Math.sin(right.state.angle-left.state.angle),Math.cos(right.state.angle-left.state.angle));
        display = {...tank,x:left.state.x+(right.state.x-left.state.x)*progress,
          y:left.state.y+(right.state.y-left.state.y)*progress,angle:left.state.angle+delta*progress};
      }
    }
    ctx.save();
    ctx.translate(display.x, display.y);
    ctx.rotate(display.angle);
    ctx.fillStyle = tank.color;
    ctx.fillRect(-10, -8, 20, 16);
    ctx.fillRect(3, -3, 14, 6);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '12px sans-serif';
    ctx.fillText(tank.name, display.x - 18, display.y - 15);
  }
  const labels = Object.values(match.tanks).map(tank => `${tank.name}: ${tank.score}${tank.alive ? '' : ' ✕'}`).join('   ');
  ctx.fillStyle = 'rgba(0,0,0,.65)';
  ctx.fillRect(0, 0, canvas.width, 22);
  ctx.fillStyle = 'white';
  ctx.font = '14px sans-serif';
  ctx.fillText(labels, 8, 16);
  requestAnimationFrame(() => draw(canvas));
}

export const tankTrouble = {
  id: ID,
  title: '坦克动荡',
  description: '在迷宫中进行自由混战。子弹会沿墙反弹，击中对手即可淘汰；每位玩家都能独立选择键盘或鼠标驾驶。',
  start: launch,
  renderPanel(container) {
    const description = document.createElement('p');
    description.className = 'cpgk-game-note';
    description.textContent = 'PvP 自由混战，支持 2 至 5 个在线账号，GM 也可以参赛。键盘驾驶使用方向键或 WASD 转向行驶、空格开火；鼠标驾驶时移动鼠标指向目的地、点击开火。';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'cpgk-primary-button';
    open.textContent = '打开对战场地';
    open.addEventListener('click', () => {
      void createGameWindow().render({force: true});
      void requestMatch();
    });
    container.append(description, open);
  },
  onEnabledChange(value) {
    if (value) return;
    stopLoop();
    stopStreams();
    match = null;
    try { sessionStorage.removeItem(storeKey()); } catch {}
    renderOpenGame();
  },
  init(context) {
    enabled = context.isEnabled;
    const queries = globalThis.CONFIG?.queries;
    if (queries) {
      queries[`${QUERY}input`] = receiveInput;
      queries[`${QUERY}join`] = receiveJoin;
    }
    game.socket?.on(SOCKET, decodeSnapshot);
  },
  ready() {
    if (!globalThis.game?.user?.isGM || !enabled()) return;
    try {
      match = JSON.parse(sessionStorage.getItem(storeKey()) ?? 'null');
      if (match?.phase === 'playing') {
        match.id = foundry.utils.randomID(6);
        stateSequence = 0;
        lastInputSequence.clear();
        lastFireSequence.clear();
        persist();
        beginLoop();
        pushBootstrap();
      }
    } catch { match = null; }
  }
};
