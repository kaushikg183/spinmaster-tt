"""Check precached sports PWA after a first online launch, without external calls."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from shutil import which
from playwright.sync_api import sync_playwright
import os

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or which('chromium'))
    context=browser.new_context(service_workers='allow',viewport={'width':390,'height':844})
    p=context.new_page();p.set_default_timeout(12000)
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    p.goto(origin+'/sports-hub.html?sport=tennis')
    p.locator('#team1').fill('A');p.locator('#team2').fill('B')
    p.locator('#matchForm button[type=submit]').click()
    p.locator('[data-action-id=point-0]').click()
    p.wait_for_function("navigator.serviceWorker.controller !== null")
    assert p.evaluate("""async()=>{const c=await caches.open('spinmaster-tt-v17');for(const path of ['sports-hub.html','sports-hub.css','sports-hub.mjs','sports/tennis.mjs','sports/volleyball.mjs','sports/cricket.mjs'])if(!await c.match(path))return false;return true}""")
    context.set_offline(True)
    p.reload()
    p.locator('#scoreA').wait_for()
    assert p.locator('#scoreA').inner_text()=='15'
    p.locator('.sport-tab[data-sport=volleyball]').click()
    p.locator('#team1').fill('Red');p.locator('#team2').fill('Blue')
    p.locator('#matchForm button[type=submit]').click()
    p.locator('[data-action-id=point-0]').click()
    assert p.locator('#scoreA').inner_text()=='1'
    p.locator('.sport-tab[data-sport=tennis]').click()
    assert p.locator('#scoreA').inner_text()=='15'
    context.close();browser.close()
server.shutdown()
print('Offline sports workspace, precache and independent save checks passed')
