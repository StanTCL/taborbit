from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import tempfile
import time
root=Path(__file__).resolve().parents[1]

def wait_for_browser_value(page, predicate, arg=None, timeout=10000):
    """Poll the resolved browser API result, not the Promise returned by a predicate."""
    deadline = time.monotonic() + timeout / 1000
    while time.monotonic() < deadline:
        if page.evaluate(predicate, arg):
            return
        page.wait_for_timeout(25)
    raise AssertionError(f"Timed out waiting for the browser state: {predicate}")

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
    wait_for_browser_value(page, async_seen, arg=[key, first], timeout=10000)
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
    wait_for_browser_value(page, async_seen, arg=[key, second], timeout=10000)
    assert page.evaluate(async_seen, [key, first]), "Smart Focus history was lost across restart"
    cdp.detach()
    print("Chromium: Smart Focus survived an actual extension worker stop and restart")

    ctx.close()

# Use a clean profile so pending activation/storage events from the restart test
# cannot alter the isolation fixture while its windows and groups are being set up.
with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
    ctx = p.chromium.launch_persistent_context(
        profile,
        channel="chromium",
        headless=True,
        args=[f"--disable-extensions-except={root}", f"--load-extension={root}"],
    )
    worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=10000)
    worker.evaluate("chrome.storage.sync.set({paused:true})")
    page = ctx.new_page()
    page.goto(worker.url.replace("background.js", "options.html"))
    expect(page.locator("#paused")).to_be_checked()
    # Exercise actual API events; test only this disposable profile's blank tabs.
    fixture = page.evaluate("""async () => {
        const {windowId} = await chrome.tabs.getCurrent();
        await chrome.storage.sync.set({paused:true});
        const make = async (w, props = {}) =>
            (await chrome.tabs.create({windowId:w, url:'about:blank', active:false, ...props})).id;
        const pinned = await make(windowId, {pinned:true});
        const grouped = [await make(windowId), await make(windowId)];
        const group = await chrome.tabs.group({tabIds:grouped});
        const target = await make(windowId);
        const peers = [await make(windowId), await make(windowId)];
        const other = await chrome.windows.create({focused:false, url:'about:blank'});
        await make(other.id);
        await make(other.id);
        await chrome.windows.update(windowId, {focused:true});
        const snapshot = async w => (await chrome.tabs.query({windowId:w}))
            .sort((a,b) => a.index-b.index)
            .map(t => ({id:t.id, pinned:t.pinned, group:t.groupId}));
        const primary = await snapshot(windowId);
        const secondary = await snapshot(other.id);
        return {windowId, otherId:other.id, pinned, grouped, group, target, peers, primary, secondary};
    }""")
    assert fixture["primary"][0] == {"id": fixture["pinned"], "pinned": True, "group": -1}
    assert [t["id"] for t in fixture["primary"] if t["group"] == fixture["group"]] == fixture["grouped"]
    assert [t["id"] for t in fixture["primary"][-3:]] == [fixture["target"], *fixture["peers"]]

    page.evaluate("""async f => {
        // Keep the control tab fixed when unpausing before the foreground test.
        await chrome.tabs.update(f.pinned, {active:true});
        await chrome.storage.sync.set({
            paused:false, mode:'right', delaySeconds:0,
            smartNew:false, cooldownSeconds:0, manualProtect:false, skipGrouped:true
        });
        await chrome.tabs.update(f.secondary[1].id, {active:true});
        await chrome.tabs.update(f.target, {active:true});
    }""", fixture)
    wait_for_browser_value(page, """async f => {
        const tabs = await chrome.tabs.query({windowId:f.windowId});
        return (await chrome.tabs.get(f.target)).index === tabs.length-1;
    }""", arg=fixture, timeout=10000)
    actual = page.evaluate("""async f => {
        const snapshot = async w => (await chrome.tabs.query({windowId:w}))
            .sort((a,b) => a.index-b.index)
            .map(t => ({id:t.id, pinned:t.pinned, group:t.groupId}));
        return [await snapshot(f.windowId), await snapshot(f.otherId)];
    }""", fixture)
    before = fixture["primary"]
    expected_primary = [*before[:-3], *before[-2:], before[-3]]
    assert actual[0] == expected_primary, (
        f"Foreground order/group mismatch: expected {expected_primary}, got {actual[0]}"
    )
    assert actual[1] == fixture["secondary"], (
        f"Background order mismatch: expected {fixture['secondary']}, got {actual[1]}"
    )
    print("Chromium: pinned tabs, group boundary, and unfocused-window order were preserved")
    ctx.close()

# Exercise the Smart Focus option on a real new tab even when Right is the
# ordinary arrangement. Seed one known opener score for deterministic placement.
with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
    ctx = p.chromium.launch_persistent_context(
        profile,
        channel="chromium",
        headless=True,
        args=[f"--disable-extensions-except={root}", f"--load-extension={root}"],
    )
    worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=10000)
    worker.evaluate("chrome.storage.sync.set({paused:true, deadZone:0, delaySeconds:0, cooldownSeconds:0})")
    page = ctx.new_page()
    page.goto(worker.url.replace("background.js", "options.html"))
    expect(page.locator("#paused")).to_be_checked()
    page.locator("#mode").select_option("right")
    page.locator("#newPlacement").select_option("smart")
    wait_for_browser_value(page, """async () => {
        const s = await chrome.storage.sync.get(['mode','newPlacement']);
        return s.mode === 'right' && s.newPlacement === 'smart';
    }""", timeout=10000)

    fixture = page.evaluate("""async () => {
        const control = await chrome.tabs.getCurrent();
        await chrome.tabs.update(control.id, {pinned:true, active:true});
        const w = control.windowId;
        const query = async () => (await chrome.tabs.query({windowId:w, pinned:false}))
            .sort((a,b) => a.index-b.index);
        for (let size = (await query()).length; size < 9; size++) {
            await chrome.tabs.create({windowId:w, url:'about:blank', active:false});
        }
        const existing = await query();
        if (existing.length !== 9 || existing.some(t => t.groupId !== -1)) {
            throw Error('Unexpected Smart Focus browser fixture');
        }
        const opener = existing[1];
        const before = existing.map(t => t.id);
        await chrome.storage.session.set({
            ['focus_' + w]: {[opener.id]: {at:Date.now(), count:10, parent:null}}
        });
        await chrome.storage.sync.set({paused:false});
        return {windowId:w, opener:opener.id, before, appendAt:existing[8].index + 1};
    }""")
    # Let the unpause path finish while the pinned control is still active.
    wait_for_browser_value(page, """async () =>
        (await chrome.action.getTitle({})).includes('right')
    """, timeout=10000)
    # Capture public browser API events for just this disposable test profile.
    page.evaluate("""() => {
        const events = globalThis.smartEvents = [];
        const log = (kind, data) => events.push({kind, ...data});
        chrome.tabs.onCreated.addListener(t => log('create', {id:t.id, index:t.index, active:t.active, window:t.windowId}));
        chrome.tabs.onActivated.addListener(t => log('activate', {id:t.tabId, window:t.windowId}));
        chrome.tabs.onMoved.addListener((id,t) => log('move', {id, from:t.fromIndex, to:t.toIndex, window:t.windowId}));
        chrome.windows.onFocusChanged.addListener(w => log('focus', {window:w}));
    }""")
    fixture["created"] = page.evaluate("""async f => (await chrome.tabs.create({
        windowId:f.windowId, url:'about:blank', active:true, openerTabId:f.opener,
        index:f.appendAt
    })).id""", fixture)
    list_unpinned = """async w => (await chrome.tabs.query({windowId:w, pinned:false}))
        .sort((a,b) => a.index-b.index).map(t => t.id)
    """
    wait_for_browser_value(page, """async f => {
        const tabs = (await chrome.tabs.query({windowId:f.windowId, pinned:false}))
            .sort((a,b) => a.index-b.index);
        return tabs[4]?.id === f.created;
    }""", arg=fixture, timeout=10000)
    before = fixture["before"]
    # Let any duplicate activation or movement events drain before asserting order.
    page.wait_for_timeout(150)
    expected = [*before[:4], fixture["created"], *before[4:]]
    actual = page.evaluate(list_unpinned, fixture["windowId"])
    if actual != expected:
        print(f"Smart Focus Chromium event order: {page.evaluate('globalThis.smartEvents')}")
        raise AssertionError(f"Smart Focus tab order mismatch: expected {expected}, got {actual}")
    page.evaluate("id => chrome.tabs.update(id, {active:true})", fixture["opener"])
    wait_for_browser_value(page, """async f => {
        const tabs = (await chrome.tabs.query({windowId:f.windowId, pinned:false}))
            .sort((a,b) => a.index-b.index);
        return tabs[tabs.length-1]?.id === f.opener;
    }""", arg=fixture, timeout=10000)
    print("Chromium: the Smart Focus new-tab option uses opener weighting, and ordinary activation still moves right")
    ctx.close()
print('Chromium extension load, slider preview/commit, preset, precision, tolerance, persistence and reset passed')
