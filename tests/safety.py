"""Run from the repo root with Python Playwright and Chromium installed."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import json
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
    assert not errors, errors
    p.locator('#releaseNotice').wait_for()
    run("""() => {
      const s=__SM;
      const players=['Ann','Ben'].map(name=>({id:name,name}));
      const [a,b]=players.map(({name})=>({n:name,names:[name],ids:[name]}));
      const m={id:'m1',a,b,ts:1,w:1,gw:[2,0],pt:[22,10],g:'11-4,11-6',tg:11,bo:3,rule:2};
      s.setData(s.sanitize({players,matches:[m]}));
      s.commit();
      window.before=s.payload();
      document.querySelector('#manageResults').click();
    }""")
    assert run("""() => {
      const s = __SM;
      if (before.sport !== 'table-tennis' || before.matches[0].sport !== before.sport) return false;
      const other = SportStore('example');
      for (const scope of ['users','clubs']) {
        if (TTStore.documentPath(scope,'u').join('/') !== scope+'/u') return false;
        if (other.documentPath(scope,'u').join('/') !== scope+'/u/sports/example') return false;
      }
      if (TTStore.prefix === other.prefix || TTStore.recoveryPrefix === other.recoveryPrefix) return false;
      for (const key of ['players','matches','tournaments','bin']) {
        try { s.mergeData(before,{[key]: [{sport:'example',id:'Ann'}]}); return false; }
        catch (e) { if (!e.message.includes('different sports')) throw e; }
      }
      try { s.setData({...before,sport:'example'}); return false; }
      catch (e) { if (!e.message.includes('different sports')) throw e; }
      return s.D.players[0].rating === 1516 &&
        TableTennis.gameWinner(11,10,11,true) === 0 &&
        TableTennis.gameWinner(11,10,11,false) === 1 &&
        TableTennis.gameWinner(10,12,11,true) === 2;
    }""")
    answers = ['9-11,10-12','Wrong side','Duplicate','Mistaken deletion']
    alerts = []
    def handle(d):
        if d.type == 'alert':
            alerts.append(d.message)
        d.accept(answers.pop(0) if d.type == 'prompt' else None)
    p.on('dialog',handle)
    def click(name):
        p.get_by_role('button', name=name, exact=True).click()
        assert not errors, errors
    click('Edit score')
    assert run('__SM.D.players[0].rating < 1500'), alerts
    assert run('__SM.mergeData(before,__SM.payload()).matches[0].w===2')
    click('Backups')
    with p.expect_download() as dl:
        click('Export JSON')
    click('Back to matches')
    click('Delete')
    assert run('__SM.D.players[0].rating===1500 && !__SM.mergeData(before,__SM.payload()).matches.length')
    click('Recycle bin (1)')
    click('Recover')
    assert run('__SM.D.log.length===3 && __SM.D.matches.length===1')
    run('__SM.D.players[0].name="New"; __SM.commit()')
    click('Backups')
    with p.expect_file_chooser() as fc:
        click('Restore file')
    legacy = json.loads(dl.value.path().read_text())
    del legacy['data']['sport']
    del legacy['data']['matches'][0]['sport']
    fc.value.set_files({'name':'legacy.json','mimeType':'application/json','buffer':json.dumps(legacy).encode()})
    p.wait_for_timeout(200)
    assert run('__SM.D.players[0].name==="Ann"'), alerts
    click('Backups')
    click('Undo last restore')
    assert run('__SM.D.players[0].name==="New"')
    assert not alerts, alerts
    assert not errors, errors
    click('Backups')
    with p.expect_file_chooser() as fc:
        click('Restore file')
    fc.value.set_files({'name':'bad.json','mimeType':'application/json','buffer':b'{}'})
    p.wait_for_timeout(200)
    assert alerts.pop().startswith('Invalid')
    assert run('__SM.D.players[0].name==="New"')
    click('Back to matches')
    answers.append('11-10,11-8')
    click('Edit score')
    assert 'Invalid game' in alerts.pop()
    click('Close')
    run("""() => {
      const t=Tournament.createTournament({type:'ko',name:'Cup',bo:3,tg:11,
        entries:['Ann','Ben'].map(name=>({name,pids:[name]}))});
      const f=t.fixtures[0];
      f.a='e1'; f.b='e2';
      Tournament.applyResult(t,f,2,{gw:[0,2],pt:[19,23],mid:'m1'});
      __SM.D.tournaments=[t];
      document.querySelector('#manageResults').click();
    }""")
    answers.extend(['11-3,11-7','Check winner','Remove final','Recover final'])
    click('Edit score')
    assert run('__SM.D.tournaments[0].champ==="e1"'), alerts
    click('Delete')
    assert run('__SM.D.tournaments[0].status==="active"')
    click('Recycle bin (1)')
    click('Recover')
    assert run('__SM.D.tournaments[0].champ==="e1"'), alerts
    click('Close')
    run('__SM.D.ro=true; document.querySelector("#manageResults").click()')
    assert p.get_by_role('button',name='Edit score').count()==0
    assert p.get_by_role('button',name='Backups',exact=True).count()==0
    assert not errors and not alerts, (errors,alerts)
    click('Close')
    run("""() => {
      const cl=ClubLink.state;
      cl.user={uid:'user'};
      cl.member={pid:'Ann',clubId:'test',scorer:true};
      __SM.D.ns='club_test';
      window.sent=[];
      SMCloud.club.submit=async (club,id,item)=>sent.push(item);
      document.querySelector('#manageResults').click();
    }""")
    click('Score a match')
    p.get_by_label('A1').select_option('Ann')
    p.get_by_label('B1').select_option('Ben')
    click('B 0')
    click('Undo point')
    p.get_by_label('Best of').select_option('1')
    for i in range(11):
        click('A '+str(i))
    assert p.get_by_label('Game scores').input_value()=='11-0'
    click('Submit score')
    assert alerts.pop().startswith('Sent.')
    click('Confirm this result')
    answers.append('Wrong side')
    click('Dispute')
    assert run('sent.map(x=>x.kind)')==['score','confirm','dispute'],alerts
    assert run('__SM.D.matches.length===1')
    click('Close')
    run("""() => {
      const cl=ClubLink.state;
      cl.user={uid:'owner'};
      cl.member=null;
      cl.ownerId='c_owner';
      cl.members=[{pid:'Ann',uid:'user',name:'Ann'}];
      __SM.D.ns='u_owner';
      __SM.D.ro=false;
      SMCloud.club.setScorer=async (...args)=>window.role=args;
      document.querySelector('#manageResults').click();
    }""")
    click('Club scorers')
    click('Make scorer')
    assert run('role')==['c_owner','user',True]
    assert not errors and not alerts, (errors,alerts)
    p.add_init_script("window.Capacitor={isNativePlatform:()=>true,Plugins:{}}")
    p.route('**/releases/latest', lambda r: r.fulfill(json={
        'name':'SpinMaster TT build 20','assets':[{'name':'SpinMaster-TT.apk'}]}))
    p.reload()
    p.get_by_role('button',name='Get APK').wait_for()
    assert not errors, errors
    browser.close()
    print('Safety checks passed')
server.shutdown()
