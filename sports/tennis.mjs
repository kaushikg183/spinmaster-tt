/**
 * Standard tennis tie-break sets, best-of-three or best-of-five.
 * Scoring rules: ITF Rules of Tennis, Rules 5–7, including the normal
 * first-to-seven (two-point margin) tie-break and service order.
 * https://www.itftennis.com/media/7221/2024-rules-of-tennis-english.pdf
 *
 * This is team-side scoring: in doubles the individual partners' service
 * rotation is not tracked, but the serving side follows the same rules.
 */
const POINT_LABELS = ['0', '15', '30', '40'];
const ACTIONS = Object.freeze([0, 1].map(team => Object.freeze({
  id: `point-${team}`, label: '+ Point', team, variant: 'primary',
})));
const HISTORY_LIMIT = 200;
const isSide = value => value === 0 || value === 1;
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isPair = value => Array.isArray(value) && value.length === 2 && value.every(isCount);
const sum = pair => pair[0] + pair[1];
const formatPair = pair => `${pair[0]}–${pair[1]}`;
const winsGame = (points, side, minimum) =>
  points[side] >= minimum && points[side] - points[1 - side] >= 2;
const isTieBreak = games => games[0] === 6 && games[1] === 6;
const winsSet = (games, side) =>
  (games[side] === 6 && games[1 - side] <= 4) ||
  (games[side] === 7 && (games[1 - side] === 5 || games[1 - side] === 6));

const settings = Object.freeze([
  Object.freeze({
    id: 'bestOf',
    label: 'Match format',
    options: Object.freeze([
      Object.freeze({ value: '3', label: 'Best of 3 sets' }),
      Object.freeze({ value: '5', label: 'Best of 5 sets' }),
    ]),
    default: '3',
  }),
  Object.freeze({
    id: 'firstServer',
    label: 'First server',
    options: Object.freeze([
      Object.freeze({ value: '0', label: 'Player / team 1' }),
      Object.freeze({ value: '1', label: 'Player / team 2' }),
    ]),
    default: '0',
  }),
]);

// Copy arrays and objects before freezing, including nested set history,
// so the caller's input object is never changed by this engine.
function immutable(s) {
  return Object.freeze({
    ...s,
    teams: Object.freeze([...s.teams]),
    points: Object.freeze([...s.points]),
    games: Object.freeze([...s.games]),
    sets: Object.freeze([...s.sets]),
    pointsWon: Object.freeze([...s.pointsWon]),
    completedSets: Object.freeze(s.completedSets.map(record => Object.freeze({
      winner: record.winner,
      games: Object.freeze([...record.games]),
      tieBreak: record.tieBreak === null ? null : Object.freeze([...record.tieBreak]),
    }))),
    history: Object.freeze([...s.history]),
  });
}

function create(config = {}) {
  const input = config && typeof config === 'object' ? config : {};
  const names = Array.isArray(input.teams) ? input.teams : [];
  const teams = [0, 1].map(i =>
    typeof names[i] === 'string' && names[i].trim() ? names[i].trim() : `Player ${i + 1}`
  );
  const bestOf = input.bestOf === 5 || input.bestOf === '5' ? 5 : 3;
  const firstServer = input.firstServer === 1 || input.firstServer === '1' ? 1 : 0;
  return immutable({
    sport: 'tennis',
    version: 1,
    teams,
    bestOf,
    firstServer,
    points: [0, 0],
    games: [0, 0],
    sets: [0, 0],
    pointsWon: [0, 0],
    completedSets: [],
    history: [],
    winner: null,
    completed: false,
  });
}

function validState(s) {
  if (!s || typeof s !== 'object' || s.sport !== 'tennis' || s.version !== 1) return false;
  if (!Array.isArray(s.teams) || s.teams.length !== 2 ||
      s.teams.some(name => typeof name !== 'string' || !name.trim())) return false;
  if (![3, 5].includes(s.bestOf) || !isSide(s.firstServer) ||
      !isPair(s.points) || !isPair(s.games) || !isPair(s.sets) || !isPair(s.pointsWon)) return false;
  if (!Array.isArray(s.completedSets) || s.completedSets.length > s.bestOf ||
      !Array.isArray(s.history) || s.history.length > HISTORY_LIMIT ||
      s.history.some(item => typeof item !== 'string')) return false;
  if (typeof s.completed !== 'boolean' || (s.winner !== null && !isSide(s.winner))) return false;

  const needed = (s.bestOf + 1) / 2;
  const counts = [0, 0];
  let gamesPlayed = 0;
  for (const record of s.completedSets) {
    // No set may have been played after one side had already won the match.
    if (counts.some(n => n >= needed) || !record || !isSide(record.winner) ||
        !isPair(record.games) || !winsSet(record.games, record.winner)) return false;
    const tie = record.games[1 - record.winner] === 6;
    if (tie) {
      if (!isPair(record.tieBreak) || !winsGame(record.tieBreak, record.winner, 7)) return false;
      // Verify the final point could have been awarded from a live tie-break.
      const before = [...record.tieBreak];
      before[record.winner] -= 1;
      if (winsGame(before, record.winner, 7)) return false;
    } else if (record.tieBreak !== null) return false;
    counts[record.winner] += 1;
    gamesPlayed += sum(record.games);
  }
  if (s.sets[0] !== counts[0] || s.sets[1] !== counts[1]) return false;
  const expectedWinner = counts[0] >= needed ? 0 : counts[1] >= needed ? 1 : null;
  if (s.winner !== expectedWinner || s.completed !== (expectedWinner !== null)) return false;

  if (s.games.some(game => game > 6) || [0, 1].some(side => winsSet(s.games, side))) return false;
  if (s.completed && (sum(s.points) !== 0 || sum(s.games) !== 0)) return false;
  if (isTieBreak(s.games)) {
    if ([0, 1].some(side => winsGame(s.points, side, 7))) return false;
  } else {
    // Regular points are canonical: deuce = 3–3, advantage = 4–3 / 3–4.
    if (s.points.some(point => point > 4) ||
        (s.points.includes(4) && !(
          (s.points[0] === 4 && s.points[1] === 3) ||
          (s.points[1] === 4 && s.points[0] === 3)
        ))) return false;
  }
  // A completed game requires at least four points even in a tie-break.
  if (sum(s.pointsWon) < 4 * (gamesPlayed + sum(s.games)) + sum(s.points)) return false;
  if (!s.completed && s.completedSets.length >= s.bestOf) return false;
  return true;
}

function nextServer(s) {
  // Ordinary game service alternates across sets. A completed tie-break
  // counts as one game: the side serving its first point receives first
  // in the next set, regardless of who served the last point of the breaker.
  const playedGames = s.completedSets.reduce((n, record) => n + sum(record.games), sum(s.games));
  const firstForGame = (s.firstServer + playedGames) % 2;
  if (!isTieBreak(s.games)) return firstForGame;

  // Tie-break service: first server takes one point, then other side two,
  // original server two, and so on. The count below is the next point index.
  const playedPoints = sum(s.points);
  if (playedPoints === 0) return firstForGame;
  return Math.floor((playedPoints - 1) / 2) % 2 === 0
    ? 1 - firstForGame : firstForGame;
}

function displayPoints(s) {
  if (isTieBreak(s.games)) return s.points.map(String);
  return s.points.map(p => p === 4 ? 'AD' : POINT_LABELS[p]);
}

function actions(s) {
  return validState(s) && !s.completed ? [...ACTIONS] : [];
}

function apply(s, actionId) {
  if (!validState(s) || s.completed) return s;
  const side = ACTIONS.find(action => action.id === actionId)?.team;
  if (!isSide(side)) return s;
  // Award exactly one rally. Protect against crossing safe integer limits.
  if (s.pointsWon[side] >= Number.MAX_SAFE_INTEGER ||
      s.points[side] >= Number.MAX_SAFE_INTEGER) return s;

  const points = [...s.points];
  const pointsWon = [...s.pointsWon];
  const games = [...s.games];
  const sets = [...s.sets];
  const completedSets = [...s.completedSets];
  const history = [...s.history];
  const inTieBreak = isTieBreak(games);
  const label = s.teams[side];
  points[side] += 1;
  pointsWon[side] += 1;
  let winner = null;
  let completed = false;

  if (winsGame(points, side, inTieBreak ? 7 : 4)) {
    games[side] += 1;
    const breakerScore = inTieBreak ? [...points] : null;
    const gameScore = formatPair(games);
    history.push(inTieBreak
      ? `${label} won tie-break ${formatPair(points)}`
      : `${label} won game · ${gameScore}`);
    points[0] = points[1] = 0;

    if (winsSet(games, side)) {
      sets[side] += 1;
      completedSets.push({ winner: side, games: [...games], tieBreak: breakerScore });
      history.push(`Set ${completedSets.length}: ${label} · ${gameScore}`);
      games[0] = games[1] = 0;
      if (sets[side] === (s.bestOf + 1) / 2) {
        winner = side;
        completed = true;
        history.push(`${label} won match · ${formatPair(sets)} sets`);
      }
    }
  } else {
    if (!inTieBreak && points[0] === points[1] && points[0] >= 3) {
      points[0] = points[1] = 3; // Deuce can repeat indefinitely.
    }
    const rendered = inTieBreak ? points.map(String) :
      points.map(p => p === 4 ? 'AD' : POINT_LABELS[p]);
    history.push(`${label} won point · ${rendered.join('–')}`);
  }

  return immutable({
    ...s,
    points,
    pointsWon,
    games,
    sets,
    completedSets,
    history: history.slice(-HISTORY_LIMIT),
    winner,
    completed,
  });
}

function view(s) {
  if (!validState(s)) {
    return {
      scores: ['—', '—'],
      subscores: ['—', '—'],
      status: 'Invalid tennis match state',
      stats: [],
      history: [],
      winner: null,
      completed: false,
    };
  }
  const server = s.completed ? null : nextServer(s);
  const gameTotals = s.completedSets.reduce(
    (totals, record) => totals.map((n, i) => n + record.games[i]),
    [...s.games]
  );

  let status;
  if (s.completed) {
    status = `${s.teams[s.winner]} won · ${formatPair(s.sets)} sets`;
  } else {
    const tie = isTieBreak(s.games);
    const deuce = !tie && s.points[0] === 3 && s.points[1] === 3;
    const advantage = !tie && s.points.includes(4) ? s.points.indexOf(4) : null;
    const detail = tie ? 'Tie-break (7, win by 2)' :
      deuce ? 'Deuce' : advantage !== null ? `Advantage ${s.teams[advantage]}` : null;
    status = `Set ${s.completedSets.length + 1} · Games ${formatPair(s.games)}` +
      (detail ? ` · ${detail}` : '') + ` · Serve: ${s.teams[server]}`;
  }

  return {
    // Live primary scores are game points (or raw tie-break points).
    // Once finished, show the final match tally instead of reset point scores.
    scores: s.completed ? s.sets.map(String) : displayPoints(s),
    subscores: [0, 1].map(i => {
      const games = s.completed ? s.completedSets.at(-1)?.games[i] ?? 0 : s.games[i];
      return `${s.sets[i]} ${s.sets[i] === 1 ? 'set' : 'sets'} · ${games} ${games === 1 ? 'game' : 'games'}` +
        (server === i ? ' · SERVE' : '');
    }),
    status,
    stats: [
      { label: 'Match format', value: `Best of ${s.bestOf}` },
      { label: 'Server', value: server === null ? '—' : s.teams[server] },
      { label: 'Points won', value: formatPair(s.pointsWon) },
      { label: 'Games won', value: formatPair(gameTotals) },
      ...s.completedSets.map((record, i) => ({
        label: `Set ${i + 1}`,
        value: formatPair(record.games) +
          (record.tieBreak ? ` (TB ${formatPair(record.tieBreak)})` : ''),
      })),
    ],
    history: [...s.history],
    winner: s.winner,
    completed: s.completed,
  };
}

export default Object.freeze({
  id: 'tennis',
  name: 'Tennis',
  description: 'Standard game scoring with deuce, advantage, sets and 6–6 tie-breaks.',
  settings,
  create,
  actions,
  apply,
  view,
});
