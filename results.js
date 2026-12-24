window.Results = (() => {
  const participants = m => [...m.a.ids,...m.b.ids];
  const status = m => m.disputed?.length ? 'Disputed · ELO frozen' :
    m.confirmed?.length === participants(m).length && m.confirmed.length ? 'Confirmed' :
    'Awaiting confirmation · ' + (m.confirmed?.length || 0) + '/' + participants(m).length;
  function fields(m) {
    const out = {};
    for (const key of ['confirmed','disputed']) {
      if (Array.isArray(m[key]) && m[key].length)
        out[key] = [...new Set(m[key].filter(id => typeof id === 'string'))].slice(0,4);
    }
    if (m.referee) out.referee = String(m.referee).slice(0,40);
    if (m.revision) out.revision = Number(m.revision);
    return out;
  }
  function makeMatch(data, body, id, ts, pid) {
    const {a,b,bo,tg,g} = body;
    if (![1,3,5,7].includes(bo) || ![11,21].includes(tg) || typeof g !== 'string' || g.length > 120)
      throw Error('Invalid scoring format.');
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length ||
        ![1,2].includes(a.length) || new Set([...a,...b]).size !== 2*a.length)
      throw Error('Choose different players on both sides.');
    function side(ids) {
      const names = ids.map(i => data.players.find(p => p.id === i)?.name);
      if (names.some(n => !n)) throw Error('Choose current club players.');
      return {ids,names,n:names.join(' / ').slice(0,40)};
    }
    const m = {sport:TTStore.sport,id,ts,dbl:a.length-1,tg,bo,a:side(a),b:side(b),rk:1,rule:2,referee:pid};
    return Object.assign(m,TableTennis.score(m,g));
  }

  function process(data, member, item, id) {
    if (!member || member.pid !== item.pid) return;
    let body;
    try { body = JSON.parse(item.body); } catch { return; }
    if (!body || body.epoch !== data.epoch) return;
    const pid = member.pid, at = item.at.toMillis();
    const player = data.players.find(p => p.id === pid);
    if (!player) return;
    let m;
    if (item.kind === 'score') {
      if (member.scorer !== true || [...data.matches,...data.bin].some(x => x.id === id)) return;
      if (data.matches.length >= 500) throw Error('Club history is full. Score kept in inbox.');
      try { m = makeMatch(data,body,id,at,pid); } catch { return; }
      data.matches.push(m);
    } else {
      m = data.matches.find(x => x.id === body.id);
      if (!m || !participants(m).includes(pid) || m.g !== body.g || (m.revision || 0) !== body.revision) return;
      if (!['confirm','dispute'].includes(item.kind)) return;
      const key = item.kind === 'confirm' ? 'confirmed' : 'disputed';
      if (m[key]?.includes(pid) || m.disputed?.includes(pid)) return;
      m.confirmed = (m.confirmed || []).filter(x => x !== pid);
      m[key] = [...(m[key] || []),pid];
      m.u = Math.max(at,(m.u || 0)+1);
    }
    data.log.push({id,at,who:player.name,what:item.kind+' · '+m.a.n+' vs '+m.b.n+' · '+m.g,
      why:String(body.reason || 'Club result').slice(0,160)});
    data.log = data.log.slice(-100);
    if (new Blob([JSON.stringify(data)]).size > 950000) throw Error('Storage limit reached. Result kept in inbox.');
    return data;
  }

  let problem = '';
  function listen(uid,club) {
    const sm = window.__SM, api = SMCloud.club;
    let stopped = false, running = false, retry;
    const pending = new Set();
    const active = () => !stopped && sm.D.ns === 'u_'+uid && sm.Cloud.user?.uid === uid;
    async function drain() {
      if (running || !active()) return;
      running = true;
      for (const id of [...pending]) {
        try {
          const next = await api.consume(uid,club,id,(remote,member,item,key) => {
            if (!active()) throw Error('Account changed');
            return process(sm.mergeData(sm.payload(),remote),member,item,key);
          });
          if (!active()) break;
          pending.delete(id);
          if (next) {
            sm.setData(sm.mergeData(sm.payload(),next));
            sm.commit();
            ClubLink.publishSoon(true);
          }
        } catch (e) { problem = e.message; }
      }
      running = false;
      if (!pending.size) problem = '';
      if (pending.size && active()) {
        clearTimeout(retry);
        retry = setTimeout(drain,15000);
      }
    }
    problem = '';
    const stop = api.inbox(club,ids => {
      ids.forEach(id => pending.add(id));
      drain();
    }, () => { problem = 'Inbox unavailable. Check Firestore rules and reopen the app.'; });
    return () => { stopped = true; clearTimeout(retry); stop(); };
  }

  async function submit(member,kind,body,id = crypto.randomUUID()) {
    const cl = ClubLink.state, {D} = window.__SM;
    if (!cl.user || cl.member?.clubId !== member.clubId || cl.member.pid !== member.pid ||
        D.ns !== 'club_'+member.clubId || (kind === 'score' && !cl.member.scorer))
      throw Error('Reopen your club to continue.');
    if (!navigator.onLine) throw Error('Reconnect before sending.');
    await SMCloud.club.submit(member.clubId,id,{uid:cl.user.uid,pid:member.pid,kind,
      body:JSON.stringify({...body,epoch:D.epoch})});
  }
  return {fields,participants,status,makeMatch,listen,submit,process,problem:()=>problem};
})();
