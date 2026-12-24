"""Run from the repo root with Python Playwright and Chromium installed."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread

from shutil import which
from playwright.sync_api import sync_playwright

server = ThreadingHTTPServer(('127.0.0.1', 0), SimpleHTTPRequestHandler)
Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    p = browser.new_page(viewport={'width':375,'height':780}, service_workers='block')
    p.set_default_timeout(3500)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('**/*', lambda r: r.continue_() if '127.0.0.1' in r.request.url else r.abort())
    p.route('**/index.html', lambda r: r.fulfill(body='<meta name="spinmaster-build" content="99">'))
    p.goto(f'http://127.0.0.1:{server.server_port}/')
    run = p.evaluate
    p.on('dialog',lambda d:d.accept())
    p.evaluate("""() => {
      const real=Date.now;
      window.offset=0;
      Date.now=()=>real()+offset;
      state.p1Name='Ann';state.p2Name='Ben';
      state.currentGameNumber=1;
      MatchDay.start();
      offset=600010;
    }""")
    p.wait_for_function("document.getElementById('expedite').innerText.includes('Check expedite')")
    run("MatchDay.next();state.currentT1Score=9;state.currentT2Score=9;offset+=600010")
    p.wait_for_function("document.getElementById('expedite').textContent.includes('18 or more')")
    run("document.getElementById('umpOpen').click()")
    p.get_by_text('Let',exact=True).click()
    p.get_by_text('🟨 Yellow',exact=True).first.click()
    assert '9–9' in p.locator('dialog[open]').inner_text()
    p.get_by_text('Undo call',exact=True).click()
    p.locator('dialog[open] button').first.click()
    run("""() => {
      const s=__SM,players=['Ann','Ben','Cal','Dia'].map(name=>({id:name,name}));
      s.setData(s.sanitize({players}));
      const t=Tournament.createTournament({name:'City Cup',type:'rr',tg:11,bo:3,
        entries:players.map(p=>({name:p.name,pids:[p.id]}))});
      s.D.tournaments=[t];
      const f=t.fixtures[0];
      state.tourCtx={tid:t.id,fid:f.id};
      document.getElementById('viewMatch').classList.remove('hidden');
      MatchDay.tour(t);
      window.packets=[];
      window.fetch=async (url,opts)=>{packets.push(opts.body);return {ok:true}};
      document.getElementById('tourLive').click();
    }""")
    p.wait_for_function("packets.length>0")
    viewer=browser.new_page(viewport={'width':375,'height':780})
    viewer.on('pageerror',lambda e:errors.append(str(e)))
    viewer.add_init_script("window.EventSource=class {constructor(){window.feed=this} close(){}}")
    viewer.goto(f'http://127.0.0.1:{server.server_port}/tournament.html#'+run("document.getElementById('airUrl').value.split('#')[1]"))
    def deliver():
        viewer.evaluate("message=>feed.onmessage({data:JSON.stringify({message,time:Date.now()/1000})})",run('packets.at(-1)'))
    deliver()
    assert viewer.locator('h1').inner_text()=='City Cup', errors
    assert '9' in viewer.locator('.live').inner_text()
    assert 'Ann' in viewer.locator('#rank').inner_text()
    run("""() => {
      const t=__SM.D.tournaments[0];
      state.tourCtx.done=true;
      t.fixtures.forEach(f=>Tournament.applyResult(t,f,1,{gw:[2,0],pt:[22,7]}));
      MatchDay.tour(t);offset+=5000;
    }""")
    p.wait_for_function('packets.length>1')
    deliver()
    assert viewer.locator('#champ').inner_text()
    assert viewer.locator('.live').count()==0
    assert viewer.evaluate('document.body.scrollWidth<=375')
    run("document.getElementById('stopAir').click()")
    deliver()
    assert viewer.locator('#status').text_content()=='Broadcast ended'
    run("state.selectedProfilePlayerId='Ann'")
    for id in ['champCard','profileCard','resultCard']:
        run("document.getElementById('"+id+"').click()")
        with p.expect_download() as download:
            p.get_by_text('Download PNG').click()
        image=download.value.path().read_bytes()
        assert image[:4]==b'\x89PNG' and int.from_bytes(image[16:20],'big')==1080
        p.locator('dialog[open] button').first.click()
    assert not errors,errors
    browser.close()
server.shutdown()
print('Matchday checks passed')
