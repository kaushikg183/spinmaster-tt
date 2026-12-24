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
    run("""() => {
      const s=__SM;
      s.setData(s.sanitize({players:['Anna','Beth','Cal','Dan'].map((name,i)=>({name,id:name,r0:1300+100*i}))}));
      s.refreshAllRosterUI();
      document.querySelector('#typeDoublesBtn').click();
      ClubHub.profileExtras(s.D.players[0]);
    }""")
    assert run("document.querySelectorAll('#profileBadges .rarity').length") == 14
    assert run("new Set(ClubHub.ACH.map(x=>x.rarity)).size")==4
    def teams():
        return run("__SM.SLOTS.filter(x=>x.dbl).map(x=>document.getElementById(x.sel).value)")
    p.locator('#btnShuffle').click()
    assert 'four different' in p.locator('#pairHint').inner_text()
    for slot,name in zip(['A1','A2','B1','B2'],['Anna','Beth','Cal','Dan']):
        p.locator('#selectRoster'+slot).select_option(name)
    p.locator('#btnAutoBalance').click()
    assert teams()==['Anna','Dan','Beth','Cal'],teams()
    assert '0 ELO gap' in p.locator('#pairHint').inner_text()
    for i in range(6):
        previous=teams()
        p.locator('#btnShuffle').click()
        assert sorted(previous)==sorted(teams()) and previous[1]!=teams()[1]
    run("""() => {
      SMCloud.google=async()=>{throw Error('10: DEVELOPER_ERROR')};
      document.getElementById('btnGoogleSignIn').click();
    }""")
    assert 'latest official APK' in p.locator('#loginErrorMsg').text_content()
    assert p.locator('#btnGoogleSignIn').is_enabled()
    assert not errors,errors
    browser.close()
server.shutdown()
print('Step 5 checks passed')
