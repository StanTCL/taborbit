from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import tempfile
import time
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
    ctx = p.chromium.launch_persistent_context(
        profile,
        channel="chromium",
        headless=True,
        args=[f"--disable-extensions-except={root}", f"--load-extension={root}"],
    )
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

    # Drive the extension via real tab activation before and after stopping its MV3 worker.
    first, second, window_id = page.evaluate("""async () => {
        const current = await chrome.tabs.getCurrent();
        await chrome.storage.sync.set({
            paused: false, centreStyle: 'smart', delaySeconds: 0,
            cooldownSeconds: 0, smartNew: false
        });
        const tabs = await Promise.all([0, 1].map(() =>
            chrome.tabs.create({windowId: current.windowId, url: 'about:blank', active: false})
        ));
        await chrome.tabs.update(tabs[0].id, {active: true});
        return [tabs[0].id, tabs[1].id, current.windowId];
    }""")
    key = f"focus_{window_id}"
    async_seen = """async ([key, id]) =>
        Boolean((await chrome.storage.session.get(key))[key]?.[id]?.count)
    """
    page.wait_for_function(async_seen, arg=[key, first], timeout=10000)
    cdp = ctx.new_cdp_session(page)
    versions = {}

    def remember_versions(event):
        for version in event["versions"]:
            if version["scriptURL"] == worker.url:
                versions[version["versionId"]] = version["runningStatus"]

    def await_worker_status(status, version_id=None):
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            for identifier, state in versions.items():
                if state == status and (version_id is None or identifier == version_id):
                    return identifier
            page.wait_for_timeout(25)
        raise AssertionError(f"Worker did not reach {status!r}; CDP states: {versions!r}")

    cdp.on("ServiceWorker.workerVersionUpdated", remember_versions)
    cdp.send("ServiceWorker.enable")
    version_id = await_worker_status("running")
    cdp.send("ServiceWorker.stopWorker", {"versionId": version_id})
    await_worker_status("stopped", version_id)
    page.evaluate("id => chrome.tabs.update(id, {active: true})", second)
    page.wait_for_function(async_seen, arg=[key, second], timeout=10000)
    assert page.evaluate(async_seen, [key, first]), "Smart Focus history was lost across restart"
    cdp.detach()
    print("Chromium: Smart Focus survived an actual extension worker stop and restart")
    ctx.close()
print('Chromium extension load, slider preview/commit, preset, precision, tolerance, persistence and reset passed')
