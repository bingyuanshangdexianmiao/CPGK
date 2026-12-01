import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, speakers, advance, vote, abstain } from '../scripts/features/undercover/rules.mjs';

const game = (ids = ['a', 'b', 'c', 'd']) => createGame(ids, '苹果', '梨');

function openBallot(state) {
  for (const [i, id] of speakers(state).entries()) {
    assert.equal(state.phase, 'speaking');
    assert.equal(state.turn, i);
    assert.equal(speakers(state)[state.turn], id);
    state = advance(state);
  }
  assert.equal(state.phase, 'voting');
  return state;
}

function voteOut(state, target) {
  const other = state.alive.find(id => id !== target);
  for (const id of state.alive) state = vote(state, id, id === target ? other : target);
  return state;
}

test('setup copies the roster in order and each position can be the one spy', t => {
  const ids = ['z', 'a', 'x'];
  const random = t.mock.method(Math, 'random');
  for (const [i, id] of ids.entries()) {
    random.mock.mockImplementation(() => (i + 0.5) / ids.length);
    const state = game(ids);
    assert.deepEqual(state, { ids, alive: ids, spy: id, civilianWord: '苹果', spyWord: '梨', round: 1,
      turn: 0, phase: 'speaking', votes: {}, runoff: null, lastResult: null, winner: null });
    assert.notEqual(ids, state.ids);
    assert.notEqual(ids, state.alive);
  }
});

test('invalid rosters cannot start', () => {
  for (const ids of [null, [], ['a', 'b'], ['a', 'b', 'a'], ['a', 'b', '']]) {
    assert.throws(() => game(ids));
  }
});

test('speaking and voting are separate phases; only a first valid ballot is recorded', () => {
  const start = game();
  const before = structuredClone(start);
  assert.throws(() => vote(start, 'a', 'b'));
  const voting = openBallot(start);
  assert.deepEqual(start, before);
  assert.throws(() => advance(voting));
  const partial = vote(voting, 'd', 'a');
  for (const [voter, target] of [['a', 'a'], ['?', 'a'], ['a', '?'], ['d', 'c']]) {
    assert.throws(() => vote(partial, voter, target));
  }
  assert.deepEqual(partial.votes, { d: 'a' });
  assert.equal(partial.phase, 'voting');
  assert.equal(partial.lastResult, null);
  assert.deepEqual(voting.votes, {});
});

function tiedBallot() {
  let state = openBallot({ ...game(), spy: 'c' });
  state = vote(vote(vote(state, 'a', 'c'), 'b', 'd'), 'c', 'd');
  const before = structuredClone(state);
  const next = vote(state, 'd', 'c');
  assert.deepEqual(state, before);
  return next;
}

test('a tie starts candidate speeches in the same round; every survivor votes on those candidates', () => {
  const tied = tiedBallot();
  assert.deepEqual(tied.lastResult, { round: 1, counts: { a: 0, b: 0, c: 2, d: 2 }, eliminated: null });
  assert.deepEqual(tied.alive, tied.ids);
  assert.deepEqual(tied.votes, {});
  assert.deepEqual(tied.runoff, ['c', 'd']);
  assert.deepEqual(speakers(tied), ['c', 'd']);
  assert.equal(tied.round, 1);
  let state = openBallot(tied);
  assert.throws(() => vote(state, 'a', 'b'));
  assert.throws(() => vote(state, 'c', 'c'));
  state = vote(vote(state, 'c', 'd'), 'd', 'c');
  assert.equal(state.phase, 'voting');
  state = vote(vote(state, 'a', 'c'), 'b', 'c');
  assert.deepEqual(state.lastResult, { round: 1, counts: { a: 0, b: 0, c: 3, d: 1 }, eliminated: 'c' });
  assert.equal(state.winner, 'civilian');
  assert.equal(state.phase, 'finished');
  assert.equal(state.runoff, null);
});

test('a second tie skips elimination and restores all speakers and targets next round', () => {
  let state = openBallot(tiedBallot());
  for (const [id, target] of [['a', 'd'], ['b', 'c'], ['c', 'd'], ['d', 'c']]) state = vote(state, id, target);
  assert.deepEqual(state.lastResult, { round: 1, counts: { a: 0, b: 0, c: 2, d: 2 }, eliminated: null });
  assert.equal(state.round, 2);
  assert.equal(state.winner, null);
  assert.equal(state.runoff, null);
  assert.deepEqual(state.alive, state.ids);
  assert.deepEqual(speakers(state), state.alive);
  assert.deepEqual(state.votes, {});
  assert.equal(vote(openBallot(state), 'c', 'a').phase, 'voting');
});

test('eliminating a civilian preserves speaker order, excludes dead players, then spy wins at two', () => {
  const start = game();
  const civilians = start.ids.filter(id => id !== start.spy);
  const next = voteOut(openBallot(start), civilians[1]);
  assert.deepEqual(next.ids, start.ids);
  assert.deepEqual(next.alive, start.ids.filter(id => id !== civilians[1]));
  assert.equal(next.lastResult.eliminated, civilians[1]);
  assert.equal(next.round, 2);
  assert.equal(next.winner, null);
  const voting = openBallot(next);
  assert.throws(() => vote(voting, civilians[1], start.spy));
  assert.throws(() => vote(voting, start.spy, civilians[1]));
  const end = voteOut(voting, civilians[0]);
  assert.deepEqual(end.alive, start.ids.filter(id => id === start.spy || id === civilians[2]));
  assert.equal(end.phase, 'finished');
  assert.equal(end.winner, 'spy');
  assert.equal(end.round, 2);
  assert.equal(end.lastResult.round, 2);
  assert.throws(() => advance(end));
  assert.throws(() => vote(end, start.spy, civilians[2]));
});

test('abstain records null and a full abstention skips directly to the next round', () => {
  let state = openBallot(game());
  for (const id of state.alive) state = abstain(state, id);
  assert.equal(state.phase, 'speaking');
  assert.equal(state.round, 2);
  assert.deepEqual(state.lastResult, {
    round: 1,
    counts: { a: 0, b: 0, c: 0, d: 0 },
    eliminated: null,
    noVotes: true
  });
  assert.equal(state.runoff, null);
  assert.deepEqual(state.votes, {});
});

test('partial abstention still counts valid votes and can eliminate a player', () => {
  let state = openBallot({ ...game(), spy: 'd' });
  state = abstain(state, 'a');
  state = vote(state, 'b', 'c');
  state = vote(state, 'c', 'b');
  state = vote(state, 'd', 'b');
  assert.equal(state.lastResult.eliminated, 'b');
  assert.deepEqual(state.lastResult.counts, { a: 0, b: 2, c: 1, d: 0 });
});

test('abstain validates phase, liveness, and duplicate ballots', () => {
  const start = game();
  assert.throws(() => abstain(start, 'a'));
  let state = openBallot(start);
  state = abstain(state, 'a');
  assert.throws(() => abstain(state, 'a'));
  assert.throws(() => abstain(state, '?'));
});

test('eliminating the spy wins even when exactly two remain; object-key IDs count normally', () => {
  const start = game(['__proto__', 'constructor', 'toString']);
  const end = voteOut(openBallot(start), start.spy);
  assert.equal(end.phase, 'finished');
  assert.equal(end.winner, 'civilian');
  assert.equal(end.round, 1);
  assert.equal(end.lastResult.eliminated, start.spy);
  assert.equal(end.lastResult.counts[start.spy], 2);
  assert.equal(end.alive.includes(start.spy), false);
  assert.deepEqual(Object.keys(end.lastResult.counts), start.ids);
});
