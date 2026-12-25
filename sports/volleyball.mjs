// Indoor volleyball, rally-point scoring. Standard FIVB format with optional
// local best-of-3 and 21-point regular sets. No point ceiling; win by two.
// The root app owns undo, persistence and display.
const MAX_TIMEOUTS = 2;
const DECIDING_TARGET = 15;

function choice(value, choices, fallback) {
  const number = (typeof value === 'number' || typeof value === 'string')
    && String(value).trim() !== '' ? Number(value) : NaN;
  return choices.includes(number) ? number : fallback;
}

function teamName(teams, index) {
  return typeof teams?.[index] === 'string' && teams[index].trim()
    ? teams[index].trim() : `Team ${index + 1}`;
}

const settings = [
  {
    id: 'bestOf', label: 'Match format',
    options: [{ value: '3', label: 'Best of 3 sets' }, { value: '5', label: 'Best of 5 sets' }],
    default: '5',
  },
  {
    id: 'regularPoints', label: 'Regular set points',
    options: [{ value: '21', label: '21 points (custom)' }, { value: '25', label: '25 points (standard)' }],
    default: '25',
  },
  {
    id: 'firstServe', label: 'First serve',
    options: [{ value: '0', label: 'Team 1' }, { value: '1', label: 'Team 2' }],
    default: '0',
  },
];

function create(config = {}) {
  const teams = [teamName(config.teams, 0), teamName(config.teams, 1)];
  const bestOf = choice(config.bestOf, [3, 5], 5);
  const regularPoints = choice(config.regularPoints, [21, 25], 25);
  const firstServe = choice(config.firstServe, [0, 1], 0);
  return {
    teams, bestOf, regularPoints, firstServe, setsToWin: (bestOf + 1) / 2,
    setNumber: 1, points: [0, 0], sets: [0, 0], setHistory: [],
    server: firstServe, rotation: [0, 0], timeouts: [0, 0],
    totalPoints: [0, 0], sideOuts: [0, 0], completed: false, winner: null,
    history: [`Set 1: ${teams[firstServe]} serves first`],
  };
}

function target(state) {
  return state.setNumber === state.bestOf ? DECIDING_TARGET : state.regularPoints;
}

function setIsWon(points, team, pointTarget) {
  return points[team] >= pointTarget && points[team] - points[1 - team] >= 2;
}

function canWinNext(state, team) {
  return state.points[team] + 1 >= target(state)
    && state.points[team] + 1 - state.points[1 - team] >= 2;
}

function atSetStart(state) {
  return state.points[0] === 0 && state.points[1] === 0;
}

function canChooseFirstServer(state) {
  // Regular sets alternate first service; a deciding set has a fresh toss.
  // Allow a correction before the first rally of the opening/deciding set.
  return atSetStart(state) && (state.setNumber === 1 || state.setNumber === state.bestOf);
}

function actions(state) {
  if (state.completed) return [];
  const list = [0, 1].map(team => ({
    id: `point-${team}`, label: '+1 Point', team, variant: 'primary',
  }));
  for (const team of [0, 1]) {
    if (state.timeouts[team] < MAX_TIMEOUTS) {
      list.push({
        id: `timeout-${team}`, label: `Timeout (${MAX_TIMEOUTS - state.timeouts[team]} left)`,
        team, variant: 'secondary',
      });
    }
  }
  if (canChooseFirstServer(state)) {
    const team = 1 - state.server;
    list.push({
      id: `serve-${team}`, label: `Choose ${state.teams[team]} to serve first`,
      team: null, variant: 'secondary',
    });
  }
  return list;
}

function apply(state, actionId) {
  if (state.completed || typeof actionId !== 'string') return state;
  const match = /^(point|timeout|serve)-([01])$/.exec(actionId);
  if (!match) return state;
  const [, type, rawTeam] = match;
  const team = Number(rawTeam), other = 1 - team;
  const name = state.teams[team];

  if (type === 'serve') {
    if (!canChooseFirstServer(state) || team === state.server) return state;
    return {
      ...state, server: team,
      firstServe: state.setNumber === 1 ? team : state.firstServe,
      history: [...state.history, `Set ${state.setNumber}: ${name} chosen to serve first`],
    };
  }
  if (type === 'timeout') {
    if (state.timeouts[team] >= MAX_TIMEOUTS) return state;
    const timeouts = [...state.timeouts];
    timeouts[team] += 1;
    return {
      ...state, timeouts,
      history: [...state.history, `Set ${state.setNumber}: ${name} timeout (${MAX_TIMEOUTS - timeouts[team]} left)`],
    };
  }
  const points = [...state.points], rotation = [...state.rotation];
  const totalPoints = [...state.totalPoints], sideOuts = [...state.sideOuts];
  points[team] += 1;
  totalPoints[team] += 1;
  const sideOut = state.server !== team;
  if (sideOut) {
    rotation[team] = (rotation[team] + 1) % 6;
    sideOuts[team] += 1;
  }
  const history = [...state.history,
    `Set ${state.setNumber}: ${name} +1 (${points.join('–')})${sideOut ? ' · side-out' : ''}`];
  const next = {
    ...state, points, rotation, totalPoints, sideOuts, server: team, history,
  };

  if (!setIsWon(points, team, target(state))) return next;

  const sets = [...state.sets];
  sets[team] += 1;
  const setHistory = [...state.setHistory, { set: state.setNumber, points: [...points], winner: team }];
  history.push(`Set ${state.setNumber} won by ${name} (${points.join('–')})`);

  if (sets[team] >= state.setsToWin) {
    history.push(`Match won by ${name} (${sets.join('–')} sets)`);
    return { ...next, sets, setHistory, completed: true, winner: team };
  }
  const setNumber = state.setNumber + 1;
  const server = (state.firstServe + setNumber - 1) % 2;
  history.push(`Set ${setNumber}: ${state.teams[server]} serves first${setNumber === state.bestOf ? ' (adjust after coin toss)' : ''}`);
  return {
    ...next, sets, setHistory, setNumber, points: [0, 0], server,
    rotation: [0, 0], timeouts: [0, 0],
  };
}

function view(state) {
  const setLabel = `Set ${state.setNumber}${state.setNumber === state.bestOf ? ' (deciding)' : ''}`;
  let status = state.completed
    ? `${state.teams[state.winner]} wins the match ${state.sets.join('–')}`
    : `${setLabel} · To ${target(state)}, win by two · ${state.teams[state.server]} serving`;
  if (!state.completed) {
    const setPoint = [0, 1].find(team => canWinNext(state, team));
    if (setPoint !== undefined) {
      status += ` · ${state.sets[setPoint] === state.setsToWin - 1 ? 'Match' : 'Set'} point: ${state.teams[setPoint]}`;
    } else if (state.points[0] >= target(state) - 1 && state.points[1] >= target(state) - 1) {
      status += ' · Deuce';
    }
  }
  const stats = [
    { label: 'Current set', value: String(state.setNumber) },
    { label: 'Set target', value: String(target(state)) },
    { label: 'Serving', value: state.completed ? 'Match complete' : state.teams[state.server] },
    { label: 'Rotation steps (this set)', value: state.rotation.map(n => String(n)).join(' / ') },
    { label: 'Timeouts left (this set)', value: state.timeouts.map(n => MAX_TIMEOUTS - n).join(' / ') },
    { label: 'Total rally points', value: state.totalPoints.join(' / ') },
    { label: 'Side-outs', value: state.sideOuts.join(' / ') },
    ...(state.setHistory.length
      ? [{ label: 'Completed sets', value: state.setHistory.map(s => s.points.join('–')).join(' • ') }]
      : []),
  ];
  return {
    scores: state.points.map(String),
    subscores: state.sets.map(n => `${n} set${n === 1 ? '' : 's'}`),
    status, stats, history: [...state.history],
    winner: state.winner, completed: state.completed,
  };
}

export default {
  id: 'volleyball', name: 'Volleyball',
  description: 'Rally scoring, best-of-three or five sets, 21/25-point regular sets, 15-point deciding set, serving, rotation and timeouts.',
  settings, create, actions, apply, view,
};
