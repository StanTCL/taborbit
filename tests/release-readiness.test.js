const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync(path, 'utf8');

function config(path, name) {
  const line = read(path).split('\n').find(s => s.startsWith('const ' + name + '='));
  assert.ok(line, 'Missing settings defaults: ' + path);
  const literal = line.split(';')[0].slice(('const ' + name + '=').length);
  return JSON.parse(vm.runInNewContext('JSON.stringify(' + literal + ')', {}, { timeout: 1000 }));
}
const options = config('options.js', 'defaults');
const worker = config('background.js', 'DEFAULTS');
const popup = config('popup.js', 'defaults');
assert.deepEqual(worker, options, 'Worker and full Settings defaults must agree');
for (const [key, value] of Object.entries(popup)) assert.equal(value, options[key], 'Popup default drift for ' + key);

const ctx = vm.createContext({chrome: {storage: {sync: {get: () => new Promise(() => {})}}}});
vm.runInContext(read('options.js'), ctx, { timeout: 1000 });
function evaluate(code) { return vm.runInContext(code, ctx, { timeout: 1000 }); }
const invoke = value => evaluate('JSON.stringify(parseSettingsBackup(' + JSON.stringify(JSON.stringify(value)) + '))');
const older = {format:'taborbit-settings',version:1,settings:{mode:'right',centreStyle:'adaptive',delaySeconds:3.5,skipGrouped:true,newPlacement:'left',closeFocus:'opener'}};
const restored = JSON.parse(invoke(older));
assert.deepEqual(restored, older.settings);
assert.equal(Object.hasOwn(restored, 'openerPlacement'), false, 'Missing newer settings must not be overwritten');
assert.equal({...options, ...restored}.openerPlacement, 'inherit');
const exported = JSON.parse(evaluate('makeSettingsBackup(defaults)'));
assert.deepEqual(JSON.parse(invoke(exported)), options);
assert.throws(() => invoke({...older,version:2}), /version 1/);
assert.throws(() => invoke({...older,settings:{mode:'right',host_permissions:['<all_urls>']}}), /invalid settings/);

const manifest = JSON.parse(read('manifest.json'));
assert.equal(manifest.manifest_version, 3);
assert.deepEqual(manifest.permissions,['storage','sidePanel','alarms']);
for (const key of ['host_permissions','optional_host_permissions','content_scripts','externally_connectable']) {
  assert.ok(!manifest[key], 'Unexpected manifest reach: ' + key);
}
assert.deepEqual(manifest.optional_permissions, ['tabs'], 'Only optional, user-controlled Stage title access is allowed');
const tuple = s => s.split('.').map(Number);
const newer = (next, last) => {
  const firstDiff = tuple(next).map((n,i) => n - (tuple(last)[i] ?? 0)).find(n => n !== 0);
  return firstDiff > 0;
};
assert.match(manifest.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.ok(newer(manifest.version, '0.9.13'), 'Candidate must be newer than the last settings-backup package');
assert.ok(tuple(manifest.version).every(n => Number.isInteger(n) && n <= 65535));
console.log('Release readiness: shared defaults, older backups, strict permissions and version ordering passed');
