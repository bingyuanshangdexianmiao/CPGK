const MODULE_ID = 'canvas-scribble';
const MODULE = 'CPGK';
const CARD = 'drawingGuessing';
const REQUEST = 'drawingGuessingRequest';
const WORDS = [
  '猫', '雨伞', '火箭', '汉堡', '长颈鹿', '自行车', '月亮', '蛋糕', '潜水艇', '向日葵',
  '企鹅', '牙刷', '热气球', '冰淇淋', '章鱼', '望远镜', '滑板', '瀑布', '机器人', '城堡',
  '大象', '蘑菇', '吉他', '洗衣机', '龙卷风', '独木舟', '皇冠', '鲸鱼', '帆船', '热狗',
  '宇航员', '煎饼', '树懒', '电话亭', '雪人', '弹簧', '红绿灯', '鹦鹉', '水晶球', '棉花糖'
];

export function chooseWord(words = WORDS, random = Math.random) {
  return words[Math.floor(random() * words.length)];
}

const escape = value => foundry.utils.escapeHTML(String(value));
const normalizeAnswer = value => String(value).normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const cardFlag = message => message.getFlag(MODULE, CARD);
const requestFlag = message => message.getFlag(MODULE, REQUEST);

let isEnabled = () => false;
let round = null;
let timeoutHandle = null;
let submissionQueue = Promise.resolve();

function storageKey() {
  return `CPGK.drawing-guessing:${game.world.id}:${game.user.id}`;
}

function persistRound() {
  try {
    if (round) sessionStorage.setItem(storageKey(), JSON.stringify(round));
    else sessionStorage.removeItem(storageKey());
  } catch (error) {
    globalThis.ui?.notifications?.warn(`本局无法保存到当前浏览器会话：${error.message}`);
  }
}

function enqueueRoundTask(task) {
  submissionQueue = submissionQueue.then(task).catch(error => {
    globalThis.ui?.notifications?.error(`你画我猜：${error.message}`);
  });
}

function scheduleTimeout() {
  window.clearTimeout(timeoutHandle);
  if (!round || round.status !== 'active') return;
  const scheduled = round;
  const handle = timeoutHandle = window.setTimeout(() => {
    enqueueRoundTask(() => round === scheduled && handle === timeoutHandle && isEnabled() ? finishTimeout() : undefined);
  }, Math.max(0, round.expiresAt - Date.now()));
}

function restoreRound() {
  if (!globalThis.game?.user?.isGM) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey()) ?? 'null');
    const message = saved && game.messages.get(saved.boardId);
    const board = message && cardFlag(message);
    if (!board || board.status !== 'active' || saved.status !== 'active' || board.id !== saved.id ||
        saved.hostId !== game.user.id || board.hostId !== saved.hostId || message.author?.id !== saved.hostId) {
      sessionStorage.removeItem(storageKey());
      return;
    }
    round = saved;
    if (!isEnabled()) {
      round.pausedAt ??= Date.now();
      persistRound();
    } else {
      if (round.pausedAt) {
        round.expiresAt += Date.now() - round.pausedAt;
        delete round.pausedAt;
        persistRound();
      }
      scheduleTimeout();
    }
  } catch (error) {
    try { sessionStorage.removeItem(storageKey()); } catch {}
    globalThis.ui?.notifications?.warn(`无法恢复你画我猜本局：${error.message}`);
  }
}

let starting = false;
async function start() {
  if (starting) throw new Error('正在创建本轮。');
  starting = true;
  try { await createRound(); } finally { starting = false; }
}

async function createRound() {
  if (!game.user.isGM) throw new Error('只有 GM 可以开始本轮。');
  if (!game.modules?.get?.(MODULE_ID)?.active) throw new Error('请先安装并启用 CanvasScribble（canvas-scribble）。');
  if (round?.status === 'active') throw new Error('当前回合尚未结束，请先完成或等待本轮结束。');
  const players = [...game.users].filter(user => user.active && !user.isGM);
  if (players.length < 2) throw new Error('你画我猜至少需要两名在线玩家。');

  const dialog = foundry.applications.api.DialogV2;
  const form = await dialog.prompt({
    window: { title: '你画我猜 · 开始本轮' },
    content: `<div class="cpgk-dialog-form"><label>游戏方式 <select name="mode"><option value="text">文字游戏</option><option value="voice">语音游戏</option></select></label><label>选择画手 <select name="drawer" required>${players.map(user => `<option value="${escape(user.id)}">${escape(user.name)}</option>`).join('')}</select></label><p class="cpgk-dialog-help">猜题玩家都可以参与。画手会私下收到题目。</p></div>`,
    ok: { label: '开始本轮', callback: (_event, button) => new FormData(button.form) },
    rejectClose: false
  });
  if (!form || !isEnabled() || !game.user.isGM) return;
  const drawerId = form.get('drawer');
  const drawer = game.users.get(drawerId);
  if (!drawer?.active || drawer.isGM) throw new Error('所选画手已离线，请重新开始。');

  const word = chooseWord();
  const id = foundry.utils.randomID();
  const participants = players.filter(user => user.id !== drawerId).map(user => user.id);
  await ChatMessage.create({
    content: `<article class="cpgk-chat-card cpgk-drawing-card"><header class="cpgk-card-header"><strong class="cpgk-card-title">你是画手</strong><span class="cpgk-card-kicker">仅自己可见</span></header><p>请用 CanvasScribble 在画布上画出题目：</p><h2>${escape(word)}</h2></article>`,
    whisper: [drawerId],
    speaker: { alias: '你画我猜' }
  });
  const modeHint = form.get('mode') === 'voice'
    ? '本轮为语音游戏：请通过语音讨论。'
    : '本轮为文字游戏：聊天栏可自由讨论；聊天内容不作答案，只有下方提交的答案参与判定。';
  const board = await ChatMessage.create({
    content: `<article class="cpgk-chat-card cpgk-drawing-card"><header class="cpgk-card-header"><strong class="cpgk-card-title">你画我猜</strong><span class="cpgk-card-kicker">${form.get('mode') === 'voice' ? '语音局' : '文字局'}</span></header><p><strong>${escape(drawer.name)}</strong> 开始作画。</p><p>${modeHint}</p><p>每位猜题玩家只能提交一次最终答案。</p></article>`,
    speaker: { alias: '你画我猜' },
    flags: { [MODULE]: { [CARD]: { id, mode: form.get('mode'), drawerId, hostId: game.user.id, participants, submitted: [], status: 'active' } } }
  });
  round = { id, word, drawerId, hostId: game.user.id, boardId: board.id, participants, submitted: [], status: 'active', expiresAt: Date.now() + 90_000 };
  // A host may disable the game while the board creation is in flight.
  if (!isEnabled()) round.pausedAt = Date.now();
  else scheduleTimeout();
  persistRound();
}

function clearRound() {
  round = null;
  window.clearTimeout(timeoutHandle);
  persistRound();
}

async function finishTimeout() {
  if (!game.user.isGM || !isEnabled() || !round || round.status !== 'active') return;
  const finished = round;
  const message = game.messages.get(finished.boardId);
  if (message) await message.update({ [`flags.${MODULE}.${CARD}.status`]: 'timeout' });
  clearRound();
  await ChatMessage.create({ content: `<article class="cpgk-chat-card cpgk-drawing-card"><strong>本轮时间到</strong><p>无人猜中，答案是「${escape(finished.word)}」。</p></article>`, speaker: { alias: '你画我猜' } });
}

async function receiveSubmission(message, sender) {
  if (!game.user.isGM || !isEnabled() || !round || round.status !== 'active') return;
  const request = requestFlag(message);
  if (!request || request.id !== round.id || message.author?.id !== sender || !message.whisper.includes(game.user.id)) return;
  const player = game.users.get(sender);
  if (!player?.active || player.isGM || !round.participants.includes(sender) || round.submitted.includes(sender)) return;
  if (typeof request.answer !== 'string' || !request.answer.trim() || request.answer.length > 80) return;

  const board = game.messages.get(round.boardId);
  const card = board && cardFlag(board);
  if (!card || board.author?.id !== game.user.id || card.hostId !== game.user.id || card.id !== round.id || card.status !== 'active' || card.submitted.includes(sender)) return;

  const word = round.word;
  const correct = normalizeAnswer(request.answer) === normalizeAnswer(word);
  const submitted = [...card.submitted, sender];
  const status = correct ? 'solved' : submitted.length === round.participants.length ? 'missed' : 'active';
  const patch = { [`flags.${MODULE}.${CARD}.submitted`]: submitted };
  if (status !== 'active') patch[`flags.${MODULE}.${CARD}.status`] = status;
  // Commit the public progress and terminal state together. A failed update spends no local attempt.
  await board.update(patch);
  if (status === 'active') {
    round.submitted = submitted;
    persistRound();
  } else clearRound();

  if (correct) {
    await ChatMessage.create({ content: `<article class="cpgk-chat-card cpgk-drawing-card"><strong>${escape(player.name)} 猜对了！</strong><p>答案是「${escape(word)}」。</p></article>`, speaker: { alias: '你画我猜' } });
    return;
  }
  try {
    await ChatMessage.create({ content: '<article class="cpgk-chat-card cpgk-drawing-card"><p>本次最终答案不正确。</p></article>', whisper: [sender], speaker: { alias: '你画我猜' } });
  } finally {
    if (status === 'missed') await ChatMessage.create({ content: `<article class="cpgk-chat-card cpgk-drawing-card"><strong>本轮结束</strong><p>所有玩家都已提交，无人猜中。答案是「${escape(word)}」。</p></article>`, speaker: { alias: '你画我猜' } });
  }
}

function renderAnswerArea(message, element) {
  const board = cardFlag(message);
  const host = board && game.users.get(board.hostId);
  if (!host?.isGM || message.author?.id !== host.id || !board.participants.includes(game.user.id)) return;
  const area = document.createElement('form');
  area.className = 'cpgk-answer-submit';
  const label = document.createElement('label');
  label.textContent = board.mode === 'voice' ? '语音讨论后的最终答案' : '最终答案（聊天讨论不计入判定）';
  const input = document.createElement('input');
  input.id = `cpgk-answer-${board.id}`;
  label.htmlFor = input.id;
  input.type = 'text';
  input.name = 'answer';
  input.maxLength = 80;
  input.required = true;
  input.autocomplete = 'off';
  input.placeholder = '在此提交一次最终答案';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.textContent = '提交最终答案';
  const alreadySubmitted = board.submitted.includes(game.user.id);
  const hostAvailable = Boolean(game.users.get(board.hostId)?.active);
  const active = board.status === 'active' && isEnabled() && hostAvailable;
  const progress = document.createElement('p');
  progress.textContent = `已提交：${board.submitted.length}/${board.participants.length}`;
  input.disabled = !active || alreadySubmitted;
  submit.disabled = !active || alreadySubmitted;
  area.append(label, input, submit, progress);
  if (!active) {
    const note = document.createElement('p');
    note.textContent = board.status !== 'active' ? '本轮已结束。' : !isEnabled() ? '小游戏当前已关闭。' : '主持 GM 离线，请等其回来后再提交。';
    area.append(note);
  } else if (alreadySubmitted) {
    const note = document.createElement('p');
    note.textContent = '最终答案已提交，无法修改。';
    area.append(note);
  }
  area.addEventListener('submit', async event => {
    event.preventDefault();
    const answer = input.value.trim();
    const current = cardFlag(message);
    if (!answer || submit.disabled || !isEnabled() || !host.active || !host.isGM ||
        current?.id !== board.id || current.hostId !== host.id || current.status !== 'active' ||
        !current.participants.includes(game.user.id) || current.submitted.includes(game.user.id)) return;
    submit.disabled = true;
    try {
      await ChatMessage.create({
        content: '<p>已提交最终答案。</p>',
        whisper: [board.hostId],
        speaker: { alias: '你画我猜' },
        flags: { [MODULE]: { [REQUEST]: { id: board.id, answer } } }
      });
    } catch (error) {
      submit.disabled = false;
      ui.notifications.error(`答案提交失败：${error.message}`);
    }
  });
  (element.querySelector('.message-content') ?? element).append(area);
}

export const drawingGuessing = {
  id: 'drawing-guessing',
  title: '你画我猜',
  description: 'GM 可选择文字或语音游戏。画手私下查看题目并在画布作画；猜题玩家通过独立提交区提交一次最终答案。至少需要两名在线玩家，并依赖 CanvasScribble。',
  isAvailable: () => Boolean(game.modules?.get?.(MODULE_ID)?.active),
  start,
  onEnabledChange(enabled) {
    if (!round || round.status !== 'active') return;
    if (!enabled) {
      window.clearTimeout(timeoutHandle);
      round.pausedAt = Date.now();
      persistRound();
    } else if (round.pausedAt) {
      round.expiresAt += Date.now() - round.pausedAt;
      delete round.pausedAt;
      persistRound();
      scheduleTimeout();
    }
  },
  init(context) {
    isEnabled = context.isEnabled;
    Hooks.on('createChatMessage', (message, _options, sender) => {
      // Ordinary discussion and other games' chat traffic never enter the round queue.
      if (!round || !game.user.isGM || !requestFlag(message) || !isEnabled()) return;
      enqueueRoundTask(() => receiveSubmission(message, sender));
    });
    Hooks.on('renderChatMessageHTML', (message, element) => renderAnswerArea(message, element));
  },
  ready: restoreRound
};

