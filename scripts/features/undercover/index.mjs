import { createGame, advance, vote } from './rules.mjs';
import { actions, board, escape, summary } from './cards.mjs';

const MOD = 'CPGK', CARD = 'undercoverBoard', REQUEST = 'undercoverRequest';
const name = id => game.users.get(id)?.name ?? id;
const key = () => `CPGK.undercover:${game.world.id}:${game.user.id}`;
const load = () => JSON.parse(sessionStorage.getItem(key()) ?? 'null');
const save = value => sessionStorage.setItem(key(), JSON.stringify(value));
let tail = Promise.resolve();
function queue(fn) {
  tail = tail.then(fn).catch(error => ui.notifications.error(`谁是卧底：${error.message}`));
  return tail;
}
const chat = data => ChatMessage.create({speaker: {alias: '谁是卧底'}, ...data});
const flag = (key, value) => ({[MOD]: {[key]: value}});

async function launch() {
  if (!game.user.isGM) throw new Error('只有 GM 可以开局。');
  const dialog = foundry.applications.api.DialogV2;
  const previous = load();
  if (previous && previous.state.phase !== 'finished' && game.messages.get(previous.id)) {
    const end = await dialog.confirm({window:{title:'谁是卧底 · 对局进行中'}, content:'<p>要提前结束当前对局吗？取消可继续使用原聊天卡。</p>', defaultYes:false, rejectClose:false});
    if (end) {
      await game.messages.get(previous.id).update({content:'<p>谁是卧底：主持人已结束本局。</p>', [`flags.${MOD}.${CARD}.phase`]:'closed'});
      sessionStorage.removeItem(key());
    }
    return;
  }
  const players = game.users.filter(u => u.active && !u.isGM);
  if (players.length < 3) throw new Error('至少需要 3 位在线非 GM 玩家。');
  const form = await dialog.prompt({window:{title:'谁是卧底 · 开局'},content:
    `<label>平民词 <input name="civilian" required maxlength="80"></label><label>卧底词 <input name="spy" required maxlength="80"></label><fieldset><legend>参赛玩家（按下列顺序发言）</legend>${players.map(u => `<label><input type="checkbox" name="players" value="${escape(u.id)}" checked> ${escape(u.name)}</label><br>`).join('')}</fieldset>`,
    ok:{label:'随机分词并开局',callback:(_event,button) => new FormData(button.form)}, rejectClose:false});
  if (!form) return;
  const s = createGame(form.getAll('players'), form.get('civilian'), form.get('spy'));
  await ChatMessage.createDocuments(s.ids.map(id => ({speaker:{alias:'谁是卧底'},whisper:[id],content:`<p>你的提示词：<strong>${escape(id === s.spy ? s.spyWord : s.civilianWord)}</strong></p><p>请勿展示此密语。</p>`})));
  const message = await chat({content:summary(s,name),flags:flag(CARD,board(s))});
  save({id:message.id,state:s});
}

async function receive(message, sender) {
  const req = message.getFlag(MOD,REQUEST);
  const host = load();
  if (!host || !req || req.id !== host.id || message.author?.id !== sender || !message.whisper.includes(game.user.id)) return;
  const current = game.messages.get(host.id);
  const s = host.state;
  if (!current || s.phase === 'finished' || req.round !== s.round || req.phase !== s.phase) return;
  let next;
  if (req.action === 'advance' && s.phase === 'speaking' && req.turn === s.turn && [s.alive[s.turn],game.user.id].includes(sender)) next = advance(s);
  else if (req.action === 'vote' && s.phase === 'voting' && s.alive.includes(sender) && !Object.hasOwn(s.votes,sender) && req.target !== sender && s.alive.includes(req.target)) next = vote(s,sender,req.target);
  else return;
  await current.update({content:summary(next,name), [`flags.${MOD}.${CARD}`]:board(next)});
  save({id:host.id,state:next});
}

export const undercover = { init() {
  Hooks.on('chatMessage', (_log,text) => {
    if (text.trim() !== '/卧底') return;
    void queue(launch); return false;
  });
  Hooks.on('createChatMessage', (message,_options,sender) => {
    if (game.user.isGM && message.getFlag(MOD,REQUEST)) void queue(() => receive(message,sender));
  });
  Hooks.on('renderChatMessageHTML', (message,el) => {
    const b = message.getFlag(MOD,CARD), host = message.author;
    if (!b || !host?.isGM || !['speaking','voting'].includes(b.phase)) return;
    actions(el,b,game.user.id,host.id,name,async (action,target) => {
      if (!host.active) return ui.notifications.warn('主持人离线，请等其返回后再操作。');
      try {
        await chat({whisper:[host.id],content:action === 'vote' ? '<p>已提交投票请求。</p>' : '<p>已请求结束发言。</p>',
          flags:flag(REQUEST,{id:message.id,action,round:b.round,phase:b.phase,turn:b.turn,...(target ? {target} : {})})});
      } catch (error) { ui.notifications.error(`提交失败：${error.message}`); }
    });
  });
} };
