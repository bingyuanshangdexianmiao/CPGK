// Foundry-independent game state; reducers never mutate the supplied snapshot.
export function createGame(ids, civilianWord, spyWord) {
  if (!Array.isArray(ids) || ids.length < 3) throw new Error('At least three players are required');
  civilianWord = civilianWord?.trim(); spyWord = spyWord?.trim();
  if (!civilianWord || !spyWord || civilianWord === spyWord) throw new Error('请输入两个不同的非空提示词。');
  const roster = [...ids];
  if (roster.some(id => typeof id !== 'string' || !id.trim()) || new Set(roster).size !== roster.length) {
    throw new Error('Player IDs must be distinct nonempty strings');
  }
  return {
    ids: roster, alive: [...roster], spy: roster[Math.floor(Math.random() * roster.length)],
    civilianWord, spyWord, round: 1, runoff: null, turn: 0, phase: 'speaking', votes: {}, winner: null, lastResult: null
  };
}

export function speakers(state) {
  return state.runoff ?? state.alive;
}

export function advance(state) {
  if (state.phase !== 'speaking') throw new Error('Not in the speaking phase');
  if (state.turn + 1 < speakers(state).length) return { ...state, turn: state.turn + 1 };
  return { ...state, phase: 'voting', turn: 0 };
}

function resolveBallot(state, votes) {
  const counts = Object.fromEntries(state.alive.map(id => [id, 0]));
  for (const target of Object.values(votes)) if (target !== null) counts[target]++;
  const validVotes = Object.values(votes).filter(target => target !== null).length;
  if (validVotes === 0) {
    const lastResult = { round: state.round, counts, eliminated: null, noVotes: true };
    return { ...state, runoff: null, lastResult, winner: null, phase: 'speaking', round: state.round + 1, turn: 0, votes: {} };
  }
  const max = Math.max(...Object.values(counts));
  const leaders = state.alive.filter(id => counts[id] === max);
  const eliminated = leaders.length === 1 ? leaders[0] : null;
  const lastResult = { round: state.round, counts, eliminated };
  if (eliminated === null && !state.runoff) {
    return { ...state, runoff: leaders, lastResult, phase: 'speaking', turn: 0, votes: {} };
  }
  const alive = state.alive.filter(id => id !== eliminated);
  const winner = eliminated === state.spy ? 'civilian' : alive.length === 2 ? 'spy' : null;
  return {
    ...state, alive, runoff: null, lastResult, winner,
    phase: winner ? 'finished' : 'speaking', round: winner ? state.round : state.round + 1,
    turn: 0, votes: {}
  };
}

function recordVote(state, voter, target) {
  const votes = { ...state.votes, [voter]: target };
  if (Object.keys(votes).length < state.alive.length) return { ...state, votes };
  return resolveBallot(state, votes);
}

export function vote(state, voter, target) {
  if (state.phase !== 'voting') throw new Error('Not in the voting phase');
  if (!state.alive.includes(voter) || !state.alive.includes(target)) throw new Error('Both players must be alive');
  if (state.runoff && !state.runoff.includes(target)) throw new Error('Target must be a runoff candidate');
  if (voter === target) throw new Error('Players cannot vote for themselves');
  if (Object.hasOwn(state.votes, voter)) throw new Error('Player has already voted');
  return recordVote(state, voter, target);
}

export function abstain(state, voter) {
  if (state.phase !== 'voting') throw new Error('Not in the voting phase');
  if (!state.alive.includes(voter)) throw new Error('Player must be alive');
  if (Object.hasOwn(state.votes, voter)) throw new Error('Player has already voted');
  return recordVote(state, voter, null);
}
