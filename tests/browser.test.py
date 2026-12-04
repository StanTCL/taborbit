from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import tempfile
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
    ctx=p.chromium.launch_persistent_context(profile,executable_path='/usr/bin/chromium',headless=False,ignore_default_args=['--disable-extensions'],args=['--no-sandbox',f'--disable-extensions-except={root}',f'--load-extension={root}'])
    worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=10000)
    page=ctx.new_page(); page.goto(worker.url.replace('background.js','options.html'))
    expect(page.locator('#delayValue')).to_have_text('2.0 s')
    worker.evaluate('chrome.storage.sync.set({paused:true})')
    expect(page.locator('#paused')).to_be_checked()
    page.locator('#delaySeconds').evaluate("e=>{e.value=3.5;e.dispatchEvent(new Event('input'))}")
    expect(page.locator('#delayValue')).to_have_text('3.5 s')
    assert worker.evaluate("chrome.storage.sync.get({delaySeconds:2}).then(s=>s.delaySeconds)")==2
    page.locator('#delaySeconds').dispatch_event('change')
    expect(page.locator('#status')).to_have_text('Saved')
    assert worker.evaluate("chrome.storage.sync.get('delaySeconds').then(s=>s.delaySeconds)")==3.5
    page.locator('[data-delay="1"]').click(); expect(page.locator('#delayValue')).to_have_text('1.0 s')
    page.locator('#delayExact').fill('7.3');page.locator('#delayExact').press('Tab');expect(page.locator('#delayValue')).to_have_text('7.5 s')
    page.locator('#deadZone').evaluate("e=>{e.value=5;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}")
    expect(page.locator('#zoneValue')).to_have_text('±5 tabs')
    page.wait_for_timeout(250)
    assert worker.evaluate("chrome.storage.sync.get('deadZone').then(s=>s.deadZone)")==5
    page.reload(); expect(page.locator('#zoneValue')).to_have_text('±5 tabs');expect(page.locator('#delayValue')).to_have_text('7.5 s')
    page.locator('#reset').click();expect(page.locator('#delayValue')).to_have_text('2.0 s');expect(page.locator('#zoneValue')).to_have_text('±1 tabs')
    page.wait_for_timeout(250); assert worker.evaluate("chrome.storage.sync.get('delaySeconds').then(s=>s.delaySeconds)")==2
    ctx.close()
print('Chromium extension load, slider preview/commit, preset, precision, tolerance, persistence and reset passed')
