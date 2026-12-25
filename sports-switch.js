// Open new sport workspaces inside the same app to keep any active TT
// match, clock, login and lifecycle alive. All scoring data is separate.
(() => {
  const dialog = document.getElementById('sportsWorkspace');
  const frame = document.getElementById('sportsFrame');
  const close = document.getElementById('sportsClose');
  if(!dialog||!frame||!close)return;
  let selected = 'tennis', ready = false, previous = null;
  const allowed = new Set(['tennis','volleyball','cricket']);
  const secure = ['http:','https:'].includes(location.protocol);
  const sendSport = () => {
    if(ready && secure)frame.contentWindow.postMessage({type:'spinmaster-select-sport',sport:selected},location.origin);
  };
  frame.addEventListener('load',()=>{if(frame.getAttribute('src')){ready=true;sendSport()}});
  const closeWorkspace = () => {if(dialog.open)dialog.close()};
  close.addEventListener('click',closeWorkspace);
  dialog.addEventListener('close',()=>{previous?.focus();});
  window.addEventListener('message',event=>{
    if(secure && event.origin===location.origin && event.source===frame.contentWindow && event.data?.type==='spinmaster-close-sports')closeWorkspace();
  });
  document.querySelectorAll('[data-open-sport]').forEach(link=>{
    link.addEventListener('click',event=>{
      if(!secure||typeof dialog.showModal!=='function'||!allowed.has(link.dataset.openSport)||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      // The original TT clock continues while another workspace is visible.
      if(typeof state!=='undefined' && state.matchActive && !state.matchFinished &&
        !confirm('Your table tennis match will stay open and its clock will keep running. Switch sports?')){
        event.preventDefault();return;
      }
      event.preventDefault();selected=link.dataset.openSport;previous=link;
      if(!frame.getAttribute('src')){frame.src='sports-hub.html?sport='+encodeURIComponent(selected)}
      else sendSport();
      if(!dialog.open)dialog.showModal();
      close.focus();
    });
  });
})();
