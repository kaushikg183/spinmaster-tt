import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import volleyball from './volleyball.mjs';

const point = (state, team) => volleyball.apply(state, `point-${team}`);
function rallies(state, team, count) {
  for (let i = 0; i < count; i++) state = point(state, team);
  return state;
}
function alternating(state, count) {
  for (let i = 0; i < count; i++) {
    state = point(point(state, 0), 1);
  }
  return state;
}
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
const newMatch = (config = {}) => volleyball.create({ teams: ['Falcons', 'Eagles'], ...config });

test('default standard format; names and selectors accept numbers or strings', () => {
  const model = newMatch();
  assert.equal(volleyball.id, 'volleyball');
  assert.equal(model.bestOf, 5);
  assert.equal(model.regularPoints, 25);
  assert.equal(model.setsToWin, 3);
  assert.equal(model.server, 0);
  assert.equal(volleyball.create({ bestOf: '3', regularPoints: '21', firstServe: '1' }).setsToWin, 2);
  assert.equal(volleyball.create({ bestOf: 3, regularPoints: 21, firstServe: 1 }).server, 1);
  assert.equal(volleyball.create({ bestOf: 8, regularPoints: null, firstServe: false }).firstServe, 0);
  assert.deepEqual(volleyball.create({ teams: ['', '  B  '] }).teams, ['Team 1', 'B']);
  assert.deepEqual(volleyball.view(model).scores, ['0', '0']);
  assert.deepEqual(volleyball.view(model).subscores, ['0 sets', '0 sets']);
});

test('points scored on any rally, receiving team rotates once on side-out', () => {
  const s0 = deepFreeze(newMatch({ firstServe: '1' }));
  const s1 = point(s0, 1);
  assert.deepEqual(s1.points, [0, 1]);
  assert.equal(s1.server, 1);
  assert.deepEqual(s1.rotation, [0, 0]);
  const s2 = point(deepFreeze(s1), 0);
  assert.deepEqual(s2.points, [1, 1]);
  assert.equal(s2.server, 0);
  assert.deepEqual(s2.rotation, [1, 0]);
  assert.deepEqual(s2.sideOuts, [1, 0]);
  const s3 = point(deepFreeze(s2), 0);
  assert.deepEqual(s3.rotation, [1, 0]);
  assert.deepEqual(s3.totalPoints, [2, 1]);
  assert.deepEqual(s0.points, [0, 0]);
  assert.deepEqual(s0.rotation, [0, 0]);
});

test('rotation wraps modulo six; receiving team rotates independently', () => {
  let s = newMatch();
  for (let i = 0; i < 6; i++) s = point(point(s, 1), 0);
  assert.deepEqual(s.rotation, [0, 0]);
  assert.deepEqual(s.sideOuts, [6, 6]);
});

test('best-of-5 closes after three sets; no inputs after completion', () => {
  let s = newMatch();
  s = rallies(s, 0, 25);
  assert.deepEqual(s.sets, [1, 0]);
  assert.deepEqual(s.points, [0, 0]);
  assert.equal(s.server, 1);
  s = rallies(s, 0, 50);
  assert.equal(s.completed, true);
  assert.equal(s.winner, 0);
  assert.deepEqual(s.points, [25, 0]);
  assert.deepEqual(s.sets, [3, 0]);
  assert.equal(s.setHistory.length, 3);
  assert.equal(volleyball.view(s).winner, 0);
  assert.deepEqual(volleyball.actions(s), []);
  assert.equal(point(s, 1), s);
  assert.equal(volleyball.apply(s, 'timeout-0'), s);
});

test('set deuce extends until a two-point lead', () => {
  let s = alternating(newMatch(), 24);
  assert.deepEqual(s.points, [24, 24]);
  assert.match(volleyball.view(s).status, /Deuce/);
  s = point(s, 0);
  assert.equal(s.setNumber, 1);
  assert.deepEqual(s.points, [25, 24]);
  assert.match(volleyball.view(s).status, /Set point/);
  s = point(s, 1);
  s = rallies(s, 1, 2);
  assert.deepEqual(s.sets, [0, 1]);
  assert.deepEqual(s.setHistory[0].points, [25, 27]);
  assert.deepEqual(s.points, [0, 0]);
});

test('best-of-3 custom 21-point sets; deciding set always 15', () => {
  let s = newMatch({ bestOf: '3', regularPoints: '21' });
  s = rallies(s, 0, 20);
  assert.equal(s.setNumber, 1);
  s = point(s, 0);
  assert.deepEqual(s.sets, [1, 0]);
  s = rallies(s, 1, 21);
  assert.equal(s.setNumber, 3);
  assert.equal(volleyball.view(s).stats.find(x => x.label === 'Set target').value, '15');
  s = alternating(s, 14);
  s = point(s, 0);
  assert.equal(s.completed, false);
  assert.match(volleyball.view(s).status, /Match point/);
  s = point(s, 0);
  assert.equal(s.completed, true);
  assert.equal(s.winner, 0);
  assert.deepEqual(s.sets, [2, 1]);
  assert.deepEqual(s.points, [16, 14]);
  assert.deepEqual(s.setHistory.map(x => x.points), [[21, 0], [0, 21], [16, 14]]);
});

test('best-of-5 fifth set starts at 2–2 and uses fresh toss adjustment', () => {
  let s = newMatch({ firstServe: 1 });
  for (const team of [0, 1, 0, 1]) s = rallies(s, team, 25);
  assert.deepEqual(s.sets, [2, 2]);
  assert.equal(s.setNumber, 5);
  assert.equal(s.server, 1);
  assert.equal(volleyball.actions(s).some(a => a.id === 'serve-0'), true);
  s = volleyball.apply(s, 'serve-0');
  assert.equal(s.server, 0);
  assert.deepEqual(s.rotation, [0, 0]);
  s = point(s, 1);
  assert.equal(volleyball.apply(s, 'serve-0'), s);
  s = rallies(s, 1, 14);
  assert.equal(s.completed, true);
  assert.equal(s.winner, 1);
  assert.deepEqual(s.sets, [2, 3]);
});

test('two timeouts per set and timeout/rotation reset on set change', () => {
  let s = newMatch();
  s = volleyball.apply(s, 'timeout-0');
  s = volleyball.apply(deepFreeze(s), 'timeout-0');
  assert.deepEqual(s.timeouts, [2, 0]);
  assert.equal(volleyball.apply(s, 'timeout-0'), s);
  assert.equal(volleyball.actions(s).some(a => a.id === 'timeout-0'), false);
  s = point(s, 1);
  s = rallies(s, 0, 25);
  assert.deepEqual(s.timeouts, [0, 0]);
  assert.deepEqual(s.rotation, [0, 0]);
});

test('first server can change before opening rally, alternates next set', () => {
  let s = volleyball.apply(newMatch(), 'serve-1');
  assert.equal(s.server, 1);
  assert.equal(s.firstServe, 1);
  s = rallies(s, 1, 25);
  assert.equal(s.setNumber, 2);
  assert.equal(s.server, 0);
  assert.equal(volleyball.apply(s, 'serve-1'), s);
  assert.ok(!volleyball.actions(s).some(a => a.id.startsWith('serve-')));
});

test('invalid IDs are safe no-ops, state is JSON round-trip compatible', () => {
  const s = deepFreeze(newMatch());
  for (const id of ['', 'point-2', 'point-X', null, 'serve-0', 'timeout-2'])
    assert.equal(volleyball.apply(s, id), s);
  const restored = JSON.parse(JSON.stringify(point(s, 0)));
  assert.deepEqual(volleyball.view(restored).scores, ['1', '0']);
  assert.equal(volleyball.view(restored).completed, false);
  assert.ok(volleyball.view(restored).history.length >= 2);
});
