(() => {
  'use strict';
  const sm = window.__SM;
  const {D, Cloud, payload, sanitize, setData, commit} = sm;
  const native = window.Capacitor?.isNativePlatform?.();
  const busy = () => state.matchActive && !state.matchFinished;
  const $ = id => document.getElementById(id);
  const dialog = document.createElement('dialog');
  dialog.id = 'historyDialog';
  dialog.setAttribute('aria-label', 'Match history and backups');
  document.body.append(dialog);
  const recoveryKey = () => 'sm_recovery_' + D.ns;
  const date = ts => new Date(ts).toLocaleString();
  const title = m => m.a.n + ' vs ' + m.b.n;
  const button = (label, action, parent = dialog) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.onclick = async () => {
      try { await action(); } catch (e) { alert(e.message); }
    };
    parent.append(el);
    return el;
  };
  function line(text, tag = 'p') {
    const el = document.createElement(tag);
    el.textContent = text;
    dialog.append(el);
    return el;
  }
  function reset(label) {
    dialog.replaceChildren();
    button('Close', () => dialog.close()).style.float = 'right';
    line(label, 'h2');
    dialog.scrollTop = 0;
  }
  function writable(ns) {
    if (D.ro || D.ns !== ns) throw Error('Reopen history in your own account.');
    if (busy()) throw Error('Finish the current match first.');
  }
  function historyView() {
    reset('Match history');
    const ns = D.ns;
    button('Matches', historyView);
    button('Activity', activity);
    if (!D.ro) {
      button('Recycle bin (' + D.bin.length + ')', () => list(D.bin, true));
      button('Backups', backups);
    }
    function list(items, bin) {
      if (bin) {
        reset('Recycle bin');
        button('Back to matches', historyView);
      }
      if (!items.length) line(bin ? 'The bin is empty.' : 'No saved matches yet.');
      for (const m of items.slice().reverse()) {
        line(title(m), 'h3');
        line(date(m.ts) + ' · ' + m.g + (m.rk ? '' : ' · Casual'));
        if (D.ro) continue;
        if (bin) button('Recover', () => change(ns, m, 'Recover'));
        else {
          button('Edit score', () => change(ns, m, 'Edit'));
          button('Delete', () => change(ns, m, 'Delete'));
        }
      }
    }
    list(D.matches, false);
  }
  function activity() {
    reset('Activity');
    button('Back to matches', historyView);
    line('Last 100 changes · Reasons are visible to club members.');
    for (const x of D.log.slice().reverse()) {
      line(x.what, 'h3');
      line(x.why);
      line(x.who + ' · ' + date(x.at));
    }
  }
  $('manageResults').onclick = () => { historyView(); dialog.showModal(); };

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

  function updateFixture(data, m, remove) {
    for (const t of data.tournaments) {
      const f = t.fixtures.find(x => x.mid === m.id || m.link === t.id + '/' + x.id);
      if (!f) continue;
      const sameTeam = (id, side) => {
        const entry = t.entries.find(e => e.id === id);
        return entry && JSON.stringify(entry.pids) === JSON.stringify(side.ids);
      };
      if (f.mid !== m.id && (f.w || !sameTeam(f.a,m.a) || !sameTeam(f.b,m.b)))
        throw Error('This fixture is unavailable or has already been replayed.');
      const next = t.type === 'ko' && t.fixtures.find(x => x.r === f.r+1 && x.i === (f.i >> 1));
      if (next && (remove || f.w !== m.w)) {
        if (next.w) throw Error('Correct the later knockout result first. Its participants would change.');
        next[f.i % 2 ? 'b' : 'a'] = '';
      }
      m.link = t.id + '/' + f.id;
      Object.assign(f, remove ? {w:0, gw:[0,0], pt:[0,0], mid:''}
        : {w:m.w, gw:m.gw, pt:m.pt, mid:m.id});
      t.status = 'active';
      t.champ = '';
      t.u = Math.max(t.u + 1, m.u);
      if (!remove) Tournament.advanceFrom(t,f);
      return t;
    }
  }

  function save(data, what, why, restore = false, tournament = null) {
    const previous = payload();
    const who = Cloud.user?.name || (D.ns === 'guest' ? 'Guest' : 'Owner');
    data.log.push({id: crypto.randomUUID(), at: Date.now(), who: who.slice(0,60), what, why});
    data.log = data.log.slice(-100);
    if (data.matches.length > 500 || data.tournaments.length > 40)
      throw Error('Too many records for cloud sync. Export your data first.');
    try {
      if (restore) localStorage.setItem(recoveryKey(), encode(previous));
      setData(data);
      if (tournament) Tournament.finalize(tournament);
      const raw = JSON.stringify(payload());
      if (new Blob([raw]).size > 950000) throw Error('Too large for cloud sync. Export a backup first.');
      localStorage.setItem(sm.KEYP + D.ns, raw);
    } catch (e) {
      setData(previous);
      throw e;
    }
    commit();
    historyView();
  }

  function change(ns, original, action) {
    writable(ns);
    const remove = action === 'Delete', recover = action === 'Recover';
    const data = payload();
    const from = recover ? data.bin : data.matches;
    const m = from.find(x => x.id === original.id);
    if (!m || m.u !== original.u) throw Error('History changed. Reopen this match.');
    let what = action + ' · ' + title(m) + ' · ' + date(m.ts) + ' · ' + m.g;
    if (action === 'Edit') {
      const input = prompt(title(m) + '\nBest of ' + m.bo + ', play to ' + m.tg + '. Enter games in order, e.g. 11-7,9-11,12-10', m.g);
      if (!input) return;
      const result = score(m,input);
      if (result.g === m.g) return;
      Object.assign(m,result);
      what += ' → ' + m.g;
    } else {
      from.splice(from.indexOf(m),1);
      (remove ? data.bin : data.matches).push(m);
    }
    m.u = Math.max(Date.now(),m.u+1);
    const t = updateFixture(data,m,remove);
    const why = prompt('Reason for this change (visible to members, up to 160 characters)')?.trim();
    if (!why) return;
    if (why.length > 160) throw Error('Please shorten the reason to 160 characters.');
    if (confirm(what + '\n' + why + '\nRatings and standings will recalculate.' +
      (action === 'Edit' ? ' Point-by-point insights for this match will be cleared.' : ''))) save(data,what,why,false,t);
  }

  const encode = data => JSON.stringify({format:'SpinMaster-1', saved:Date.now(), data});
  async function download() {
    const name = 'SpinMaster-' + Date.now() + '.json';
    const raw = encode(payload());
    if (native) {
      const {Filesystem, Share} = Capacitor.Plugins;
      const file = await Filesystem.writeFile({path:name, data:raw, directory:'CACHE', encoding:'utf8'});
      await Share.share({files:[file.uri]});
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([raw], {type:'application/json'}));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function restore(ns, raw) {
    writable(ns);
    const file = JSON.parse(raw);
    const data = sanitize(file.data);
    const validIds = list => list.every(x => /^[a-zA-Z0-9_-]+$/.test(x.id)) &&
      new Set(list.map(x => x.id)).size === list.length;
    if (file.format !== 'SpinMaster-1' || !Number.isFinite(file.saved) ||
        JSON.stringify({v:2,...data}) !== JSON.stringify(file.data) ||
        !validIds(data.players) || !validIds([...data.matches,...data.bin]) ||
        !validIds(data.tournaments) || data.tournaments.some(t => !validIds(t.entries) || !validIds(t.fixtures)))
      throw Error('Invalid or incomplete SpinMaster backup.');
    for (const m of [...data.matches,...data.bin]) {
      const result = score(m,m.g);
      if (result.w !== m.w || String(result.gw) !== String(m.gw) || String(result.pt) !== String(m.pt))
        throw Error('Inconsistent match totals in backup.');
    }
    const summary = date(file.saved) + ' · ' + data.players.length + ' players · ' +
      data.matches.length + ' matches · ' + data.tournaments.length + ' tournaments';
    if (!confirm('Replace ' + (ns === 'guest' ? 'guest' : 'account and synced club') +
      ' data with this backup?\n' + summary + '\nChanges on other devices will be replaced. One recovery copy stays on this device.')) return;
    data.epoch = Math.max(Date.now(), D.epoch+1);
    data.log = [...new Map([...data.log,...D.log].map(x => [x.id,x])).values()].sort((a,b) => a.at-b.at);
    save(data,'Restored backup',summary,true);
  }
  function backups() {
    reset('Backups');
    button('Back to matches', historyView);
    const ns = D.ns;
    line('Includes players, matches, tournaments, recycle bin and activity. Accounts, member access and invites stay in Firebase. Keep this file private.');
    button('Export JSON', () => { writable(ns); return download(); });
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        if (file.size > 1100000) throw Error('Backup is too large.');
        restore(ns, await file.text());
      } catch (e) { alert(e.message); }
    };
    button('Restore file', () => { input.value = ''; input.click(); });
    if (localStorage.getItem(recoveryKey()))
      button('Undo last restore', () => restore(ns, localStorage.getItem(recoveryKey())));
  }

  const installed = Number(document.querySelector('meta[name="spinmaster-build"]').content);
  let notified = false;
  async function checkVersion() {
    if (notified || !navigator.onLine) return;
    try {
      let latest;
      if (native) {
        const res = await fetch('https://api.github.com/repos/kaushikg183/spinmaster-tt/releases/latest');
        const release = await res.json();
        if (!release.assets?.some(a => a.name === 'SpinMaster-TT.apk')) return;
        latest = Number(release.name.match(/^SpinMaster TT build (\d+)$/)?.[1]) + 1;
      } else {
        const res = await fetch('index.html', {cache:'no-store'});
        latest = Number((await res.text()).match(/name="spinmaster-build" content="(\d+)"/)?.[1]);
      }
      if (!(latest > installed) || notified) return;
      notified = true;
      const bar = document.createElement('aside');
      bar.id = 'releaseNotice';
      bar.textContent = 'New version available ';
      button(native ? 'Get APK' : 'Reload', () => {
        if (busy()) throw Error('Finish the current match first.');
        if (native) window.open('https://github.com/kaushikg183/spinmaster-tt/releases/latest/download/SpinMaster-TT.apk','_system');
        else location.reload();
      },bar);
      button('Later', () => bar.remove(),bar);
      document.body.append(bar);
    } catch { /* Offline play remains available. */ }
  }
  checkVersion();
  setInterval(checkVersion, 30 * 60 * 1000);
  window.addEventListener('online',checkVersion);
})();
