import tennis from './sports/tennis.mjs';
import volleyball from './sports/volleyball.mjs';
import cricket from './sports/cricket.mjs';

const ENGINES = Object.freeze({tennis, volleyball, cricket});
const DETAILS = {
  tennis:{icon:'🎾',label:'Player / pair',eyebrow:'RACKET SPORTS',note:'Choose the first server and match format. Standard 6–6 tie-breaks to 7, win by two.'},
  volleyball:{icon:'🏐',label:'Team',eyebrow:'COURT SPORTS',note:'Rally scoring. Track sets, side-outs and timeouts. Deciding set to 15, win by two.'},
  cricket:{icon:'🏏',label:'Team',eyebrow:'FIELD SPORTS',note:'Team-level limited-overs scorer. Wides and no-balls add one extra without using a delivery. No player scorecards or DLS yet.'}
};
const $ = id => document.getElementById(id);
const text = (id,value) => {$(id).textContent=String(value ?? '')};
const el = (tag,cls,content) => {const node=document.createElement(tag);if(cls)node.className=cls;if(content!=null)node.textContent=String(content);return node};
const show = (id,visible) => {$(id).hidden=!visible};
const safeSport = id => Object.prototype.hasOwnProperty.call(ENGINES,id) ? id : 'tennis';
const keyFor = id => window.SportStore(id).prefix + 'local_matches_v1';
const newDoc = id => ({version:1,sport:id,rev:0,active:null,matches:[],roster:[]});
const idFor = () => globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
let sport=safeSport(new URLSearchParams(location.search).get('sport')), doc, engine, state=null, view='match', storageError='', toastTimer, externalChange=false;

function reportStorage(message) {
  storageError=message;
  show('storageNotice',!!message);
  text('storageNotice',message);
}
function toast(message) {
  text('toast',message);show('toast',true);clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>show('toast',false),2500);
}
function validConfig(input, e) {
  if(!input||!Array.isArray(input.teams)||input.teams.length!==2||input.teams.some(n=>typeof n!=='string'||!n.trim()||n.length>50))return false;
  return e.settings.every(field=>field.options.some(o=>String(o.value)===String(input[field.id])));
}
function validMatch(m, e) {
  return m && typeof m.id==='string' && m.id.length<100 && Number.isFinite(m.startedAt) && validConfig(m.config,e) && Array.isArray(m.actions) && m.actions.length<=15000 && m.actions.every(a=>typeof a==='string' && a.length<100);
}
function replay(match,e) {
  if(!validMatch(match,e)) throw new Error('Invalid match record');
  let s=e.create(match.config);
  for(const id of match.actions){
    const next=e.apply(s,id);
    if(next===s) throw new Error('Invalid saved action');
    s=next;
  }
  return s;
}
function load() {
  storageError='';externalChange=false;state=null;reportStorage('');
  let result=newDoc(sport);
  try {
    const raw=localStorage.getItem(keyFor(sport));
    if(raw){
      const parsed=JSON.parse(raw);
      // Fail closed rather than replacing an unrecognized or cross-sport record.
      if(parsed?.version!==1||parsed.sport!==sport||!Number.isInteger(parsed.rev)||parsed.rev<0||!Array.isArray(parsed.matches))
        throw new Error('Unrecognized saved data');
      if(parsed.matches.some(m=>!validMatch(m,engine)||m.sport!==sport||!Number.isFinite(m.completedAt)))throw new Error('Invalid match history');
      if(parsed.active && (!validMatch(parsed.active,engine)||parsed.active.sport!==sport))throw new Error('Invalid active match');
      if(parsed.roster!==undefined && (!Array.isArray(parsed.roster)||parsed.roster.some(n=>typeof n!=='string'||!n.trim()||n.length>50)))throw new Error('Invalid roster');
      result={...parsed,roster:parsed.roster??[]};
      if(result.active)state=replay(result.active,engine);
    }
  }catch(error){
    // Preserve any unrecognized data. Do not overwrite it silently on scoring.
    externalChange=true;
    reportStorage('Saved data could not be opened. Existing data was left untouched. New scores will be temporary in this view; export your history before leaving.');
    result=newDoc(sport); state=null;
  }
  return result;
}
function save() {
  if(externalChange)return false;
  try {
    const raw=localStorage.getItem(keyFor(sport));
    const latest=raw?JSON.parse(raw):newDoc(sport);
    if(latest.sport!==sport || latest.rev!==doc.rev) {
      externalChange=true;
      reportStorage('Another window changed this sport. Reload to see the saved match. Your current changes are temporary.');
      return false;
    }
    const next={...doc,rev:doc.rev+1};
    localStorage.setItem(keyFor(sport),JSON.stringify(next));
    doc=next;
    if(storageError)reportStorage('');
    return true;
  }catch(error) {
    reportStorage('Could not save on this device. Keep this page open and export the scorecard or history before leaving.');
    return false;
  }
}
function setURL(id){
  try { const url=new URL(location.href);url.searchParams.set('sport',id);history.replaceState(null,'',url); }catch {}
}
function selectSport(id){
  if(!Object.prototype.hasOwnProperty.call(ENGINES,id))return;
  if(doc && id===sport)return;
  if(doc?.active && storageError && !confirm('Some scores are not saved. Switch sports and leave this temporary match?'))return;
  sport=id;engine=ENGINES[id];doc=load();view='match';setURL(id);
  document.body.dataset.sport=id;
  document.title='SpinMaster | '+engine.name;
  const d=DETAILS[id];text('sportTitle',engine.name);text('eyebrow',d.eyebrow);text('sportDescription',engine.description);text('sportIcon',d.icon);
  text('teamLabel1',d.label+' 1');text('teamLabel2',d.label+' 2');text('rosterTitle',sport==='tennis'?'Players & standings':'Teams & standings');text('rosterLabel','Add a '+(sport==='tennis'?'player or pair':'team'));$('historySearch').value='';
  text('setupNote',d.note+' Scores are saved separately on this device.');
  document.querySelectorAll('[data-sport]').forEach(b=>{
    if(b.tagName==='BODY')return;
    const selected=b.dataset.sport===id;b.classList.toggle('active',selected);b.setAttribute('aria-current',selected?'page':'false');
  });
  buildSettings();
  render();
}
const normalized = name=>String(name??'').trim().toLowerCase();
function allNames(){
  const unique=new Map();
  for(const name of [...doc.roster,...doc.matches.flatMap(m=>m.config.teams),...(doc.active?.config?.teams??[])]){
    if(!unique.has(normalized(name)))unique.set(normalized(name),name);
  }
  return [...unique.values()].sort((a,b)=>a.localeCompare(b));
}
function registerName(name){
  if(!doc.roster.some(n=>normalized(n)===normalized(name)))doc.roster.push(name);
}
function updateNameSuggestions(){
  const list=$('sportNames');list.replaceChildren();
  for(const name of allNames()){const option=el('option');option.value=name;list.append(option)}
}
function buildSettings() {
  $('settings').replaceChildren();updateNameSuggestions();
  const last=doc.matches.at(-1)?.config;
  $('team1').value=last?.teams[0]??'';
  $('team2').value=last?.teams[1]??'';
  for(const field of engine.settings){
    const label=el('label','',field.label);
    const select=el('select');select.name=field.id;select.id='field-'+field.id;
    for(const option of field.options){
      const node=el('option','',option.label);node.value=String(option.value);select.append(node);
    }
    select.value=String(last?.[field.id]??field.default);
    if(!select.value)select.value=String(field.default);
    label.append(select);$('settings').append(label);
  }
}
function updateHistory(){
  // Keep the active match and its stored result in lockstep. Undoing the
  // winning point removes the not-yet-final result until the match ends again.
  const summary=engine.view(state);
  const existing=doc.matches.findIndex(m=>m.id===doc.active.id);
  if(summary.completed){
    const record={...doc.active,actions:[...doc.active.actions],completedAt:existing>=0?doc.matches[existing].completedAt:Date.now()};
    if(existing>=0)doc.matches[existing]=record;else doc.matches.push(record);
  }else if(existing>=0)doc.matches.splice(existing,1);
}
function act(actionId){
  if(!doc.active||!state||engine.view(state).completed)return;
  if(doc.active.actions.length>=15000){toast('Match event limit reached. Export before continuing.');return}
  const next=engine.apply(state,actionId);
  if(next===state)return;
  state=next;doc.active={...doc.active,actions:[...doc.active.actions,actionId]};
  updateHistory();const saved=save();
  if(engine.view(state).completed)toast(saved?'Match complete · saved to history':'Match complete · not saved to storage');
  render();
}
function undo(){
  if(!doc.active?.actions.length)return;
  const next={...doc.active,actions:doc.active.actions.slice(0,-1)};
  try{state=replay(next,engine);doc.active=next;updateHistory();save();render();toast('Last action undone')}catch{toast('Could not undo the action')}
}
function newMatch(){
  if(doc.active && !engine.view(state).completed && !confirm('Discard this unfinished '+engine.name.toLowerCase()+' match? Completed matches are kept.'))return;
  const last=doc.active?.config;
  doc.active=null;state=null;save();buildSettings();
  if(last){
    $('team1').value=last.teams[0];$('team2').value=last.teams[1];
    for(const f of engine.settings)$('field-'+f.id).value=String(last[f.id]);
  }
  view='match';render();$('team1').focus();
}
function formatRecord(record, s){
  const v=engine.view(s);
  const stats=v.stats.map(x=>x.label+': '+x.value);
  return ['SPINMASTER · '+engine.name.toUpperCase(),record.config.teams[0]+' '+v.scores[0]+' — '+v.scores[1]+' '+record.config.teams[1],v.subscores.join(' | '),v.status,...stats].join('\n');
}
async function copyRecord(record,s){
  const value=formatRecord(record,s);
  try{
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);toast('Scorecard copied');return}
  }catch{}
  const ta=el('textarea');ta.value=value;ta.style.position='fixed';ta.style.left='-10000px';document.body.append(ta);ta.select();
  try{if(document.execCommand('copy'))toast('Scorecard copied');else throw new Error()}catch{window.prompt('Copy this scorecard:',value)}finally{ta.remove()}
}
function renderHistory(){
  const list=$('historyList');list.replaceChildren();text('historyCount',doc.matches.length);
  $('export').disabled=!doc.matches.length&&!doc.active;
  if(!doc.matches.length){list.append(el('div','history-empty','No completed matches yet. Your scores will appear here after the final point.'));return}
  const query=normalized($('historySearch').value);
  const filtered=[...doc.matches].reverse().filter(m=>!query||m.config.teams.some(name=>normalized(name).includes(query)));
  if(!filtered.length){list.append(el('div','history-empty','No matches found.'));return}
  for(const match of filtered) {
    let s;try{s=replay(match,engine)}catch{continue}
    const v=engine.view(s);if(!v.completed)continue;
    const section=el('article','history-item');
    section.append(el('div','history-date',new Date(match.completedAt).toLocaleString()));
    section.append(el('h3','',match.config.teams.join(' vs ')));
    section.append(el('div','history-result',v.status));
    section.append(el('p','smallprint',v.scores.join(' – ')+' · '+v.subscores.join(' | ')));
    const details=el('details');details.append(el('summary','','View scorecard'));
    for(const st of v.stats)details.append(el('p','',st.label+': '+st.value));
    section.append(details);
    const actions=el('div','history-actions');const copy=el('button','quiet','Copy scorecard');copy.type='button';copy.onclick=()=>copyRecord(match,s);actions.append(copy);section.append(actions);
    list.append(section);
  }
}
function renderStandings(){
  const list=$('standingsList');list.replaceChildren();
  const table=new Map(allNames().map(name=>[normalized(name),{name,played:0,wins:0,losses:0,ties:0}]));
  for(const match of doc.matches){
    let v;try{v=engine.view(replay(match,engine))}catch{continue}
    if(!v.completed)continue;
    match.config.teams.forEach((name,side)=>{
      const t=table.get(normalized(name));if(!t)return;t.played++;
      if(v.winner===null)t.ties++;else if(v.winner===side)t.wins++;else t.losses++;
    });
  }
  const data=[...table.values()].sort((a,b)=>b.wins-a.wins || (b.played?b.wins/b.played:0)-(a.played?a.wins/a.played:0) || a.losses-b.losses || a.name.localeCompare(b.name));
  if(!data.length){list.append(el('div','history-empty','Add your players or teams, or start a match to build standings.'));return}
  const wrap=el('div','standings-wrap');const t=el('table','standings-table');const head=el('thead');const row=el('tr');
  for(const h of ['#','Name','P','W','L','T','Win %'])row.append(el('th','',h));
  head.append(row);t.append(head);const body=el('tbody');
  data.forEach((entry,i)=>{
    const tr=el('tr');
    [i+1,entry.name,entry.played,entry.wins,entry.losses,entry.ties,entry.played?Math.round(100*entry.wins/entry.played)+'%':'—'].forEach((value,k)=>tr.append(el('td',k===1?'name-cell':'',value)));
    body.append(tr);
  });
  t.append(body);wrap.append(t);list.append(wrap);
}
function render(){
  const matchView=view==='match'; const active=!!doc.active && !!state;
  show('setupPanel',matchView&&!active);show('livePanel',matchView&&active);show('historyPanel',view==='history');show('standingsPanel',view==='standings');
  document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-pressed',b.dataset.view===view?'true':'false')});
  text('historyCount',doc.matches.length);
  if(view==='history'){renderHistory();return}if(view==='standings'){renderStandings();return}
  if(!active)return;
  const v=engine.view(state);
  text('nameA',doc.active.config.teams[0]);text('nameB',doc.active.config.teams[1]);
  text('scoreA',v.scores[0]);text('scoreB',v.scores[1]);text('subA',v.subscores[0]);text('subB',v.subscores[1]);
  text('matchStatus',v.status);
  document.querySelectorAll('.score-card').forEach((card,side)=>{
    const activeSide=!v.completed && (sport==='cricket'?state.batting===side:sport==='volleyball'?state.server===side: String(v.subscores[side]).includes('SERVE'));
    card.classList.toggle('playing',activeSide);
    const label=card.querySelector('.side-tag');
    label.textContent=activeSide?(sport==='cricket'?'BATTING':'SERVING'):'SIDE 0'+(side+1);
  });
  const tag=$('matchTag');tag.replaceChildren(el('i'),document.createTextNode(v.completed?'MATCH COMPLETE':'LIVE MATCH'));
  show('controlsPanel',!v.completed);show('resultPanel',v.completed);
  $('undo').disabled=doc.active.actions.length===0;$('resultUndo').disabled=doc.active.actions.length===0;
  if(v.completed){
    text('resultTitle',v.winner===null?'Match tied':doc.active.config.teams[v.winner]+' wins!');
    text('resultDescription',v.status+(storageError?' · Storage not confirmed':' · Saved to this device'));
  }
  const stats=$('stats');stats.replaceChildren();
  for(const item of v.stats){const tile=el('div','stat');tile.append(el('span','',item.label),el('strong','',item.value));stats.append(tile)}
  const events=$('events');events.replaceChildren();
  const recent=[...v.history].slice(-12).reverse();
  if(!recent.length)events.append(el('li','','Waiting for the first play…'));
  for(const line of recent)events.append(el('li','',line));
  const actions=$('actions');actions.replaceChildren();
  if(!v.completed){
    const valid=engine.actions(state);
    for(const side of [0,1,null]){
      const group=valid.filter(action=>action.team===side);
      if(!group.length)continue;
      const wrapper=el('div');wrapper.append(el('div','actions-group-label',side===null?'Match settings':doc.active.config.teams[side]));
      const grid=el('div','actions-group');
      for(const a of group){
        const b=el('button','action '+(['primary','secondary','danger'].includes(a.variant)?a.variant:'secondary'),a.label);b.type='button';b.dataset.actionId=a.id;b.setAttribute('aria-label',(side===null?'':doc.active.config.teams[side]+': ')+a.label);b.onclick=()=>act(a.id);grid.append(b);
      }
      wrapper.append(grid);actions.append(wrapper);
    }
  }
  // Tap a side card to award a point for racket/court sports (not cricket).
  document.querySelectorAll('.score-card').forEach((card,side)=>{
    const action=engine.actions(state).find(a=>a.team===side && a.variant==='primary');
    const clickable=!v.completed && sport!=='cricket' && action;
    card.classList.toggle('clickable',!!clickable);
    card.onclick=clickable?()=>act(action.id):null;
    card.onkeydown=clickable?event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();act(action.id)}}:null;
    if(clickable){card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label',doc.active.config.teams[side]+' score '+v.scores[side]+', award a point');card.title='Tap to award point'}
    else{card.removeAttribute('tabindex');card.removeAttribute('role');card.removeAttribute('aria-label');card.removeAttribute('title')}
  });
}
$('matchForm').addEventListener('submit',ev=>{
  ev.preventDefault();
  const fd=new FormData(ev.currentTarget);
  const names=[String(fd.get('team1')??'').trim(),String(fd.get('team2')??'').trim()];
  if(names.some(n=>!n)){toast('Enter both player or team names');return}
  if(names[0].toLowerCase()===names[1].toLowerCase()){toast('Choose two different names');return}
  const config={teams:names};for(const field of engine.settings)config[field.id]=fd.get(field.id);
  if(!validConfig(config,engine)){toast('Check the match format');return}
  for(const name of names)registerName(name);updateNameSuggestions();
  doc.active={id:idFor(),sport,config,actions:[],startedAt:Date.now()};
  state=engine.create(config);save();view='match';render();$('livePanel').scrollIntoView({block:'start'});
});
document.querySelectorAll('.sport-tab[data-sport]').forEach(b=>b.onclick=()=>selectSport(b.dataset.sport));
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render()});
$('rosterForm').addEventListener('submit',ev=>{
  ev.preventDefault();const name=$('rosterName').value.trim();
  if(!name)return;if(allNames().some(n=>normalized(n)===normalized(name))){toast('That name is already in this sport');return}
  registerName(name);save();$('rosterName').value='';updateNameSuggestions();renderStandings();toast('Name added to this sport');
});
$('historySearch').addEventListener('input',renderHistory);
$('undo').onclick=undo;$('resultUndo').onclick=undo;$('newMatch').onclick=newMatch;$('resultNew').onclick=newMatch;
$('copy').onclick=()=>copyRecord(doc.active,state);$('resultCopy').onclick=()=>copyRecord(doc.active,state);
$('export').onclick=()=>{
  const blob=new Blob([JSON.stringify(doc,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download='spinmaster-'+sport+'-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('Export prepared')
};
document.querySelectorAll('[data-tt]').forEach(a=>a.addEventListener('click',event=>{
  if(window.parent!==window){event.preventDefault();window.parent.postMessage({type:'spinmaster-close-sports'},location.origin)}
}));
window.addEventListener('message',event=>{
  if(event.origin===location.origin && event.source===window.parent && event.data?.type==='spinmaster-select-sport' && Object.prototype.hasOwnProperty.call(ENGINES,event.data.sport)) selectSport(event.data.sport);
});
window.addEventListener('storage',event=>{
  if(event.key===keyFor(sport)){
    externalChange=true;reportStorage('This sport changed in another window. Reload to continue using the saved match.');
  }
});
selectSport(sport);
if(window.parent===window && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('service-worker.js').catch(()=>{});
}
