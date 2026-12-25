"""Run from repository root with local Chromium and Playwright. No Firebase or external traffic."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from shutil import which
from playwright.sync_api import sync_playwright
from pathlib import Path
import os

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or which('chromium'))
    context=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
    p=context.new_page()
    p.set_default_timeout(5000)
    errors=[]
    p.on('pageerror',lambda err:errors.append(str(err)))
    p.on('dialog',lambda dialog:dialog.accept())
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    p.route('**/index.html',lambda r:r.fulfill(body='<meta name="spinmaster-build" content="17">') if r.request.resource_type=='fetch' else r.continue_())
    p.goto(origin+'/')
    p.wait_for_function("typeof __SM !== 'undefined'")
    p.wait_for_timeout(800)
    p.evaluate("localStorage.setItem('spinmaster_d_regression-marker','do not change')")
    # Begin a TT match in the actual app, award two points and then switch.
    p.locator('#btnStartMatch').click()
    p.locator('#cardTeam1').click()
    p.locator('#cardTeam1').click()
    before=p.evaluate("({t1:state.currentT1Score,t2:state.currentT2Score,active:state.matchActive,ns:localStorage.getItem('spinmaster_d_regression-marker')})")
    assert before['t1']==2 and before['active'],before
    p.locator('[data-open-sport=tennis]').click()
    f=p.frame_locator('#sportsFrame')
    f.locator('#sportTitle').wait_for()
    assert f.locator('#sportTitle').inner_text()=='Tennis'
    assert p.locator('#sportsWorkspace').is_visible()
    # Use the actual rendered setup controls and score cards.
    def setup(a,b,settings=None):
        f.locator('#team1').fill(a); f.locator('#team2').fill(b)
        for k,v in (settings or {}).items(): f.locator('#field-'+k).select_option(str(v))
        f.locator('#matchForm button[type=submit]').click()
    def score(a,b):
        assert f.locator('#scoreA').inner_text()==str(a),f.locator('#scoreA').inner_text()
        assert f.locator('#scoreB').inner_text()==str(b),f.locator('#scoreB').inner_text()
    def press(action,n=1):
        # Re-find the dynamically rendered button after each scored action.
        f.locator('#actions').evaluate("(node,[id,n])=>{for(let i=0;i<n;i++){const b=node.querySelector('[data-action-id=\"'+id+'\"]'); if(!b)throw Error('missing '+id);b.click()}}",[action,n])
    def switch(s):f.locator('.sport-tab[data-sport='+s+']').click()
    def history(n):
        f.locator('[data-view=history]').click()
        assert f.locator('.history-item').count()==n
        f.locator('[data-view=match]').click()
    setup('Arka','Eight',{'bestOf':3})
    f.locator('.score-card.side-a').click();score('15','0')
    press('point-0',2);press('point-1',3);score('40','40')
    press('point-0');score('AD','40')
    f.locator('#undo').click();score('40','40')
    press('point-0',2);score('0','0')
    # Switching preserves an unfinished match per sport.
    switch('volleyball');setup('Delhi','Mumbai',{'bestOf':3,'regularPoints':21})
    press('timeout-0');assert 'timeout' in f.locator('#events').inner_text().lower()
    press('point-0',20);press('point-1',20);score('20','20')
    press('point-0');score('21','20');press('point-0');score('0','0')
    assert '1 set' in f.locator('#subA').inner_text()
    switch('tennis');score('0','0')
    assert '1 game' in f.locator('#subA').inner_text()
    press('point-0',44) # 11 games => completes first set (5 more) + second (6)
    assert f.locator('#resultPanel').is_visible()
    history(1)
    f.locator('#resultUndo').click()
    assert not f.locator('#resultPanel').is_visible()
    history(0)
    press('point-0');history(1)
    # Volleyball second set completes match, final score/history remain separate.
    switch('volleyball');assert '1 set' in f.locator('#subA').inner_text()
    press('point-0',21);assert f.locator('#resultPanel').is_visible();history(1)
    # Cricket team score, legal deliveries, two innings and target chase.
    switch('cricket');setup('India','Australia',{'overs':5,'maxWickets':1})
    press('wide');press('no-ball');score('2/0','0/0')
    assert '0.0' in f.locator('#subA').inner_text()
    press('run-4');score('6/0','0/0')
    assert '0.1' in f.locator('#subA').inner_text()
    press('wicket');score('6/1','0/0')
    assert 'need 7 runs' in f.locator('#matchStatus').inner_text()
    press('run-6');press('run-1')
    assert f.locator('#resultPanel').is_visible();assert 'Australia wins' in f.locator('#resultTitle').inner_text()
    history(1)
    f.locator('#resultUndo').click();assert 'need 1 run' in f.locator('#matchStatus').inner_text();history(0)
    press('run-1');history(1)
    # Check sport namespaces and TT unaffected before closing modal.
    data=p.evaluate("""() => Object.fromEntries(['tennis','volleyball','cricket'].map(s=>[s,JSON.parse(localStorage.getItem(SportStore(s).prefix+'local_matches_v1'))]))""")
    for sport,doc in data.items():assert doc['sport']==sport and len(doc['matches'])==1
    p.locator('#sportsClose').click();assert not p.locator('#sportsWorkspace').is_visible()
    after=p.evaluate("({t1:state.currentT1Score,t2:state.currentT2Score,active:state.matchActive,ns:localStorage.getItem('spinmaster_d_regression-marker')})")
    assert before==after,(before,after)
    # Reload standalone sports page, active match, archived history and responsive layout stay intact.
    p.goto(origin+'/sports-hub.html?sport=cricket')
    p.locator('#sportTitle').wait_for()
    p.locator('#resultPanel').wait_for()
    assert 'Australia wins' in p.locator('#resultTitle').inner_text()
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    p.locator('[data-view=history]').click();assert p.locator('.history-item').count()==1
    p.locator('#historySearch').fill('nonexistent');assert p.locator('.history-item').count()==0
    p.locator('#historySearch').fill('Australia');assert p.locator('.history-item').count()==1
    assert p.locator('#export').is_enabled()
    p.locator('[data-view=standings]').click()
    assert p.locator('.standings-table tbody tr').count()==2
    assert p.locator('.standings-table tbody tr').first.locator('td').nth(1).inner_text()=='Australia'
    p.locator('#rosterName').fill('England');p.locator('#rosterForm button').click()
    assert p.locator('.standings-table tbody tr').count()==3
    assert p.evaluate("JSON.parse(localStorage.getItem(SportStore('cricket').prefix+'local_matches_v1')).roster.includes('England')")
    assert not p.evaluate("JSON.parse(localStorage.getItem(SportStore('tennis').prefix+'local_matches_v1')).roster.includes('England')")
    p.locator('.sport-tab[data-sport=tennis]').click();assert 'Arka wins' in p.locator('#resultTitle').inner_text()
    # Print-friendly scorecards and HTML injection protection.
    p.locator('#resultNew').click()
    p.locator('#team1').fill('<script>test</script>');p.locator('#team2').fill('Player B')
    p.locator('#matchForm button[type=submit]').click()
    assert p.locator('#nameA').inner_text()=='<script>test</script>'
    assert not errors, errors
    context.close();browser.close()
server.shutdown()
print('Multi-sport UI, history, undo, persistence, isolation and TT-regression checks passed')
