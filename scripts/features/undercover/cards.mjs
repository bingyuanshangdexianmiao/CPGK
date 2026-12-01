// Only this projection is attached to a public chat document. Never spread the host state here.
export function board(state) {
  return { round: state.round, turn: state.turn, phase: state.phase,
    alive: [...state.alive], voted: Object.keys(state.votes) };
}
export const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function summary(s, name) {
  const n = id => escape(name(id));
  const rows = ['<strong>谁是卧底</strong>'];
  if (s.lastResult) {
    const {round, counts, eliminated} = s.lastResult;
    rows.push(`第 ${round} 轮计票：${Object.entries(counts).map(([id,count]) => `${n(id)} ${count} 票`).join('，')}。${eliminated ? `${n(eliminated)} 出局。` : '最高票平票，无人出局。'}`);
  }
  if (s.phase === 'finished') rows.push(`${s.winner === 'spy' ? '卧底' : '平民'}胜利！卧底：${n(s.spy)}。平民词：${escape(s.civilianWord)}；卧底词：${escape(s.spyWord)}。`);
  else {
    rows.push(`第 ${s.round} 轮 · 发言顺序：${s.alive.map(n).join(' → ')}`);
    rows.push(s.phase === 'speaking' ? `请 ${n(s.alive[s.turn])} 描述自己的词，不要说出原词。` : `请投给你怀疑的玩家。已收到 ${Object.keys(s.votes).length}/${s.alive.length} 票。`);
  }
  return rows.map(r => `<p>${r}</p>`).join('');
}

export function actions(el, b, userId, hostId, name, send) {
  const area = el.querySelector('.message-content');
  if (!area) return;
  const button = (label, action) => {
    const node = document.createElement('button'); node.type = 'button'; node.textContent = label;
    node.addEventListener('click', async () => { node.disabled = true; try { await action(); } finally { node.disabled = false; } });
    area.append(node);
  };
  if (b.phase === 'speaking' && [b.alive[b.turn],hostId].includes(userId))
    button(userId === hostId ? '主持人：结束当前发言' : '我说完了', () => send('advance'));
  if (b.phase === 'voting' && b.alive.includes(userId) && !b.voted.includes(userId)) {
    const select = document.createElement('select'); select.setAttribute('aria-label','投票对象');
    for (const id of b.alive.filter(id => id !== userId)) select.add(new Option(name(id), id));
    area.append(select); button('确认投票（不可更改）', () => send('vote', select.value));
  }
}
