window.TableTennis = (() => {
  const K_FACTOR = 32;
  function gameWinner(a, b, target, winBy2) {
    if (a >= target && (!winBy2 || a-b >= 2)) return 1;
    if (b >= target && (!winBy2 || b-a >= 2)) return 2;
    return 0;
  }

  function score(m, input) {
    const gw = [0,0], pt = [0,0], games = [];
    const need = Math.ceil(m.bo / 2);
    let rule = m.rule;
    for (const item of input.split(',')) {
      if (!/^\s*\d{1,3}\s*-\s*\d{1,3}\s*$/.test(item) || gw.includes(need))
        throw Error('Enter one score per completed game, ending at the deciding game.');
      const [a,b] = item.split('-').map(Number);
      const hi = Math.max(a,b), lo = Math.min(a,b);
      if (hi === m.tg && hi-lo === 1 && !rule) rule = 1;
      if (hi > m.tg && !rule) rule = 2;
      if (a === b || hi !== Math.max(m.tg, lo + (rule || 2)))
        throw Error('Invalid game for a target of ' + m.tg + '. Check the winning margin.');
      gw[a>b ? 0 : 1]++;
      pt[0] += a;
      pt[1] += b;
      games.push(a + '-' + b);
    }
    if (!gw.includes(need)) throw Error('One side needs ' + need + ' game wins.');
    return {gw, pt, w: gw.indexOf(need)+1, g: games.join(','), ev: '', rule};
  }

  function recompute(D) {
    TTStore.assertSport(D);
    const by = new Map();
    D.players.forEach((p) => {
      p.rating = p.r0; p.wins = p.w0; p.losses = p.l0; p.mp = 0; p.gw = 0; p.gl = 0; p.pw = 0; p.pl = 0;
      p.streak = 0; p.best = 0; p.form = []; p.last = 0; by.set(p.id, p);
    });
    D.matches = D.matches.slice().sort((x, y) => x.ts - y.ts || (x.id < y.id ? -1 : 1));
    D.matches.forEach((m) => {
      m._rb = {}; m._ra = {}; m._d = 0; m._elo = false;
      if (m.rk === 0) return;   // casual match: saved in the history, counts for nothing
      const A = m.a.ids.map((i) => by.get(i)).filter(Boolean), B = m.b.ids.map((i) => by.get(i)).filter(Boolean);
      A.concat(B).forEach((p) => { m._rb[p.id] = p.rating; });
      if (A.length && B.length && !m.disputed?.length) {
        const avg = (l) => l.reduce((s, p) => s + p.rating, 0) / l.length;
        const ea = 1 / (1 + Math.pow(10, (avg(B) - avg(A)) / 400));
        const d = Math.round(K_FACTOR * ((m.w === 1 ? 1 : 0) - ea));
        A.forEach((p) => { p.rating = Math.max(100, p.rating + d); });
        B.forEach((p) => { p.rating = Math.max(100, p.rating - d); });
        m._d = d; m._elo = true;
      }
      A.concat(B).forEach((p) => { m._ra[p.id] = p.rating; });
      [[A, 1], [B, 2]].forEach(([team, side]) => {
        team.forEach((p) => {
          const won = m.w === side;
          p.mp++; if (won) p.wins++; else p.losses++;
          p.gw += m.gw[side - 1]; p.gl += m.gw[2 - side];
          p.pw += m.pt[side - 1]; p.pl += m.pt[2 - side];
          p.streak = won ? (p.streak > 0 ? p.streak + 1 : 1) : (p.streak < 0 ? p.streak - 1 : -1);
          p.best = Math.max(p.best, p.streak);
          p.form.push(won ? 'W' : 'L'); p.last = m.ts;
        });
      });
    });
    D.players.forEach((p) => { p.form = p.form.slice(-10); });
  }

  return Object.freeze({gameWinner, score, recompute});
})();
