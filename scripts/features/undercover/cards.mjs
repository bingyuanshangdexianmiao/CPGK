import { speakers } from './rules.mjs';

// Only this projection is attached to a public chat document. Never spread the host state here.
export function board(state) {
  return { round: state.round, turn: state.turn, phase: state.phase, mode: state.mode ?? 'voice',
    runoff: state.runoff ? [...state.runoff] : null, alive: [...state.alive], voted: Object.keys(state.votes),
    ...(state.phase === 'voting' ? {liveProgress:true} : {}) };
}
export const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function summary(s, name) {
  const n = id => escape(name(id));
  const order = speakers(s);
  const rows = [];
  if (s.lastResult) {
    const {round, counts, eliminated} = s.lastResult;
    const result = s.lastResult.noVotes ? '没有有效票，本轮无人出局。' : eliminated ? `${n(eliminated)} 出局。` : s.runoff ? '最高票平票，进入加赛。' : '加赛再次平票，本轮无人出局。';
    rows.push(`第 ${round} 轮计票：${Object.entries(counts).map(([id,count]) => `${n(id)} ${count} 票`).join('，')}。${result}`);
  }
  if (s.lines?.length) {
    rows.push(`<strong>第 ${s.round} 轮发言记录</strong>`);
    for (const line of s.lines) rows.push(`${line.runoff ? '【加赛】' : ''}${n(line.id)}：${escape(line.text).replace(/\r\n?|\n/g, '<br>')}`);
  }
  if (s.phase === 'finished') rows.push(`${s.winner === 'spy' ? '卧底' : '平民'}胜利！卧底：${n(s.spy)}。`);
  else {
    rows.push(`第 ${s.round} 轮${s.runoff ? ' · 平票加赛' : ''} · ${s.mode === 'text' ? '文字' : '语音'}发言顺序：${order.map(n).join(' → ')}`);
    rows.push(s.phase === 'speaking' ? `请 ${n(order[s.turn])} 描述自己的词，不要说出原词。` : `请所有存活玩家${s.runoff ? '从加赛候选人中' : ''}投给你怀疑的其他玩家。`);
  }
  const mode = s.mode === 'text' ? '文字局' : '语音局';
  const phase = s.phase === 'speaking' ? '发言中' : s.phase === 'voting' ? '投票中' : '已结束';
  return `<article class="cpgk-chat-card cpgk-undercover-card"><header class="cpgk-card-header"><strong class="cpgk-card-title">谁是卧底</strong><span class="cpgk-card-kicker">第 ${s.round} 轮 · ${mode} · ${phase}</span></header><div class="cpgk-card-body">${rows.map(r => `<p>${r}</p>`).join('')}</div></article>`;
}

export function actions(el, b, userId, hostId, name, send) {
  const messageContent = el.querySelector('.message-content');
  if (!messageContent) return;
  const actionGroup = document.createElement('div');
  const canGroupActions = typeof actionGroup.append === 'function';
  if (canGroupActions) actionGroup.className = 'cpgk-chat-actions';
  const area = canGroupActions ? actionGroup : messageContent;
  const button = (label, action) => {
    const node = document.createElement('button'); node.type = 'button'; node.textContent = label;
    node.addEventListener('click', async () => { node.disabled = true; try { await action(); } finally { node.disabled = false; } });
    area.append(node);
  };
  const candidates = speakers(b);
  if (b.phase === 'speaking') {
    if (userId === candidates[b.turn]) {
      if (b.mode === 'text') {
        const input = document.createElement('textarea');
        input.maxLength = 400; input.placeholder = '描述你的词（最多 400 字）'; input.setAttribute?.('aria-label', '本次发言');
        area.append(input);
        button('提交发言', () => {
          const text = input.value.trim();
          if (text && text.length <= input.maxLength) return send('speak', text);
          input.focus();
        });
      } else button('我说完了', () => send('advance'));
    }
    if (userId === hostId) button('主持人：跳过当前发言', () => send('advance'));
  }
  if (b.phase === 'voting' && userId === hostId) button('查看未投玩家 / 处理掉线', () => send('manageVotes'));
  if (b.phase === 'voting' && b.alive.includes(userId) && !b.voted.includes(userId)) {
    const select = document.createElement('select'); select.setAttribute?.('aria-label','投票对象');
    for (const id of candidates.filter(id => id !== userId)) select.add(new Option(name(id), id));
    area.append(select); button('确认投票（不可更改）', () => send('vote', select.value));
  }
  if (canGroupActions && area.childElementCount) messageContent.append(area);
}
