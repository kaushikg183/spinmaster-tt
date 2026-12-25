import { test } from 'node:test';
import assert from 'node:assert/strict';
import tennis from './tennis.mjs';

const start = (cfg = {}) => tennis.create({ teams: ['Alice', 'Bob'], ...cfg });
const point = (s, i) => {
  const action = tennis.actions(s).find(a => a.team === i);
  assert.ok(action, `cannot award a point to side ${i}: ${tennis.view(s).status}`);
  const after = tennis.apply(s, action.id);
  assert.notStrictEqual(after, s, 'valid point should produce new state');
  return after;
};
function award(s, side, count) {
  for (let i = 0; i < count; i++) s = point(s, side);
  return s;
}
function game(s, side) {
  assert.deepEqual(s.points, [0, 0], 'game fixture must start from zero');
  assert.notDeepEqual(s.games, [6, 6], 'standard game fixture cannot play a tie-break');
  return award(s, side, 4);
}
function games(s, side, count) {
  for (let i = 0; i < count; i++) s = game(s, side);
  return s;
}
const set = (s, side) => games(s, side, 6);
const server = s => tennis.view(s).stats.find(v => v.label === 'Server')?.value;
const tbStart = s => {
  for (let i = 0; i < 6; i++) {
    s = game(s, 0);
    s = game(s, 1);
  }
  assert.deepEqual(s.games, [6, 6]);
  return s;
};

test('engine contract, string and numeric settings, and fallback player names', () => {
  assert.equal(tennis.id, 'tennis');
  assert.equal(tennis.name, 'Tennis');
  assert.ok(tennis.description);
  assert.equal(tennis.settings.find(s => s.id === 'bestOf').default, '3');
  assert.equal(tennis.settings.find(s => s.id === 'firstServer').default, '0');
  assert.equal(start({ bestOf: '5' }).bestOf, 5);
  assert.equal(start({ bestOf: 5 }).bestOf, 5);
  assert.equal(start({ bestOf: 1 }).bestOf, 3);
  assert.equal(start({ firstServer: '1' }).firstServer, 1);
  assert.equal(start({ firstServer: 1 }).firstServer, 1);
  assert.equal(start({ firstServer: 'invalid' }).firstServer, 0);
  assert.deepEqual(tennis.create().teams, ['Player 1', 'Player 2']);
  assert.deepEqual(tennis.create(null).teams, ['Player 1', 'Player 2']);
  assert.deepEqual(tennis.create({ teams: ['  Team A  ', ''] }).teams, ['Team A', 'Player 2']);
  assert.deepEqual(tennis.actions(start()).map(a => a.team), [0, 1]);
  assert.deepEqual(tennis.view(start()).scores, ['0', '0']);
});

test('love / 15 / 30 / 40, game completion and point statistics', () => {
  let s = start();
  assert.equal(server(s), 'Alice');
  s = point(s, 0);
  assert.deepEqual(tennis.view(s).scores, ['15', '0']);
  s = point(s, 1);
  assert.deepEqual(tennis.view(s).scores, ['15', '15']);
  s = point(s, 0);
  assert.deepEqual(tennis.view(s).scores, ['30', '15']);
  s = point(s, 0);
  assert.deepEqual(tennis.view(s).scores, ['40', '15']);
  s = point(s, 0);
  assert.deepEqual(s.games, [1, 0]);
  assert.deepEqual(s.pointsWon, [4, 1]);
  assert.deepEqual(tennis.view(s).scores, ['0', '0']);
  assert.equal(server(s), 'Bob');
  assert.match(tennis.view(s).subscores[1], /SERVE/);
});

test('deuce and advantage repeatedly revert without prematurely awarding a game', () => {
  let s = award(award(start(), 0, 3), 1, 3);
  assert.deepEqual(tennis.view(s).scores, ['40', '40']);
  assert.match(tennis.view(s).status, /Deuce/);
  s = point(s, 0);
  assert.deepEqual(tennis.view(s).scores, ['AD', '40']);
  assert.match(tennis.view(s).status, /Advantage Alice/);
  s = point(s, 1);
  assert.deepEqual(s.points, [3, 3]);
  assert.match(tennis.view(s).status, /Deuce/);
  s = point(s, 1);
  assert.deepEqual(tennis.view(s).scores, ['40', 'AD']);
  s = point(s, 0);
  assert.deepEqual(s.points, [3, 3]);
  s = award(s, 1, 2);
  assert.deepEqual(s.points, [0, 0]);
  assert.deepEqual(s.games, [0, 1]);
  assert.deepEqual(s.pointsWon, [5, 7]);
});

test('win set at 6–4 but not 6–5, and finish at 7–5', () => {
  let s = start();
  s = games(s, 1, 4);
  s = games(s, 0, 6);
  assert.deepEqual(s.sets, [1, 0]);
  assert.deepEqual(s.completedSets[0], { winner: 0, games: [6, 4], tieBreak: null });
  assert.deepEqual(s.games, [0, 0]);
  s = games(s, 0, 5);
  s = games(s, 1, 5);
  s = game(s, 0);
  assert.deepEqual(s.games, [6, 5]);
  assert.deepEqual(s.sets, [1, 0]);
  s = game(s, 0);
  assert.equal(s.completed, true);
  assert.deepEqual(s.completedSets[1].games, [7, 5]);
  assert.deepEqual(tennis.view(s).scores, ['2', '0']);
});

test('best of 3 ends exactly at 2 sets and matches winner status', () => {
  let s = set(start(), 1);
  assert.equal(s.completed, false);
  s = set(s, 0);
  assert.deepEqual(s.sets, [1, 1]);
  assert.equal(s.completed, false);
  s = set(s, 1);
  assert.deepEqual(s.sets, [1, 2]);
  assert.equal(s.winner, 1);
  assert.equal(s.completed, true);
  const v = tennis.view(s);
  assert.equal(v.winner, 1);
  assert.match(v.status, /Bob won/);
  assert.deepEqual(v.scores, ['1', '2']);
  assert.deepEqual(tennis.actions(s), []);
  assert.strictEqual(tennis.apply(s, 'point-1'), s);
  assert.equal(server(s), '—');
});

test('best of 5 remains live at 2–2 and finishes on the fifth set', () => {
  let s = start({ bestOf: '5' });
  for (const side of [0, 1, 1, 0]) s = set(s, side);
  assert.equal(s.completed, false);
  assert.deepEqual(s.sets, [2, 2]);
  assert.match(tennis.view(s).status, /Set 5/);
  s = set(s, 0);
  assert.equal(s.completed, true);
  assert.deepEqual(s.sets, [3, 2]);
  assert.equal(s.winner, 0);
  assert.deepEqual(tennis.view(s).scores, ['3', '2']);
  assert.equal(s.completedSets.length, 5);
});

test('tiebreak at six games all, two-point margin, final set 7–6', () => {
  let s = tbStart(start());
  assert.match(tennis.view(s).status, /Tie-break/);
  assert.deepEqual(tennis.view(s).scores, ['0', '0']);
  for (let i = 0; i < 6; i++) {
    s = point(s, 0);
    s = point(s, 1);
  }
  assert.deepEqual(tennis.view(s).scores, ['6', '6']);
  s = point(s, 0);
  assert.deepEqual(tennis.view(s).scores, ['7', '6']);
  assert.deepEqual(s.sets, [0, 0]);
  s = point(s, 1);
  s = award(s, 0, 2);
  assert.deepEqual(s.completedSets[0], { winner: 0, games: [7, 6], tieBreak: [9, 7] });
  assert.deepEqual(s.sets, [1, 0]);
  assert.deepEqual(s.games, [0, 0]);
  assert.deepEqual(s.points, [0, 0]);
  assert.equal(tennis.view(s).stats.find(v => v.label === 'Set 1').value, '7–6 (TB 9–7)');
});

test('tiebreak can end 7–0 and server alternates 1, 2, 2 ... then switches next set', () => {
  for (const firstServer of [0, 1]) {
    const expected = firstServer === 0 ? ['Alice', 'Bob'] : ['Bob', 'Alice'];
    let s = tbStart(start({ firstServer }));
    const order = [0, 1, 1, 0, 0, 1, 1];
    for (let i = 0; i < order.length; i++) {
      assert.equal(server(s), expected[order[i]], `next server at breaker point ${i + 1}`);
      s = point(s, 0);
    }
    assert.deepEqual(s.completedSets[0], { winner: 0, games: [7, 6], tieBreak: [7, 0] });
    assert.equal(server(s), expected[1]);
    s = game(s, 1);
    assert.equal(server(s), expected[0]);
  }
});

test('serve carries between ordinary sets and does not reset to the initial server', () => {
  let s = start({ firstServer: 1 });
  s = games(s, 0, 5);
  s = game(s, 1);
  s = game(s, 0); // seven games total; Bob served first, Alice should next serve.
  assert.deepEqual(s.completedSets[0].games, [6, 1]);
  assert.equal(server(s), 'Alice');
  s = game(s, 0);
  assert.equal(server(s), 'Bob');
});

test('invalid actions / malformed state are not mutated; serialized state continues safely', () => {
  const s = start();
  assert.strictEqual(tennis.apply(s, 'bogus'), s);
  assert.strictEqual(tennis.apply(s, ''), s);
  assert.strictEqual(tennis.apply(s, 0), s);
  assert.deepEqual(s.points, [0, 0]);
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.points));
  const next = point(s, 1);
  assert.deepEqual(next.points, [0, 1]);
  assert.deepEqual(s.points, [0, 0]);
  const restored = JSON.parse(JSON.stringify(next));
  assert.deepEqual(tennis.view(restored), tennis.view(next));
  const updated = point(restored, 0);
  assert.deepEqual(updated.points, [1, 1]);
  assert.deepEqual(restored.points, [0, 1]);
  assert.equal(Object.isFrozen(restored), false, 'engine must not freeze caller input');
  const malformed = { ...restored, points: [9, -1] };
  assert.strictEqual(tennis.apply(malformed, 'point-0'), malformed);
  assert.deepEqual(tennis.actions(malformed), []);
  assert.match(tennis.view(malformed).status, /Invalid/);
  assert.match(tennis.view(undefined).status, /Invalid/);
  const impossible = JSON.parse(JSON.stringify(s));
  impossible.sets[0] = 2;
  assert.strictEqual(tennis.apply(impossible, 'point-0'), impossible);
});

test('history is capped on marathon deuce and point totals continue counting', () => {
  let s = award(award(start(), 0, 3), 1, 3);
  for (let i = 0; i < 250; i++) {
    s = point(s, 0);
    s = point(s, 1);
  }
  assert.deepEqual(s.points, [3, 3]);
  assert.deepEqual(s.pointsWon, [253, 253]);
  assert.equal(s.history.length, 200);
  assert.equal(tennis.view(s).history.length, 200);
  assert.match(tennis.view(s).status, /Deuce/);
});

test('extended tie-break reaches 100+ points with a correct two point finish', () => {
  let s = tbStart(start());
  for (let i = 0; i < 101; i++) {
    s = point(s, 0);
    s = point(s, 1);
  }
  assert.deepEqual(tennis.view(s).scores, ['101', '101']);
  s = award(s, 1, 2);
  assert.deepEqual(s.completedSets[0], { winner: 1, games: [6, 7], tieBreak: [101, 103] });
  assert.equal(s.completed, false);
  assert.equal(server(s), 'Bob');
});

test('match-ending tie-break records the final set and stops all further action', () => {
  let s = set(start(), 0);
  s = tbStart(s);
  s = award(s, 0, 7);
  assert.equal(s.completed, true);
  assert.equal(s.winner, 0);
  assert.deepEqual(s.sets, [2, 0]);
  assert.deepEqual(s.completedSets.at(-1), { winner: 0, games: [7, 6], tieBreak: [7, 0] });
  assert.deepEqual(tennis.view(s).scores, ['2', '0']);
  assert.equal(tennis.view(s).stats.find(v => v.label === 'Set 2').value, '7–6 (TB 7–0)');
  assert.deepEqual(tennis.actions(s), []);
});

test('action list is isolated from caller array edits', () => {
  const s = start();
  const items = tennis.actions(s);
  items.length = 0;
  assert.equal(tennis.actions(s).length, 2);
  assert.deepEqual(tennis.actions(s).map(a => a.team), [0, 1]);
});
