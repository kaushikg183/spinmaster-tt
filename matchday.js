window.MatchDay = (() => {
  const $ = id => document.getElementById(id);
  const data = () => window.__SM.D;
  function dialog(title) {
    const box = document.createElement('dialog');
    box.className = 'desk';
    box.setAttribute('aria-label', title);
    function line(text) {
      const p = document.createElement('p');
      p.textContent = text;
      box.append(p);
      return p;
    }
    function button(label, fn) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = fn;
      box.append(b);
    }
    document.body.append(box);
    button('Close', () => box.close());
    box.onclose = () => box.remove();
    box.showModal();
    line(title).style.fontWeight = '800';
    return {box,line,button};
  }

  // Track elapsed play independently of the interval that refreshes the display.
  let clock;
  const time = ms => [Math.floor(ms/60000),Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':');
  function tick() {
    if (!clock) return;
    const c = clock, now = Date.now();
    if (!c.pause && !c.held) {
      const delta = Math.max(0,now-c.last);
      c.game += delta;
      c.total += delta;
    }
    c.last = now;
    $('clockRead').textContent = 'G'+state.currentGameNumber+' '+time(c.game)+' · Match '+time(c.total);
    $('clockPause').textContent = c.pause ? 'Resume clock' : 'Pause clock';
    if (c.game >= 600000 && !c.warning) {
      c.warning = state.currentT1Score+state.currentT2Score >= 18 ?
        '10 minutes · 18 or more points played. No automatic expedite.' :
        '10 minutes · Check expedite now. If applicable, alternate serve each point for the rest of the match. Track service manually.';
      $('expedite').textContent = c.warning;
    }
  }
  function start() {
    clock = {last:Date.now(),game:0,total:0,entries:[],pause:false,held:false};
    $('expedite').textContent = '';
    tick();
  }
  function hold(value) { if (clock) { tick(); clock.held = value; } }
  function next() {
    tick();
    Object.assign(clock,{game:0,warning:'',held:false,pause:false});
    $('expedite').textContent = '';
    tick();
  }
  $('clockPause').onclick = () => { tick(); clock.pause = !clock.pause; tick(); };
  $('umpOpen').onclick = () => {
    const {line,button} = dialog('Umpire · Game '+state.currentGameNumber);
    line('Record only. Apply penalty points on the scoreboard. A let replays the rally.');
    const log = line('');
    function render() {
      log.style.whiteSpace = 'pre-line';
      log.textContent = clock.entries.slice().reverse().join('\n') || 'No calls this match';
    }
    function record(call) {
      tick();
      clock.entries.push('G'+state.currentGameNumber+' · '+time(clock.game)+' · '+state.currentT1Score+'–'+state.currentT2Score+' · '+call);
      render();
    }
    button('Let',()=>record('Let'));
    button('Undo call',()=>{ clock.entries.pop(); render(); });
    for (const name of [getT1Name(),getT2Name()]) {
      line(name);
      for (const color of ['🟨 Yellow','🟨🟥 Penalty','🟥 Red']) button(color,()=>record(name+' · '+color));
    }
    render();
  };
  setInterval(tick,500);

  function card(type, headline, number, detail, footer) {
    const {box,button,line} = dialog('Share image');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1080;
    box.append(canvas);
    const c = canvas.getContext('2d');
    const bg = c.createLinearGradient(0,0,900,1080);
    bg.addColorStop(0,'#0d3449'); bg.addColorStop(1,'#050b19');
    c.fillStyle = bg; c.fillRect(0,0,1080,1080);
    c.strokeStyle = '#ffffff16'; c.lineWidth = 3;
    for (let r=160;r<820;r+=42) { c.beginPath(); c.arc(1050,80,r,0,Math.PI*2); c.stroke(); }
    function text(value,y,size,color='#fff') {
      c.fillStyle = color;
      c.font = '800 '+size+'px Inter, sans-serif';
      c.fillText(String(value),76,y,928);
    }
    text('SPINMASTER   /   TT',112,36,'#67e8f9');
    c.fillStyle='#fb923c'; c.beginPath(); c.arc(968,99,22,0,Math.PI*2); c.fill();
    text(type.toUpperCase(),286,42,'#fdba74');
    text(headline,405,86);
    text(number,623,164,'#67e8f9');
    text(detail,761,50);
    c.fillStyle='#ffffff36'; c.fillRect(76,884,928,2);
    text(footer,970,38,'#cbd5e1');
    const name = 'SpinMaster-'+Date.now()+'.png';
    const url = canvas.toDataURL('image/png');
    const native = window.Capacitor?.isNativePlatform?.();
    function download() {
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
    }
    canvas.toBlob(blob => {
      if (!blob) return line('Could not prepare image.');
      const files = [new File([blob],name,{type:'image/png'})];
      if (!native) button('Download PNG',download);
      if (native || navigator.canShare?.({files})) button('Share PNG',async () => {
        try {
          if (!native) return await navigator.share({files});
          const {Filesystem,Share} = Capacitor.Plugins;
          const file = await Filesystem.writeFile({path:name,data:url.split(',')[1],directory:'CACHE'});
          await Share.share({files:[file.uri]});
        } catch (e) { if (e.name !== 'AbortError') line('Sharing failed. '+e.message); }
      });
    });
  }
  function result(m) {
    card(m.disputed?.length ? 'Disputed result' : m.rk===0 ? 'Casual result' : 'Match result',
      m.a.n+' vs '+m.b.n,m.gw.join(' – '),m.g.split(',').join('  ·  '),new Date(m.ts).toLocaleDateString()+'   /   '+(m.dbl?'Doubles':'Singles'));
  }
  $('resultCard').onclick = () => result(data().matches.find(m=>m.id===state.lastRecordedMatchId) || {
    a:{n:getT1Name()},b:{n:getT2Name()},gw:[state.gamesWonT1,state.gamesWonT2],ts:Date.now(),
    g:state.gamesHistory.map(x=>x.t1Score+'-'+x.t2Score).join(','),dbl:state.isDoubles,rk:state.matchRanked?1:0});
  $('profileCard').onclick = () => {
    const p = data().players.find(x=>x.id===state.selectedProfilePlayerId);
    if (p) card('Player profile',p.name,p.rating+' ELO',p.wins+' wins   /   '+p.losses+' losses','Best winning streak · '+p.best);
  };

  // Only display names, draw positions and scores leave the app.
  function snapshot(t) {
    const names = t.entries.map(e=>e.name);
    const index = id => t.entries.findIndex(e=>e.id===id);
    const ctx = state.tourCtx;
    const fixtures = t.fixtures.filter(f=>!f.bye).map(f=>{
      const row = [f.r,index(f.a),index(f.b),f.w,...f.gw,f.wo || 0];
      if (!f.w && ctx?.tid===t.id && ctx.fid===f.id && !ctx.done && !$('viewMatch').classList.contains('hidden')) {
        row[4]=state.gamesWonT1; row[5]=state.gamesWonT2;
        row.push(state.currentT1Score,state.currentT2Score);
      }
      return row;
    });
    return {name:t.name,names,fixtures,champ:index(t.champ),
      rounds:Array.from({length:Math.max(0,...fixtures.map(f=>f[0]))},(_,i)=>Tournament.roundName(t,i+1)),
      standings:t.type==='rr'?Tournament.standings(t).map(x=>[index(x.e.id),x.w,x.l,x.gw-x.gl]):[]};
  }
  let air, selected;
  const relay = 'https://ntfy.sh/smtt-tour-';
  function stop() {
    const previous=air;
    air=null;
    $('broadcast').hidden=true;
    $('tourLive').textContent='Start spectator page';
    if (previous) {
      previous.controller?.abort();
      fetch(relay+previous.key,{method:'POST',body:'ended',keepalive:true}).catch(()=>{});
    }
  }
  async function send() {
    const a=air;
    if (!a || a.busy || Date.now()<a.after) return;
    const d=data(), t=d.tournaments.find(x=>x.id===a.id);
    if (!t || d.ns!==a.ns || d.ro) return stop();
    const raw=JSON.stringify(snapshot(t));
    if (raw===a.last && Date.now()-a.sent<60000) return;
    a.busy=true;
    a.controller=new AbortController();
    const timer=setTimeout(()=>a.controller.abort(),12000);
    try {
      let body=raw;
      if (window.CompressionStream) {
        const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
        body='gz:'+btoa(String.fromCharCode(...new Uint8Array(await new Response(stream).arrayBuffer())));
      }
      if (new Blob([body]).size>4000) throw Error('Draw exceeds relay size limit');
      const r=await fetch(relay+a.key,{method:'POST',body,signal:a.controller.signal});
      if (!r.ok) throw Error('Relay unavailable');
      if (air!==a) return;
      a.last=raw; a.sent=Date.now(); a.after=a.sent+2500;
      $('airStatus').textContent='Live · Sent '+new Date().toLocaleTimeString()+' · Keep this app open';
    } catch(e) {
      if (air===a) $('airStatus').textContent='Not live · '+e.message+' · Retrying';
      a.after=Date.now()+15000;
    } finally { clearTimeout(timer); a.busy=false; }
  }
  function tour(t) {
    selected=t.id;
    $('champCard').hidden=!t.champ;
    $('champCard').onclick=()=>card('Tournament champion',t.entries.find(e=>e.id===t.champ).name,'Champion',t.name,t.type==='rr'?'Round robin':'Knockout');
    $('tourLive').hidden=data().ro;
    $('tourLive').textContent=air?.id===selected?'Show spectator link':'Start spectator page';
    $('broadcast').hidden=air?.id!==selected;
  }
  $('tourLive').onclick=()=>{
    if (data().ro) return;
    if (air?.id===selected) { $('airUrl').select(); return; }
    if (!confirm('Publish the tournament name, player or team names, draw and scores on the public ntfy.sh relay? Anyone with the link can view them. Cached messages may remain after stopping. This replaces any current tournament broadcast.')) return;
    stop();
    const key=crypto.randomUUID();
    air={key,id:selected,ns:data().ns,after:0};
    $('airUrl').value='https://kaushikg183.github.io/spinmaster-tt/tournament.html#'+key;
    $('broadcast').hidden=false;
    $('tourLive').textContent='Show spectator link';
    $('airStatus').textContent='Connecting…';
    send();
  };
  $('copyAir').onclick=async()=>{
    try { await navigator.clipboard.writeText($('airUrl').value); showToast('Spectator link copied'); }
    catch { $('airUrl').select(); }
  };
  $('stopAir').onclick=stop;
  window.addEventListener('pagehide',stop);
  setInterval(send,1000);
  return {start,next,hold,tour,result};
})();
