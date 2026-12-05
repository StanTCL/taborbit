const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
const popup=read('popup.html'), settings=read('options.html'), css=read('ui.css');
const ids=html=>[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
for(const [page,html] of [['popup',popup],['settings',settings]]){
 const all=ids(html);
 assert.equal(new Set(all).size,all.length,page+' IDs must be unique');
 assert.match(html,/<link rel="stylesheet" href="ui\.css">/);
 assert.doesNotMatch(html,/<(?:script|link)[^>]*(?:src|href)="https?:/);
 for(const [,refs] of html.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g))
  for(const ref of refs.split(/\s+/))assert.ok(all.includes(ref),page+' missing ARIA target '+ref);
}
for(const id of ['new','pause','timed-pause','open-stage-panel','move-front','move-centre','move-back','undo','window-rule','movement-reason','options'])
 assert.ok(ids(popup).includes(id),'toolbar missing '+id);
const opts=read('options.js');
const start=opts.split('\n')[0];
const defaults=vm.runInNewContext(start+';Object.keys(defaults)');
for(const id of defaults){assert.ok(ids(settings).includes(id),'setting unreachable: '+id);assert.ok(!ids(popup).includes(id),'setting duplicated: '+id);}
for(const id of ['exportBackup','backupFile','restoreBackup','reset','shortcut-list'])assert.ok(ids(settings).includes(id));
for(const [,id] of settings.matchAll(/href="#([^"]+)"/g))assert.ok(ids(settings).includes(id),'bad jump link '+id);
assert.match(css,/prefers-color-scheme:dark/);
assert.match(css,/forced-colors:active/);
assert.match(css,/prefers-reduced-motion/);
assert.match(css,/:focus-visible/);
assert.doesNotMatch(css,/@import|url\(/);
assert.match(popup,/<html lang="en" class="toolbar-page">/);
assert.match(css,/html\.toolbar-page\s*\{\s*width:520px;/);
assert.doesNotMatch(css,/max-width:100vw/,'The toolbar must not shrink to its initial viewport');
assert.match(settings,/<main class="settings-stack">/);
assert.doesNotMatch(settings,/settings-grid/);
assert.match(css,/\.settings-stack\s*\{[^}]+grid-template-columns:minmax\(0,1fr\)/);
assert.match(css,/@media \(max-width:690px\)/,'Settings needs navigation that stacks on narrow screens');
assert.deepEqual([...new Set(css.match(/#[0-9a-f]{3,8}\b/gi))].sort(),['#000','#fff']);
assert.doesNotMatch(css,/backdrop-filter|gradient\(|box-shadow/,'No legacy glass treatment');
assert.match(popup,/class="brand-mark"/);
assert.match(settings,/class="nav panel"/);
const manifest=JSON.parse(read('manifest.json'));
assert.equal(manifest.options_ui.open_in_tab,true);
assert.equal(manifest.side_panel.default_path,'stage-panel.html');
const panel=read(manifest.side_panel.default_path);
assert.ok(!ids(popup).some(id=>id.startsWith('stage-')),'Toolbar must not contain a second Stage editor');
for(const id of ['stage-controls','stage-find','stage-queue','stage-start','stage-next','stage-end'])
 assert.ok(ids(panel).includes(id),'Side panel missing '+id);
assert.doesNotMatch(popup,/Set up Stage/);
assert.equal(new Set(ids(panel)).size,ids(panel).length);
assert.match(popup,/id="open-stage-panel"/);
assert.match(read('.github/workflows/private-test-package.yml'),/"stage-panel\.html"/);
assert.deepEqual(manifest.permissions,['storage','sidePanel','alarms']);
assert.deepEqual(manifest.optional_permissions,['tabs']);
assert.match(read('.github/workflows/private-test-package.yml'),/"ui\.css"/);
console.log('UI surfaces: all actions and settings reachable; black-and-white layout and access fallbacks packaged.');

assert.match(css,/\.stage-panel \.stage-title\s*\{[^}]*overflow:hidden;[^}]*text-overflow:ellipsis;[^}]*white-space:nowrap;/);
assert.match(panel,/class="row stage-navigation"[\s\S]*id="stage-end"[\s\S]*class="stage-detour-actions"[\s\S]*id="stage-return"/,
 'Detour-only UI must come after the stable navigation rows');

assert.match(popup,/class="launch-row"[\s\S]*id="new"[\s\S]*id="open-stage-panel"[\s\S]*class="pause-row"/,
 'New tab and Stage belong in the same quick action row');
assert.ok(panel.indexOf('id="stage-start"')<panel.indexOf('id="stage-queue"'),'Start stays above the scrolling queue');
assert.match(panel,/id="stage-find"[^>]*aria-controls="stage-tabs"/);

assert.ok(ids(popup).includes('last-tab'));
assert.ok(manifest.commands['back-to-last-tab']);
assert.equal(manifest.commands['back-to-last-tab'].suggested_key,undefined);

for(const id of ['lesson-tools','lesson-open','lesson-form','lesson-ready','lesson-accept']) assert.ok(ids(panel).includes(id));
assert.ok(!ids(popup).some(id=>id.startsWith('lesson-')));

assert.match(panel,/Saved demos/);assert.match(panel,/Save as demo/);assert.match(panel,/Open demo/);assert.doesNotMatch(panel,/Open lesson|Save as lesson|Saved lessons/);
assert.match(panel,/Start Stage/);
