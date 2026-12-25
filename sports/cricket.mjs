/**
 * Limited-overs team cricket scorer. This records outcomes as announced by
 * the scorer/umpire: bat runs, a wicket on a legal delivery, or a one-run
 * wide/no-ball extra. No player-level, DLS, or Super Over calculations.
 */
const oversOf = balls => `${Math.floor(balls / 6)}.${balls % 6}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const rate = (runs, balls) => balls > 0 ? (runs * 6 / balls).toFixed(2) : '—';
const integerSetting = (value, fallback, min, max) => {
  if (value === '' || value == null) return fallback;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
};

const settings = [
  {
    id: 'overs', label: 'Overs per innings',
    options: [1, 2, 3, 5, 6, 8, 10, 15, 20, 30, 50].map(value => ({ value: String(value), label: `${value} overs` })),
    default: '5'
  },
  {
    id: 'maxWickets', label: 'Wickets per innings',
    options: Array.from({ length: 10 }, (_, i) => ({
      value: String(i + 1), label: plural(i + 1, 'wicket')
    })),
    default: '10'
  },
  {
    id: 'battingFirst', label: 'Batting first',
    options: [{ value: '0', label: 'Team 1' }, { value: '1', label: 'Team 2' }],
    default: '0'
  }
];

function newInnings(started = false) {
  return { runs: 0, wickets: 0, legalBalls: 0, wides: 0, noBalls: 0, started, completed: false };
}

function create(config = {}) {
  const teams = Array.from({ length: 2 }, (_, index) =>
    typeof config.teams?.[index] === 'string' && config.teams[index].trim()
      ? config.teams[index].trim() : `Team ${index + 1}`
  );
  const overs = integerSetting(config.overs, 5, 1, 50);
  const maxWickets = integerSetting(config.maxWickets, 10, 1, 10);
  const battingFirst = integerSetting(config.battingFirst, 0, 0, 1);
  return {
    teams, overs, maxWickets, battingFirst, batting: battingFirst, inningsNumber: 1,
    innings: teams.map((_, index) => newInnings(index === battingFirst)),
    target: null, completed: false, winner: null, result: null, history: []
  };
}

function actions(state) {
  if (state.completed) return [];
  const team = state.batting;
  return [
    ...Array.from({ length: 7 }, (_, runs) => ({
      id: `run-${runs}`, label: runs === 0 ? 'Dot ball (0)' : plural(runs, 'run'),
      team, variant: runs === 0 ? 'secondary' : 'primary'
    })),
    { id: 'wicket', label: 'Wicket', team, variant: 'danger' },
    { id: 'wide', label: 'Wide (+1)', team, variant: 'secondary' },
    { id: 'no-ball', label: 'No-ball (+1)', team, variant: 'secondary' }
  ];
}

function apply(state, actionId) {
  if (state.completed || typeof actionId !== 'string') return state;
  const team = state.batting;
  const inning = { ...state.innings[team] };
  if (!inning.started || inning.completed) return state;
  let event;
  const run = /^run-([0-6])$/.exec(actionId);
  if (run) {
    const count = Number(run[1]);
    inning.runs += count;
    inning.legalBalls += 1;
    event = count === 0 ? 'Dot ball' : plural(count, 'run');
  } else if (actionId === 'wicket') {
    inning.wickets += 1;
    inning.legalBalls += 1;
    event = 'Wicket';
  } else if (actionId === 'wide') {
    inning.runs += 1;
    inning.wides += 1;
    event = 'Wide (+1 extra, no legal ball)';
  } else if (actionId === 'no-ball') {
    inning.runs += 1;
    inning.noBalls += 1;
    event = 'No-ball (+1 extra, no legal ball)';
  } else return state;

  const history = [...state.history,
    `${state.teams[team]} · ${oversOf(inning.legalBalls)} • ${event} • ${inning.runs}/${inning.wickets}`];
  const innings = [...state.innings];
  innings[team] = inning;
  const next = { ...state, innings, history };
  const exhausted = inning.legalBalls >= state.overs * 6 || inning.wickets >= state.maxWickets;
  const opposition = 1 - team;

  if (state.inningsNumber === 1 && exhausted) {
    inning.completed = true;
    next.inningsNumber = 2;
    next.batting = opposition;
    next.target = inning.runs + 1;
    innings[opposition] = { ...innings[opposition], started: true };
    history.push(`Innings complete · ${state.teams[opposition]} need ${next.target} to win`);
  } else if (state.inningsNumber === 2 && (inning.runs >= state.target || exhausted)) {
    inning.completed = true;
    next.completed = true;
    if (inning.runs >= state.target) {
      next.winner = team;
      const remainingWickets = state.maxWickets - inning.wickets;
      next.result = `${state.teams[team]} win by ${plural(remainingWickets, 'wicket')}`;
    } else if (inning.runs === innings[opposition].runs) {
      next.winner = null;
      next.result = 'Match tied';
    } else {
      next.winner = opposition;
      const margin = innings[opposition].runs - inning.runs;
      next.result = `${state.teams[opposition]} win by ${plural(margin, 'run')}`;
    }
    history.push(next.result);
  }
  return next;
}

function view(state) {
  const team = state.batting;
  const current = state.innings[team];
  const ballsRemaining = Math.max(0, state.overs * 6 - current.legalBalls);
  const runsRemaining = state.target === null ? null : Math.max(0, state.target - current.runs);
  const currentRate = rate(current.runs, current.legalBalls);
  const status = state.completed ? state.result : state.inningsNumber === 1
    ? `${state.teams[team]} batting · 1st innings · ${plural(ballsRemaining, 'ball')} left`
    : `${state.teams[team]} need ${plural(runsRemaining, 'run')} from ${plural(ballsRemaining, 'ball')}`;
  const stats = [
    { label: 'Innings', value: String(state.inningsNumber) + '/2' },
    { label: 'Current run rate', value: currentRate },
    { label: 'Extras', value: String(current.wides + current.noBalls) },
    { label: 'Wide balls', value: String(current.wides) },
    { label: 'No-balls', value: String(current.noBalls) },
    { label: 'Balls left', value: String(ballsRemaining) }
  ];
  if (state.target !== null) {
    stats.push(
      { label: 'Target', value: String(state.target) },
      { label: 'Runs to win', value: String(runsRemaining) },
      { label: 'Required rate', value: state.completed
        ? '—' : rate(runsRemaining, ballsRemaining) }
    );
  }
  return {
    scores: state.innings.map(inning => `${inning.runs}/${inning.wickets}`),
    subscores: state.innings.map(inning => !inning.started ? 'Yet to bat'
      : `${oversOf(inning.legalBalls)} / ${state.overs} overs${inning.completed ? ' · Innings closed' : ''}`),
    status, stats, history: [...state.history], winner: state.winner, completed: state.completed
  };
}

export default {
  id: 'cricket', name: 'Cricket',
  description: 'Limited-overs match scoring with two innings, legal deliveries, extras, wickets and a target chase.',
  settings, create, actions, apply, view
};
