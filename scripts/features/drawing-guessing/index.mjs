const MODULE_ID = 'canvas-scribble';
const MODULE = 'CPGK';
const CARD = 'drawingGuessing';
const REQUEST = 'drawingGuessingRequest';
const WORDS = ['猫', '雨伞', '火箭', '汉堡', '长颈鹿', '自行车', '月亮', '蛋糕', '潜水艇', '向日葵'];

export function chooseWord(words = WORDS, random = Math.random) {
  return words[Math.floor(random() * words.length)];
}

const escape = value => foundry.utils.escapeHTML(String(value));
const cardFlag = message => message.getFlag(MODULE, CARD);
const requestFlag = message => message.getFlag(MODULE, REQUEST);

let isEnabled = () => false;
let round = null;

async function start() {
  if (!game.modules?.get?.(MODULE_ID)?.active) throw new Error('请先安装并启用 CanvasScribble（canvas-scribble）。');
  if (round?.status === 'active') throw new Error('当前回合尚未结束，请先完成或等待本轮结束。');
  const players = [...game.users].filter(user => user.active && !user.isGM);
  if (players.length < 2) throw new Error('你画我猜至少需要两名在线玩家。');

  const dialog = foundry.applications.api.DialogV2;
  const form = await dialog.prompt({
    window: { title: '你画我猜 · 开始本轮' },
    content: `<label>游戏方式 <select name="mode"><option value="text">文字游戏</option><option value="voice">语音游戏</option></select></label><label>选择画手 <select name="drawer" required>${players.map(user => `<option value="${escape(user.id)}">${escape(user.name)}</option>`).join('')}</select></label>`,
    ok: { label: '开始本轮', callback: (_event, button) => new FormData(button.form) },
    rejectClose: false
  });
  if (!form || !isEnabled()) return;
  const drawerId = form.get('drawer');
  const drawer = game.users.get(drawerId);
  if (!drawer?.active || drawer.isGM) throw new Error('所选画手已离线，请重新开始。');

  const word = chooseWord();
  const id = foundry.utils.randomID();
  const participants = players.filter(user => user.id !== drawerId).map(user => user.id);
  round = { id, word, drawerId, hostId: game.user.id, participants, submitted: [], status: 'active' };
  await ChatMessage.create({
    content: `<p>你是本轮画手，请用 CanvasScribble 在画布上画出题目：</p><h2>${escape(word)}</h2>`,
    whisper: [drawerId],
    speaker: { alias: '你画我猜' }
  });
  const modeHint = form.get('mode') === 'voice'
    ? '本轮为语音游戏：请通过语音讨论。'
    : '本轮为文字游戏：聊天栏可自由讨论；聊天内容不作答案，只有下方提交的答案参与判定。';
  await ChatMessage.create({
    content: `<p>${escape(drawer.name)} 开始作画！${modeHint}</p><p>每位猜题玩家只能提交一次最终答案。</p>`,
    speaker: { alias: '你画我猜' },
    flags: { [MODULE]: { [CARD]: { id, mode: form.get('mode'), drawerId, hostId: game.user.id, participants, submitted: [], status: 'active' } } }
  });
  window.setTimeout(() => finishRound('timeout'), 90_000);
}

async function finishRound(status) {
  if (!round || round.status !== 'active') return;
  round.status = status;
  const message = game.messages.find(item => cardFlag(item)?.id === round.id);
  if (message) {
    await message.update({ [`flags.${MODULE}.${CARD}.status`]: status });
  }
  if (status === 'timeout') ChatMessage.create({ content: '本轮时间到，无人猜中。', speaker: { alias: '你画我猜' } });
  if (status === 'missed') ChatMessage.create({ content: '所有玩家都已提交，本轮无人猜中。', speaker: { alias: '你画我猜' } });
}

async function receiveSubmission(message, sender) {
  if (!game.user.isGM || !isEnabled() || !round || round.status !== 'active') return;
  const request = requestFlag(message);
  if (!request || request.id !== round.id || message.author?.id !== sender || !message.whisper.includes(game.user.id)) return;
  const player = game.users.get(sender);
  if (!player?.active || player.isGM || !round.participants.includes(sender) || round.submitted.includes(sender)) return;
  if (typeof request.answer !== 'string' || !request.answer.trim() || request.answer.length > 80) return;

  round.submitted.push(sender);
  const board = game.messages.find(item => cardFlag(item)?.id === round.id);
  if (!board) return;
  await board.update({ [`flags.${MODULE}.${CARD}.submitted`]: round.submitted });

  const correct = String(request.answer ?? '').trim().toLocaleLowerCase() === round.word.toLocaleLowerCase();
  if (correct) {
    await finishRound('solved');
    await ChatMessage.create({ content: `${escape(player.name)} 猜对了！答案是「${escape(round.word)}」。`, speaker: { alias: '你画我猜' } });
    return;
  }
  await ChatMessage.create({ content: '本次最终答案不正确。', whisper: [sender], speaker: { alias: '你画我猜' } });
  if (round.submitted.length === round.participants.length) await finishRound('missed');
}

function renderAnswerArea(message, element) {
  const board = cardFlag(message);
  if (!board || !board.participants.includes(game.user.id)) return;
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
  const active = board.status === 'active' && isEnabled();
  input.disabled = !active || alreadySubmitted;
  submit.disabled = !active || alreadySubmitted;
  area.append(label, input, submit);
  if (!active) {
    const note = document.createElement('p');
    note.textContent = board.status === 'active' ? '小游戏当前已关闭。' : '本轮已结束。';
    area.append(note);
  } else if (alreadySubmitted) {
    const note = document.createElement('p');
    note.textContent = '最终答案已提交，无法修改。';
    area.append(note);
  }
  area.addEventListener('submit', async event => {
    event.preventDefault();
    const answer = input.value.trim();
    if (!answer || !isEnabled()) return;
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
  init(context) {
    isEnabled = context.isEnabled;
    Hooks.on('createChatMessage', (message, _options, sender) => { void receiveSubmission(message, sender); });
    Hooks.on('renderChatMessageHTML', (message, element) => renderAnswerArea(message, element));
  }
};

