const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(file, 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

async function fixture(closeFocus, overrides = {}) {
  let now = 1000;
  let focused = 1;
  let serial = 0;
  const prefs = {closeFocus, delaySeconds: 10, ...overrides};
  const timers = new Map(), tabs = new Map(), updates = [];
  const events = {};
  const on = key => ({addListener: listener => { events[key] = listener; }});
  const tab = (id, windowId = 1, openerTabId) => {
    const value = {id, windowId, openerTabId, index: id, active: false, pinned: false, groupId: -1};
    tabs.set(id, value);
    return value;
  };
  tab(1); tab(2); tab(3, 1, 1); tab(4); tab(10, 2); tab(11, 2, 1); tab(12, 2);
  function nativeSelect(id, notify = true) {
    const selected = tabs.get(id);
    for (const item of tabs.values()) if (item.windowId === selected.windowId) item.active = item === selected;
    if (notify) events.activated({tabId: id, windowId: selected.windowId});
  }
  let activeReads = 0;
  let holdActiveQueries = false;
  const activeQueryQueue = [];
  const chrome = {
    tabs: {
      onCreated: on('created'), onActivated: on('activated'),
      onMoved: on('moved'), onRemoved: on('removed'),
      async get(id) {
        if (!tabs.has(id)) throw new Error('Unknown tab');
        return {...tabs.get(id)};
      },
      query({windowId, active, lastFocusedWindow}) {
        if (lastFocusedWindow) windowId = focused;
        else if (active) activeReads++;
        const result = [...tabs.values()].filter(t =>
          (windowId === undefined || t.windowId === windowId) && (!active || t.active)
        ).map(t => ({...t}));
        if (holdActiveQueries && windowId === 1 && active && !lastFocusedWindow)
          return new Promise(resolve => activeQueryQueue.push(() => resolve(result)));
        return Promise.resolve(result);
      },
      async update(id, patch) {
        assert.deepEqual(Object.keys(patch), ['active']);
        assert.equal(patch.active, true);
        updates.push(id);
        nativeSelect(id);
      },
    },
    windows: {
      WINDOW_ID_NONE: -1,
      onFocusChanged: on('focus'), onRemoved: on('windowRemoved'),
      get: async id => ({id, focused: id === focused}),
    },
    storage: {
      sync: {get: async defaults => ({...defaults, ...prefs})},
      session: {get: async () => ({}), remove: async () => {}},
      onChanged: on('settings'),
    },
    runtime: {onInstalled: on('installed'), onStartup: on('startup'), onMessage: on('message')},
    action: {onClicked: on('click'), setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {}, setTitle: async () => {}},
    commands: {onCommand: on('command')},
  };
  class Clock extends Date { static now() { return now; } }
  const ctx = vm.createContext({
    chrome, Date: Clock, console,
    setTimeout(fn, delay) { timers.set(++serial, {fn, time: now + delay}); return serial; },
    clearTimeout(id) { timers.delete(id); },
  });
  ctx.importScripts = file => vm.runInContext(read(file), ctx);
  vm.runInContext(read('background.js'), ctx);
  await settle();
  const select = async (id, notify) => { nativeSelect(id, notify); await settle(); };
  const remove = (id, windowId = 1, isWindowClosing = false) => {
    tabs.delete(id);
    events.removed(id, {windowId, isWindowClosing});
  };
  async function close(id, successor, opts = {}) {
    const w = tabs.get(id).windowId;
    if (successor !== null && !opts.activateAfterSnapshot) nativeSelect(successor, Boolean(opts.activationFirst));
    remove(id, w, Boolean(opts.isWindowClosing));
    if (successor !== null && !opts.activationFirst && !opts.noActivation) nativeSelect(successor);
    await settle();
  }
  return {
    tabs, select, close, remove, updates,
    get activeReads() { return activeReads; },
    focus(w) { focused = w; events.focus(w); },
    setPreference(key, newValue) {
      prefs[key] = newValue;
      events.settings({[key]: {newValue}}, 'sync');
    },
    holdActiveQueries() { holdActiveQueries = true; },
    releaseActiveQueries() {
      holdActiveQueries = false;
      for (const release of activeQueryQueue.splice(0)) release();
    },
    async tick(ms = 50) {
      now += ms;
      for (const [id, scheduled] of [...timers]) {
        if (scheduled.time > now || !timers.delete(id)) continue;
        scheduled.fn();
      }
      await settle();
    },
  };
}

(async () => {
  let f = await fixture('browser');
  await f.select(1); await f.select(3); await f.close(3, 4); await f.tick();
  assert.deepEqual(f.updates, [], 'browser default never writes focus');
  assert.equal(f.activeReads, 0, 'browser default does not query post-close state');

  f = await fixture('last'); await f.select(2); await f.select(1); await f.select(3);
  await f.close(3, 4); await f.tick();
  assert.deepEqual(f.updates, [1], 'select the most recent observed tab in the same window');
  await f.close(1, 4); await f.tick();
  assert.deepEqual(f.updates, [1, 2], 'a second close can use retained earlier history');

  f = await fixture('opener'); await f.select(2); await f.select(3);
  await f.close(3, 4); await f.tick();
  assert.deepEqual(f.updates, [1], 'select the observed live opener, not the last visited tab');

  for (const [label, closeOpts] of [
    ['out-of-order activation', {activationFirst: true}],
    ['missing activation', {noActivation: true}],
    ['snapshot without an active tab', {activateAfterSnapshot: true}],
    ['window closure', {isWindowClosing: true}],
  ]) {
    f = await fixture('last'); await f.select(1); await f.select(3);
    await f.close(3, 4, closeOpts); await f.tick();
    assert.deepEqual(f.updates, [], label);
  }

  f = await fixture('last'); await f.select(1); await f.select(3); await f.close(2, null); await f.tick();
  assert.deepEqual(f.updates, [], 'ignore a background tab close');

  f = await fixture('last'); await f.select(1); await f.select(3); await f.close(3, 1); await f.tick();
  assert.deepEqual(f.updates, [], 'browser already chose the requested tab');

  f = await fixture('last'); await f.select(1); await f.select(3); await f.close(3, 4);
  await f.select(2); await f.tick();
  assert.deepEqual(f.updates, [], 'subsequent activation wins');

  f = await fixture('last'); await f.select(1); await f.select(3); await f.close(3, 4);
  f.holdActiveQueries(); await f.tick(); await f.select(2); f.releaseActiveQueries(); await settle();
  assert.deepEqual(f.updates, [], 'subsequent activation during asynchronous checks wins');

  f = await fixture('last'); await f.select(1); await f.select(3); await f.close(3, 4);
  f.focus(2); await f.tick();
  assert.deepEqual(f.updates, [], 'loss of window focus invalidates the plan');

  f = await fixture('last'); await f.select(10); await f.select(11);
  await f.close(11, 12); await f.tick();
  assert.deepEqual(f.updates, [], 'ignore a close in an unfocused window');

  f = await fixture('last'); await f.select(1); await f.select(3); await f.close(3, 4); await f.tick(351);
  assert.deepEqual(f.updates, [], 'a stale plan must not write focus');

  f = await fixture('opener'); await f.select(1); await f.select(2); await f.close(2, 4); await f.tick();
  assert.deepEqual(f.updates, [], 'unknown opener falls back to the browser');

  f = await fixture('opener'); f.focus(2); await f.select(11); await f.close(11, 12); await f.tick();
  assert.deepEqual(f.updates, [], 'cross-window opener falls back to the browser');

  f = await fixture('opener'); await f.select(3); await f.close(3, 4); f.remove(1); await f.tick();
  assert.deepEqual(f.updates, [], 'closing the opener during the same sequence invalidates it');

  f = await fixture('last'); await f.select(1); await f.select(3); await f.close(3, 4);
  f.setPreference('closeFocus', 'browser'); await f.tick();
  assert.deepEqual(f.updates, [], 'turning the option off invalidates pending work');

  f = await fixture('last', {paused: true}); await f.select(1); await f.select(3); await f.close(3, 4); await f.tick();
  assert.deepEqual(f.updates, [], 'pause disables custom close focus');

  const options = read('options.html').match(/<select id="closeFocus">(.+?)<\/select>/)?.[1];
  assert.deepEqual([...options.matchAll(/<option value="([^"]+)">/g)].map(x => x[1]), ['browser', 'last', 'opener']);
  assert.match(read('options.js'), /closeFocus:'browser'/);
  assert.deepEqual(JSON.parse(read('manifest.json')).permissions,['storage','sidePanel','alarms']);
  console.log('Post-close focus: opt-in selection, safe fallbacks, event races, Options wiring, and permissions passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
