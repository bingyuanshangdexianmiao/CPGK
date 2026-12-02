import { createGame, advance, vote, speakers, abstain } from './rules.mjs';
import { actions, board, escape, summary } from './cards.mjs';

const MOD = 'CPGK', CARD = 'undercoverBoard', REQUEST = 'undercoverRequest';
const name = id => game.users.get(id)?.name ?? id;
const key = () => `CPGK.undercover:${game.world.id}:${game.user.id}`;
const load = () => JSON.parse(sessionStorage.getItem(key()) ?? 'null');
const save = value => sessionStorage.setItem(key(), JSON.stringify(value));
let enabled;
function requireEnabled() { if (!enabled()) throw new Error('谁是卧底已关闭。'); }
let tail = Promise.resolve();
function queue(fn) {
  tail = tail.then(fn).catch(error => ui.notifications.error(`谁是卧底：${error.message}`));
  return tail;
}
const chat = data => ChatMessage.create({speaker: {alias: '谁是卧底'}, ...data});
const flag = (key, value) => ({[MOD]: {[key]: value}});

async function launch() {
  requireEnabled();
  if (!game.user.isGM) throw new Error('只有 GM 可以开局。');
  const dialog = foundry.applications.api.DialogV2;
  const previous = load();
  if (previous && previous.state.phase !== 'finished' && game.messages.get(previous.id)) {
    const end = await dialog.confirm({window:{title:'谁是卧底 · 对局进行中'}, content:'<p>要提前结束当前对局吗？取消可继续使用原聊天卡。</p>', defaultYes:false, rejectClose:false});
    if (end) {
      requireEnabled();
      await game.messages.get(previous.id).update({content:'<p>谁是卧底：主持人已结束本局。</p>', [`flags.${MOD}.${CARD}.phase`]:'closed'});
      sessionStorage.removeItem(key());
    }
    return;
  }
  const players = game.users.filter(u => u.active && !u.isGM);
  if (players.length < 3) throw new Error('至少需要 3 位在线非 GM 玩家。');
  const form = await dialog.prompt({window:{title:'谁是卧底 · 开局'},content:
    `<div class="cpgk-dialog-form"><label>发言模式 <select name="mode"><option value="text">文字游戏</option><option value="voice">语音游戏（自备语音）</option></select></label><label>平民词 <input name="civilian" required maxlength="80"></label><label>卧底词 <input name="spy" required maxlength="80"></label><label class="cpgk-check-row"><input type="checkbox" name="shuffle" checked> 随机座次（取消则按名单顺序）</label><fieldset><legend>参赛玩家</legend><div class="cpgk-dialog-options">${players.map(u => `<label class="cpgk-check-row"><input type="checkbox" name="players" value="${escape(u.id)}" checked> <span>${escape(u.name)}</span></label>`).join('')}</div></fieldset></div>`,
    ok:{label:'随机分词并开局',callback:(_event,button) => new FormData(button.form)}, rejectClose:false});
  if (!form) return;
  requireEnabled();
  const ids = form.getAll('players');
  if (ids.length < 3 || ids.some(id => !game.users.get(id)?.active || game.users.get(id).isGM)) throw new Error('请重新选择至少三名在线玩家。');
  if (form.has('shuffle')) for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const s = createGame(ids, form.get('civilian'), form.get('spy'));
  s.mode = form.get('mode') === 'text' ? 'text' : 'voice';
  s.lines = [];
  await ChatMessage.createDocuments(s.ids.map(id => ({speaker:{alias:'谁是卧底'},whisper:[id],content:`<p>你的提示词：<strong>${escape(id === s.spy ? s.spyWord : s.civilianWord)}</strong></p><p>请勿展示此密语。</p>`})));
  const message = await chat({content:summary(s,name),flags:flag(CARD,board(s))});
  save({id:message.id,state:s});
}

async function receive(req, sender) {
  if (!enabled() || !game.user.isGM) return;
  const host = load();
  if (!host || req.id !== host.id) return;
  const current = game.messages.get(host.id);
  const s = host.state;
  if (!current || s.phase === 'finished' || req.round !== s.round || req.phase !== s.phase) return;
  let next;
  if (Boolean(req.runoff) !== Boolean(s.runoff)) return; // Reject delayed first-ballot requests in the runoff.
  const speaker = speakers(s)[s.turn];
  if (s.phase === 'speaking' && req.turn === s.turn) {
    if (req.action === 'speak' && s.mode === 'text' && speaker === sender && typeof req.text === 'string' && req.text.trim() && req.text.length <= 400) {
      next = advance({...s, lines: [...(s.lines ?? []), {id: sender, text: req.text.trim(), runoff: Boolean(s.runoff)}]});
    } else if (req.action === 'advance' && (sender === game.user.id || (s.mode !== 'text' && sender === speaker))) next = advance(s);
    else return;
  } else if (req.action === 'vote' && s.phase === 'voting' && s.alive.includes(sender) && !Object.hasOwn(s.votes,sender) && req.target !== sender && speakers(s).includes(req.target)) next = vote(s,sender,req.target);
  else if (req.action === 'abstain' && s.phase === 'voting' && sender === game.user.id && s.alive.includes(req.target) && !Object.hasOwn(s.votes,req.target) && !game.users.get(req.target)?.active) next = abstain(s,req.target);
  else return;
  if (next.round !== s.round) next.lines = [];
  // A partial ballot changes only the public voter list. Older cards still embed a
  // static count in their HTML; refresh those once before using flag-only patches.
  if (s.phase === 'voting' && next.phase === 'voting' && current.getFlag(MOD,CARD)?.liveProgress) {
    await current.update({[`flags.${MOD}.${CARD}.voted`]:Object.keys(next.votes)});
  } else {
    await current.update({content:summary(next,name), [`flags.${MOD}.${CARD}`]:board(next)});
  }
  save({id:host.id,state:next});
  const out = next.lastResult?.eliminated;
  // A private GM decision must not hold the action queue for the next speaker.
  if (out && s.alive.includes(out) && !next.alive.includes(out)) void offerReveal(out,next).catch(error => ui.notifications.error(error.message));
}

async function offerReveal(out,next) {
    const allow = await foundry.applications.api.DialogV2.confirm({window:{title:'出局玩家查词'},
      content:`<div class="cpgk-dialog-form"><p>允许 ${escape(name(out))} 查看本局所有玩家各自的提示词吗？仅向该玩家发送密语。</p></div>`, defaultYes:false, rejectClose:false});
    if (allow === true && enabled()) await chat({whisper:[out],content:'<p>主持人允许你查看本局分词，请勿转发。</p><ul>' + next.ids.map(id => `<li>${escape(name(id))}：${escape(id === next.spy ? next.spyWord : next.civilianWord)}</li>`).join('') + '</ul>'});
}

export const undercover = {
  id: 'undercover', title: '谁是卧底',
  description: '一人拿到不同的提示词。依次描述，再投票找出卧底。至少需要 3 位在线玩家。',
  start: () => queue(launch),
  renderPanel(container) {
    const list = document.createElement('ol');
    for (const instruction of ['主持人选择文字或语音模式、勾选玩家并填写两组词。', '文字局在卡上提交描述；语音局说完后点击「我说完了」。', '最高票并列者各补充发言一次，全体存活者复投；再次平票则无人出局。', '有人出局时，主持人决定是否仅向其发送完整分词清单。']) {
      const item = document.createElement('li'); item.textContent = instruction; list.append(item);
    }
    container.append(list);
  },
  onEnabledChange() {
    if (ui.chat?.rendered) ui.chat.render(true);
  },
  init(context) {
  enabled = context.isEnabled;
  const open = () => { void context.start().catch(error => ui.notifications.warn(error.message)); return false; };
  const commands = globalThis.CONFIG?.ui?.chat?.CHAT_COMMANDS;
  if (commands) commands.cpgkUndercover = {rgx:/^\s*\/卧底\s*$/, fn:open};
  Hooks.on('chatMessage', (_log,text) => {
    if (/^\s*(?:\/卧底|<p>\s*\/卧底\s*<\/p>)\s*$/.test(text)) return open();
  });
  Hooks.on('createChatMessage', (message,_options,sender) => {
    if (!game.user.isGM) return;
    const req = message.getFlag(MOD,REQUEST);
    if (req && message.author?.id === sender && message.whisper.includes(game.user.id)) void queue(() => receive(req,sender));
  });
  Hooks.on('renderChatMessageHTML', (message,el) => {
    const b = message.getFlag(MOD,CARD), host = message.author;
    if (!b || !host?.isGM || !['speaking','voting'].includes(b.phase)) return;
    if (b.phase === 'voting' && b.liveProgress) {
      const progress = document.createElement('p');
      progress.className = 'cpgk-card-progress';
      progress.textContent = `已收到 ${b.voted.length}/${b.alive.length} 票。`;
      el.querySelector('.message-content')?.append(progress);
    }
    if (!enabled()) return;
    actions(el,b,game.user.id,host.id,name,async (action,target) => {
      if (!enabled()) return ui.notifications.warn('谁是卧底已关闭。');
      if (!host.active) return ui.notifications.warn('主持人离线，请等其返回后再操作。');
      try {
        if (action === 'manageVotes') {
          if (game.user.id !== host.id) return;
          const pending = b.alive.filter(id => !b.voted.includes(id));
          const offline = pending.filter(id => !game.users.get(id)?.active);
          if (!offline.length) return ui.notifications.info(`未投：${pending.map(name).join('、') || '无'}。目前没有掉线玩家。`);
          target = await foundry.applications.api.DialogV2.prompt({window:{title:'主持投票'},content:`<div class="cpgk-dialog-form"><p>尚未投票：${pending.map(id => escape(name(id))).join('、')}。</p><p>可等待重连，或将一名掉线玩家本次投票记为弃权；不会将其淘汰。</p><label>选择掉线玩家<select name="absent">${offline.map(id => `<option value="${escape(id)}">${escape(name(id))}</option>`).join('')}</select></label></div>`,ok:{label:'确认记为弃权',callback:(_event,button)=>new FormData(button.form).get('absent')},rejectClose:false});
          if (!target) return;
          action = 'abstain';
        }
        if (!enabled() || !host.active) return;
        const req = {id:message.id,action,round:b.round,phase:b.phase,turn:b.turn,runoff:Boolean(b.runoff),...(action === 'speak' ? {text:target} : ['vote','abstain'].includes(action) ? {target} : {})};
        const sender = game.user.id;
        // Only the hosting tab has this session. Other tabs still reach it by whisper.
        if (sender === host.id && game.user.isGM && load()?.id === message.id) return queue(() => receive(req,sender));
        await chat({whisper:[host.id],content:action === 'abstain' ? '<p>已提交掉线弃权裁定。</p>' : action === 'vote' ? '<p>已提交投票请求。</p>' : '<p>已提交发言操作。</p>', flags:flag(REQUEST,req)});
      } catch (error) { ui.notifications.error(`提交失败：${error.message}`); }
    });
  });
} };
