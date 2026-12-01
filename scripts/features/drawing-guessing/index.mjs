const MODULE_ID = 'canvas-scribble';
const WORDS = ['猫', '雨伞', '火箭', '汉堡', '长颈鹿', '自行车', '月亮', '蛋糕', '潜水艇', '向日葵'];

export function chooseWord(words = WORDS, random = Math.random) {
  return words[Math.floor(random() * words.length)];
}

const escape = value => foundry.utils.escapeHTML(String(value));
const plainText = value => {
  const element = document.createElement('div');
  element.innerHTML = value;
  return element.textContent.trim();
};

let isEnabled = () => false;
let round = null;

async function start() {
  if (!game.modules?.get?.(MODULE_ID)?.active) throw new Error('请先安装并启用 CanvasScribble（canvas-scribble）。');
  const players = [...game.users].filter(user => user.active && !user.isGM);
  if (players.length < 2) throw new Error('你画我猜至少需要两名在线玩家。');

  const dialog = foundry.applications.api.DialogV2;
  const form = await dialog.prompt({
    window: { title: '你画我猜 · 开始本轮' },
    content: `<label>选择画手 <select name="drawer" required>${players.map(user => `<option value="${escape(user.id)}">${escape(user.name)}</option>`).join('')}</select></label>`,
    ok: { label: '开始本轮', callback: (_event, button) => new FormData(button.form) },
    rejectClose: false
  });
  if (!form || !isEnabled()) return;
  const drawerId = form.get('drawer');
  const drawer = game.users.get(drawerId);
  if (!drawer?.active || drawer.isGM) throw new Error('所选画手已离线，请重新开始。');

  const word = chooseWord();
  round = { word, drawerId };
  await ChatMessage.create({
    content: `<p>你是本轮画手，请用 CanvasScribble 在画布上画出题目：</p><h2>${escape(word)}</h2>`,
    whisper: [drawerId],
    speaker: { alias: '你画我猜' }
  });
  await ChatMessage.create({ content: `${escape(drawer.name)} 开始作画！其他玩家请在聊天栏输入猜测。`, speaker: { alias: '你画我猜' } });
  window.setTimeout(() => { if (round?.word === word) round = null; }, 90_000);
}

export const drawingGuessing = {
  id: 'drawing-guessing',
  title: '你画我猜',
  description: '画手私下查看题目并在画布作画，其他玩家通过聊天猜词。至少需要两名在线玩家，并依赖 CanvasScribble。',
  isAvailable: () => Boolean(game.modules?.get?.(MODULE_ID)?.active),
  start,
  init(context) {
    isEnabled = context.isEnabled;
    Hooks.on('createChatMessage', message => {
      if (!round || !isEnabled() || game.users.get(message.user)?.isGM || message.user === round.drawerId) return;
      if (plainText(message.content).toLocaleLowerCase() !== round.word.toLocaleLowerCase()) return;
      const answer = round.word;
      round = null;
      ChatMessage.create({
        content: `${escape(game.users.get(message.user)?.name ?? '玩家')} 猜对了！答案是「${escape(answer)}」。`,
        speaker: { alias: '你画我猜' }
      });
    });
  }
};

