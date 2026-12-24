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
  const recoveryKey = () => TTStore.recoveryPrefix + D.ns;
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
  function scorers() {
    reset('Club scorers');
    button('Back to matches',historyView);
    const cl = ClubLink.state, club = cl.ownerId, ns = D.ns;
    line('Scorers can submit ranked singles and doubles. Only you can edit the club history.');
    if (!cl.members.length) line('Invite a member to get started.');
    for (const m of cl.members) {
      line(m.name,'h3');
      const label = m.scorer ? 'Remove scorer role' : 'Make scorer';
      button(label,async () => {
        writable(ns);
        if (club !== cl.ownerId || !confirm(label+' · '+m.name+'?')) return;
        await SMCloud.club.setScorer(club,m.uid,!m.scorer);
        historyView();
      });
    }
  }
  function enterScore(member) {
    reset('Score a club match');
    button('Cancel',historyView);
    function select(label,options) {
      const field = line(label+' ','label');
      const el = document.createElement('select');
      for (const [value,text] of options) el.add(new Option(text,value));
      field.append(el);
      return el;
    }
    const format = select('Format',[[1,'Singles'],[2,'Doubles']]);
    const options = [['','Choose player'],...D.players.map(p => [p.id,p.name])];
    const players = ['A1','A2','B1','B2'].map(x => select(x,options));
    format.onchange = () => {
      for (const i of [1,3]) players[i].parentElement.hidden = format.value === '1';
    };
    format.onchange();
    const bo = select('Best of',[3,1,5,7].map(n => [n,n]));
    const tg = select('Play to',[[11,11],[21,21]]);
    line('Ranked · Win by two. Enter each game in A–B order.');
    const input = document.createElement('input');
    input.placeholder = '11-8, 9-11, 13-11';
    input.setAttribute('aria-label','Game scores');
    const live = line('','div');
    let rally = '', games = [], points = [0,0], wins = [0,0];
    function draw() {
      const done = wins.includes(Math.ceil(+bo.value/2));
      live.replaceChildren();
      const summary = document.createElement('p');
      summary.textContent = 'Games ' + wins.join(' – ') + (done ? ' · Match complete' : ' · Tap to score');
      live.append(summary);
      for (const side of [0,1]) {
        const label = ['A','B'][side];
        const b = button(label+'  '+points[side],() => {
          if (done) return;
          const chosen = players.filter(el => !el.parentElement.hidden).map(el => el.value);
          if (chosen.includes('') || new Set(chosen).size !== chosen.length)
            throw Error('Choose different players before scoring.');
          if (!rally && input.value && !confirm('Replace entered games with live scoring?')) return;
          rally += side;
          redraw();
        },live);
        b.disabled = done;
        b.style.cssText = 'width:47%;font-size:1.5rem;padding:1rem 0';
      }
      button('Undo point',() => {
        rally = rally.slice(0,-1);
        redraw();
      },live).disabled = !rally;
      input.readOnly = !!rally;
      for (const field of [format,...players,bo,tg]) field.disabled = !!rally;
    }
    function redraw() {
      games = [];
      points = [0,0];
      wins = [0,0];
      for (const side of rally) {
        points[side]++;
        const winner = TableTennis.gameWinner(...points,+tg.value,true);
        if (winner) {
          games.push(points.join('-'));
          wins[winner-1]++;
          if (!wins.includes(Math.ceil(+bo.value/2))) points = [0,0];
        }
      }
      input.value = games.join(',');
      draw();
    }
    draw();
    dialog.append(input);
    const id = crypto.randomUUID();
    const send = button('Submit score',async () => {
      const team = i => players.slice(i,i+Number(format.value)).map(x => x.value);
      const body = {a:team(0),b:team(2),bo:+bo.value,tg:+tg.value,g:input.value};
      const m = Results.makeMatch(D,body,id,Date.now(),member.pid);
      if (!confirm(title(m)+' · '+m.g+'\nSend this ranked result to your club?')) return;
      send.disabled = true;
      try {
        await Results.submit(member,'score',body,id);
        historyView();
        alert('Sent. The result will appear when the owner syncs.');
      } finally { send.disabled = false; }
    });
  }
  function review(m,member) {
    if (!Results.participants(m).includes(member.pid) || m.disputed?.includes(member.pid)) return;
    function action(label,kind) {
      const btn = button(label,async () => {
        const reason = kind === 'dispute' ? prompt('What needs correcting? Visible to the club.')?.trim() : 'Confirmed by player';
        if (!reason || !confirm(label+' · '+title(m)+' · '+m.g+'?')) return;
        btn.disabled = true;
        try {
          await Results.submit(member,kind,{id:m.id,g:m.g,revision:m.revision || 0,reason:reason.slice(0,160)});
          btn.textContent = 'Sent · awaiting owner sync';
        } catch (e) { btn.disabled = false; throw e; }
      });
    }
    if (!m.confirmed?.includes(member.pid)) action('Confirm this result','confirm');
    action('Dispute','dispute');
  }
  function historyView() {
    const cl = ClubLink.state;
    const member = D.ro && D.ns === 'club_'+cl.member?.clubId ? cl.member : null;
    const owner = cl.ownerId && D.ns === 'u_'+cl.user?.uid;
    reset('Match history');
    const ns = D.ns;
    if (owner) {
      button('Club scorers',scorers);
      if (Results.problem()) line(Results.problem());
    }
    if (member?.scorer) button('Score a match',() => enterScore(member));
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
        if (!bin) button('Share result', () => MatchDay.result(m));
        line(date(m.ts) + ' · ' + m.g + (m.rk ? '' : ' · Casual'));
        if (!bin && (owner || member) && Results.participants(m).length) {
          line(Results.status(m));
          if (m.referee) line('Scored by ' + (D.players.find(p => p.id === m.referee)?.name || 'former member'));
          if (member) review(m,member);
          if (owner && m.disputed?.length) button('Uphold score',() => change(ns,m,'Uphold'));
        }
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

  const {score} = TableTennis;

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
    if (!m || m.u !== (original.u || 0)) throw Error('History changed. Reopen this match.');
    let what = action + ' · ' + title(m) + ' · ' + date(m.ts) + ' · ' + m.g;
    if (action === 'Edit') {
      const input = prompt(title(m) + '\nBest of ' + m.bo + ', play to ' + m.tg + '. Enter games in order, e.g. 11-7,9-11,12-10', m.g);
      if (!input) return;
      const result = score(m,input);
      if (result.g === m.g) return;
      Object.assign(m,result);
      what += ' → ' + m.g;
    } else if (action !== 'Uphold') {
      from.splice(from.indexOf(m),1);
      (remove ? data.bin : data.matches).push(m);
    }
    m.u = Math.max(Date.now(),m.u+1);
    if (m.confirmed || m.disputed || m.referee || m.revision || ClubLink.state.ownerId) {
      delete m.confirmed;
      delete m.disputed;
      m.revision = m.u;
    }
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
    // Upgrade backups written before sport tags, without skipping validation.
    const rawData = file.data;
    if (rawData && rawData.sport === undefined) {
      TTStore.assertSport(rawData);
      const {v, ...rest} = rawData;
      file.data = {v, sport: TTStore.sport, ...rest};
      for (const key of ['matches','bin','tournaments']) {
        if (Array.isArray(rest[key])) file.data[key] = rest[key].map(x => ({sport: TTStore.sport, ...x}));
      }
    }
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
