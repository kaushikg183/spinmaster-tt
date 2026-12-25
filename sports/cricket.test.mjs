import assert from 'node:assert/strict';
import test from 'node:test';
import cricket from './cricket.mjs';

const make = (config = {}) => cricket.create({ teams: ['India', 'Australia'], ...config });
const apply = (state, ...ids) => ids.reduce((s, id) => cricket.apply(s, id), state);
const stat = (state, name) => cricket.view(state).stats.find(s => s.label === name)?.value;

test('settings and initial view respect string settings and user teams', () => {
  const state = make({ overs: '20', maxWickets: '5' });
  const result = cricket.view(state);
  assert.equal(cricket.id, 'cricket');
  assert.deepEqual(cricket.settings[0].options.map(x => x.value), ['1','2','3','5','6','8','10','15','20','30','50']);
  assert.equal(state.overs, 20);
  assert.equal(state.maxWickets, 5);
  assert.deepEqual(result.scores, ['0/0', '0/0']);
  assert.deepEqual(result.subscores, ['0.0 / 20 overs', 'Yet to bat']);
  assert.match(result.status, /India batting/);
  assert.equal(stat(state, 'Balls left'), '120');
  assert.equal(stat(state, 'Current run rate'), '—');
  assert.equal(result.completed, false);
  assert.equal(result.winner, null);
  assert.equal(cricket.actions(state).length, 10);
  assert.ok(cricket.actions(state).every(a => a.team === 0));
});

test('batting first selection switches action ownership', () => {
  const initial = make({ battingFirst: '1', maxWickets: 1 });
  assert.ok(cricket.actions(initial).every(a => a.team === 1));
  const next = apply(initial, 'run-4', 'wicket');
  assert.deepEqual(cricket.view(next).scores, ['0/0', '4/1']);
  assert.equal(next.batting, 0);
  assert.equal(next.target, 5);
  assert.ok(cricket.actions(next).every(a => a.team === 0));
});

test('all legal scoring actions, wickets and over notation', () => {
  let state = make();
  state = apply(state, 'run-0', 'run-1', 'run-2', 'run-3', 'run-4');
  assert.equal(state.innings[0].legalBalls, 5);
  assert.equal(state.innings[0].runs, 10);
  assert.match(cricket.view(state).subscores[0], /^0\.5/);
  state = apply(state, 'run-5');
  assert.match(cricket.view(state).subscores[0], /^1\.0/);
  state = apply(state, 'run-6', 'wicket');
  assert.deepEqual(cricket.view(state).scores, ['21/1', '0/0']);
  assert.equal(state.innings[0].legalBalls, 8);
  assert.equal(stat(state, 'Current run rate'), '15.75');
  assert.match(state.history.at(-1), /Wicket/);
});

test('wides and no-balls add one each without using legal deliveries', () => {
  const state = apply(make(), 'wide', 'no-ball', 'wide', 'run-4', 'run-0');
  assert.equal(state.innings[0].runs, 7);
  assert.equal(state.innings[0].legalBalls, 2);
  assert.equal(state.innings[0].wides, 2);
  assert.equal(state.innings[0].noBalls, 1);
  assert.equal(stat(state, 'Extras'), '3');
  assert.equal(stat(state, 'Current run rate'), '21.00');
  assert.match(cricket.view(state).subscores[0], /^0\.2/);
});

test('limited overs automatically starts second innings but extras do not close first', () => {
  let state = apply(make({ overs: 5 }), ...Array(29).fill('run-1'), 'wide', 'no-ball');
  assert.equal(state.inningsNumber, 1);
  assert.equal(state.innings[0].legalBalls, 29);
  state = apply(state, 'run-0');
  assert.equal(state.inningsNumber, 2);
  assert.equal(state.batting, 1);
  assert.equal(state.target, 32);
  assert.equal(state.innings[0].completed, true);
  assert.equal(state.innings[1].started, true);
  assert.equal(stat(state, 'Required rate'), '6.40');
  assert.match(cricket.view(state).status, /Australia need 32 runs from 30 balls/);
});

test('first innings ends early at configured wickets; chase wins immediately by remaining wickets', () => {
  const state = apply(make({ maxWickets: '2' }), 'run-4', 'wicket', 'run-1', 'wicket');
  assert.equal(state.target, 6);
  const partial = apply(state, 'run-4', 'wicket');
  assert.equal(cricket.view(partial).completed, false);
  const won = apply(partial, 'wide', 'no-ball');
  const result = cricket.view(won);
  assert.equal(result.completed, true);
  assert.equal(result.winner, 1);
  assert.match(result.status, /Australia win by 1 wicket/);
  assert.deepEqual(result.scores, ['5/2', '6/1']);
  assert.equal(won.innings[1].legalBalls, 2);
  assert.deepEqual(cricket.actions(won), []);
  assert.strictEqual(cricket.apply(won, 'run-6'), won);
});

test('batting first wins by runs after chasing side runs out of wickets', () => {
  const state = apply(make({ maxWickets: 1 }), 'run-6', 'wicket', 'run-4', 'wicket');
  assert.equal(state.completed, true);
  assert.equal(state.winner, 0);
  assert.match(cricket.view(state).status, /India win by 2 runs/);
});

test('equal scores only tie after the chasing innings ends', () => {
  const state = apply(make({ maxWickets: 1 }), 'run-2', 'wicket', 'run-2');
  assert.equal(state.completed, false);
  assert.equal(state.target, 3);
  const tie = apply(state, 'wicket');
  assert.equal(tie.completed, true);
  assert.equal(tie.winner, null);
  assert.equal(cricket.view(tie).status, 'Match tied');
});

test('chasing side loses on the last legal ball if short of target; equal on last ball ties', () => {
  const setTarget = apply(make({ overs: '5', maxWickets: '10' }), ...Array(30).fill('run-1'));
  const short = apply(setTarget, ...Array(29).fill('run-1'), 'run-0');
  assert.match(cricket.view(short).status, /India win by 1 run/);
  const tie = apply(setTarget, ...Array(30).fill('run-1'));
  assert.equal(cricket.view(tie).status, 'Match tied');
  assert.equal(tie.completed, true);
  assert.equal(tie.winner, null);
});

test('target achieved on final delivery is still a win', () => {
  const target = apply(make(), 'run-1', ...Array(29).fill('run-0'));
  const win = apply(target, ...Array(29).fill('run-0'), 'run-2');
  assert.equal(win.winner, 1);
  assert.equal(win.completed, true);
  assert.equal(win.innings[1].legalBalls, 30);
});

test('immutable scoring, undo-compatible references, invalid actions and persistence', () => {
  const initial = make();
  const snap = JSON.stringify(initial);
  assert.strictEqual(cricket.apply(initial, 'run-7'), initial);
  assert.strictEqual(cricket.apply(initial, 'not-an-action'), initial);
  assert.strictEqual(cricket.apply(initial, null), initial);
  const next = apply(initial, 'run-4');
  assert.notStrictEqual(next, initial);
  assert.notStrictEqual(next.innings, initial.innings);
  assert.notStrictEqual(next.innings[0], initial.innings[0]);
  assert.equal(JSON.stringify(initial), snap);
  const restored = JSON.parse(JSON.stringify(next));
  assert.deepEqual(cricket.view(restored), cricket.view(next));
  assert.deepEqual(apply(restored, 'wide'), apply(next, 'wide'));
  cricket.view(next).history.push('unwanted');
  assert.equal(next.history.length, 1);
});

test('defensive settings and custom team name normalization', () => {
  const state = cricket.create({ teams: ['  India  ', ' '], overs: -1, maxWickets: 'bad', battingFirst: 3 });
  assert.deepEqual(state.teams, ['India', 'Team 2']);
  assert.equal(state.overs, 5);
  assert.equal(state.maxWickets, 10);
  assert.equal(state.battingFirst, 0);
});

test('every legal action is well-formed before and after an innings transition', () => {
  const states = [make(), apply(make({ maxWickets: 1 }), 'wicket')];
  for (const state of states) {
    const options = cricket.actions(state);
    assert.equal(new Set(options.map(a => a.id)).size, options.length);
    assert.ok(options.every(a => ['primary', 'secondary', 'danger'].includes(a.variant)));
    assert.ok(options.every(a => a.team === state.batting));
    for (const a of options) assert.notStrictEqual(cricket.apply(state, a.id), state);
  }
});
