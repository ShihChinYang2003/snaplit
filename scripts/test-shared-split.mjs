// Exercises the actual API and service against an isolated, in-memory SQLite DB.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';

const root = process.cwd();
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys = ON');
for (const file of fs.readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()) sql.exec(fs.readFileSync(path.join('drizzle', file), 'utf8'));
function statement(query, args = []) {
  return {
    bind: (...values) => statement(query, values),
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async run() { return this.execute(); },
    execute() {
      if (/^SELECT/i.test(query.trim())) return { results: sql.prepare(query).all(...args), meta: { changes: 0 }, success: true };
      const result = sql.prepare(query).run(...args);
      return { results: [], meta: { changes: Number(result.changes) }, success: true };
    },
  };
}
const db = {
  prepare: statement,
  async batch(statements) {
    sql.exec('BEGIN');
    try { const results = statements.map(s => s.execute()); sql.exec('COMMIT'); return results; }
    catch (error) { sql.exec('ROLLBACK'); throw error; }
  },
};
const modules = new Map();
function load(file) {
  if (file === '@/db/raw') return { getD1: () => db };
  file = file.startsWith('@/') ? path.join(root, file.slice(2)) : path.resolve(file);
  if (!path.extname(file)) file += '.ts';
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const nativeRequire = createRequire(file);
  const require = spec => spec.startsWith('@/') ? load(spec) : spec.startsWith('.') ? load(path.resolve(path.dirname(file), spec)) : nativeRequire(spec);
  const output = ts.transpile(fs.readFileSync(file, 'utf8'), { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS });
  new Function('require', 'module', 'exports', output)(require, module, module.exports);
  return module.exports;
}
const api = load('app/api/splits/route.ts');
const { calculateSplit, money } = load('lib/receipt.ts');
const receiptItems = [{"id": "test-item-1", "name": "Garden salad", "detail": "", "beforeTax": 2200, "afterTax": 2383}, {"id": "test-item-2", "name": "Pasta", "detail": "", "beforeTax": 2150, "afterTax": 2328}, {"id": "test-item-3", "name": "Soup", "detail": "", "beforeTax": 1300, "afterTax": 1408}, {"id": "test-item-4", "name": "Sandwich", "detail": "", "beforeTax": 1600, "afterTax": 1733}, {"id": "test-item-5", "name": "Rice bowl", "detail": "", "beforeTax": 1100, "afterTax": 1191}, {"id": "test-item-6", "name": "Dessert", "detail": "", "beforeTax": 1475, "afterTax": 1597}, {"id": "test-tip", "name": "Tip", "detail": "Split equally", "beforeTax": 0, "afterTax": 1360, "splitEvenly": true}];
const origin = 'https://split.example';
function browser() {
  let cookie = '';
  return async (method, data, room, headers = {}) => {
    const request = new Request(origin + '/api/splits' + (room ? '?room=' + room : ''), {
      method, headers: { Cookie: cookie, ...(method === 'POST' ? { 'Content-Type': 'application/json', 'X-Split-Request': '1' } : {}), ...headers },
      ...(method === 'POST' ? { body: JSON.stringify(data) } : {}),
    });
    const response = await api[method](request);
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    assert.match(response.headers.get('cache-control'), /no-store/);
    return { status: response.status, body: await response.json(), headers: response.headers };
  };
}
const [host, bob, carol, stranger] = Array.from({ length: 4 }, browser);
for (const client of [host, bob, carol, stranger]) assert.equal((await client('GET')).status, 200);
const roomId = crypto.randomUUID();
let r = await host('POST', { action: 'create', roomId, name: 'Alice', expected: 3, items: receiptItems, billName:'測試' });
assert.equal(r.status, 200); assert.equal(r.body.billName,'測試'); assert.equal(r.body.people.length, 1); assert.equal(r.body.isHost, true);
const hostId = r.body.meId;
assert.equal(r.body.totals, null);
assert.equal((await host('POST', { action: 'create', roomId, name: 'Alice', expected: 3, items: receiptItems })).body.people.length, 1);
assert.equal((await stranger('POST', { action: 'create', roomId, name: 'Wrong', expected: 3, items: receiptItems })).status, 409);
assert.equal((await bob('POST', { action: 'join', roomId, name: 'alice' })).status, 409);
const joined = await Promise.all([bob('POST', { action: 'join', roomId, name: 'Bob' }), carol('POST', { action: 'join', roomId, name: 'Carol' })]);
assert.ok(joined.every(result => result.status === 200));
assert.equal((await stranger('POST', { action: 'join', roomId, name: 'Extra' })).status, 409);
assert.equal((await bob('POST', { action: 'join', roomId, name: 'Bob again' })).body.people.length, 3);
assert.equal((await stranger('POST', { action: 'select', roomId, revision: 0, itemIds: ['i1'], personId: hostId })).status, 403);
assert.equal((await bob('POST', { action: 'size', roomId, revision: 0, expected: 5 })).status, 403);
const roomState = (await host('GET', null, roomId)).body;
assert.equal(roomState.billName,'測試');
assert.equal((await bob('GET',null,roomId)).body.billName,'測試');
assert.equal((await bob('POST',{action:'rename',roomId,revision:roomState.revision,billName:'No'})).status,403);
assert.equal((await host('POST',{action:'rename',roomId,revision:roomState.revision,billName:'X'.repeat(81)})).status,400);
const rename=await host('POST',{action:'rename',roomId,revision:roomState.revision,billName:'Dinner'});
assert.equal(rename.status,200);assert.equal(rename.body.billName,'Dinner');
assert.equal((await host('POST',{action:'rename',roomId,revision:roomState.revision,billName:'Stale'})).status,409);
assert.equal((await carol('GET',null,roomId)).body.billName,'Dinner');

assert.equal((await host('POST', { action: 'size', roomId, revision: roomState.revision, expected: 2 })).status, 409);
const ids = receiptItems.map(item => item.id);
// Three independent device updates must not overwrite one another.
await Promise.all([host, bob, carol].map(async client => {
  const before = (await client('GET', null, roomId)).body;
  const me = before.people.find(person => person.id === before.meId);
  const updated = await client('POST', { action: 'select', roomId, revision: me.revision, itemIds: ids });
  assert.equal(updated.status, 200);
}));
let snapshot = (await host('GET', null, roomId)).body;
assert.ok(snapshot.people.every(person => person.selections.length === ids.length));
assert.equal((await bob('GET', null, roomId)).body.revision, snapshot.revision);
assert.equal(JSON.stringify(snapshot).includes('owner_hash'), false);
assert.equal(JSON.stringify(snapshot).includes('host_hash'), false);
assert.equal((await host('POST', { action: 'select', roomId, revision: 0, itemIds: [] })).status, 409);
assert.equal((await host('POST', { action: 'select', roomId, revision: 1, itemIds: ['unknown'] })).status, 400);
for (const client of [host, bob, carol]) {
  const state = (await client('GET', null, roomId)).body;
  r = await client('POST', { action: 'complete', roomId, revision: state.people.find(person => person.id === state.meId).revision });
  assert.equal(r.status, 200);
}
snapshot = (await bob('GET', null, roomId)).body;
assert.equal(snapshot.allDone, true); assert.ok(snapshot.totals);
assert.equal(Object.values(snapshot.totals).reduce((a, b) => a + b, 0), receiptItems.reduce((a, item) => a + item.afterTax, 0));
const me = snapshot.people.find(person => person.id === snapshot.meId);
const revised = await bob('POST', { action: 'select', roomId, revision: me.revision, itemIds: ids.slice(1) });
assert.equal(revised.status, 200);
assert.equal(revised.body.allDone, true);
assert.ok(revised.body.totals[me.id] < snapshot.totals[me.id]);
assert.deepEqual((await host('GET', null, roomId)).body.totals, revised.body.totals);
assert.equal((await bob('POST', { action: 'select', roomId, revision: me.revision, itemIds: ids })).status, 409);
// An already completed participant can resume from a fresh device without taking another seat.
const newPhone = browser();
assert.equal((await newPhone('GET', null, roomId)).body.meId, null);
assert.equal((await newPhone('POST', { action: 'recover', roomId, name: 'Unknown' })).status, 403);
assert.equal((await carol('POST', { action: 'recover', roomId, name: 'Bob' })).status, 403);
const recovered = await newPhone('POST', { action: 'recover', roomId, name: ' bob ' });
assert.equal(recovered.status, 200);
assert.equal(recovered.body.meId, me.id);
assert.equal(recovered.body.people.length, 3);
assert.equal((await newPhone('GET', null, roomId)).body.meId, me.id);
const revisedMe = recovered.body.people.find(person => person.id === me.id);
const updated = await newPhone('POST', { action: 'select', roomId, revision: revisedMe.revision, itemIds: ids });
assert.deepEqual(updated.body.totals, snapshot.totals);
assert.equal((await bob('GET', null, roomId)).body.meId, me.id);
const updatedMe = updated.body.people.find(person => person.id === me.id);
assert.equal((await bob('POST', { action: 'reopen', roomId, revision: updatedMe.revision })).status, 200);
assert.equal((await host('GET', null, roomId)).body.totals, null);
assert.equal((await host('POST', { action: 'join', roomId, name: 'x' }, null, { 'X-Split-Request': '' })).status, 403);
assert.equal((await host('POST', { action: 'join', roomId, name: 'x' }, null, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
assert.equal((await host('GET', null, 'invalid')).status, 404);
assert.equal((await host('GET', null, crypto.randomUUID())).status, 404);
// Concurrent final-slot joins cannot exceed the expected group size.
const room2 = crypto.randomUUID();
await host('POST', { action: 'create', roomId: room2, name: 'Host', expected: 2, items: receiptItems });
const competing = await Promise.all([bob('POST', { action: 'join', roomId: room2, name: 'B' }), carol('POST', { action: 'join', roomId: room2, name: 'C' })]);
assert.deepEqual(competing.map(r => r.status).sort(), [200, 409]);
assert.equal((await host('GET', null, room2)).body.people.length, 2);
assert.equal((await newPhone('GET', null, room2)).body.meId, null);
assert.equal((await newPhone('POST', { action: 'recover', roomId: room2, name: 'Bob' })).status, 403);
const people = ['a','b','c'].map(id => ({ id, name: id, done: true, revision: 0, selections: ['test'] }));
const item = { id: 'test', name: 'Test', detail: '', beforeTax: 1000, afterTax: 1000 };
assert.deepEqual(calculateSplit([item], people, 3).totals, { a:334, b:333, c:333 });
assert.equal(calculateSplit([item], people, 4).totals, null);
assert.deepEqual(calculateSplit([{ id: 'fee', name: 'Service Charge', detail: '', beforeTax: 0, afterTax: 1555, splitEvenly: true }], people, 3).totals, { a:519, b:518, c:518 });
assert.equal(calculateSplit([item], people.map(p => ({ ...p, selections: [] })), 3).totals, null);
assert.equal(money.format(334), '$3.34');
console.log('PASS: four independent browsers; concurrent writes and joins; reload persistence; ownership; stale-write rejection; completion, reopening and cross-device editing; unclaimed items; USD cents; invalid requests.');
// Receipt edits are host-only, atomic, validated, and reset completed selections.
assert.equal(receiptItems.reduce((sum, item) => sum + item.beforeTax, 0), 9825);
assert.equal(receiptItems.reduce((sum, item) => sum + item.afterTax, 0), 12000);
const tip = receiptItems.find(item => item.splitEvenly);
assert.equal(tip.afterTax, 1360);
assert.deepEqual(calculateSplit([tip], [...people, { ...people[0], id: "d" }].map(p => ({ ...p, selections: [] })), 4).totals, { a:340, b:340, c:340, d:340 });
assert.equal(receiptItems.filter(item => !item.splitEvenly).reduce((sum, item) => sum + item.afterTax - item.beforeTax, 0), 815);
let original = (await host('GET', null, roomId)).body;
const edited = [{ id: 'custom', name: 'Edited receipt', detail: 'New detail', beforeTax: 150, afterTax: 153 }];
assert.equal((await bob('POST', { action: 'items', roomId, revision: original.revision, items: edited })).status, 403);
assert.equal((await host('POST', { action: 'items', roomId, revision: original.revision, items: [{ ...edited[0], beforeTax: -1 }] })).status, 400);
assert.equal((await host('POST', { action: 'items', roomId, revision: original.revision, items: [...edited, ...edited] })).status, 400);
let savedEdit = await host('POST', { action: 'items', roomId, revision: original.revision, items: edited });
assert.equal(savedEdit.status, 200);
assert.deepEqual(savedEdit.body.items, edited);
assert.ok(savedEdit.body.people.every(p => !p.done && p.selections.length === 0));
assert.equal((await host('POST', { action: 'items', roomId, revision: original.revision, items: receiptItems })).status, 409);
assert.deepEqual((await bob('GET', null, roomId)).body.items, edited);
const beforeStale = (await host('GET', null, roomId)).body;
const staleMe = beforeStale.people.find(p => p.id === beforeStale.meId);
await host('POST', { action: 'select', roomId, revision: staleMe.revision, itemIds: ['custom'] });
assert.equal((await host('POST', { action: 'items', roomId, revision: original.revision, items: edited })).status, 409);
assert.deepEqual((await host('GET', null, roomId)).body.people.find(p => p.id === beforeStale.meId).selections, ['custom']);
const customRoom = crypto.randomUUID();
assert.deepEqual((await host('POST', { action: 'create', roomId: customRoom, name: 'Host', expected: 1, items: edited })).body.items, edited);
assert.equal((await host('POST', {action:'create', roomId:crypto.randomUUID(), name:'Host', expected:1})).status,400);
console.log('PASS: new receipt reconciles to $120.00; host edits, ownership, validation, stale edits, reset choices, custom receipt creation and sync.');
const taiwanRoom=crypto.randomUUID();
const twItems=[{id:'tw-noodles',name:'Noodles',detail:'',beforeTax:120,afterTax:120,currency:'TWD'},{id:'tw-fee',name:'Service charge',detail:'Split equally',beforeTax:0,afterTax:20,currency:'TWD',splitEvenly:true,chargeKind:'service'}];
let twResult=await host('POST',{action:'create',roomId:taiwanRoom,name:'Host',expected:1,items:twItems});
assert.equal(twResult.status,200);assert.deepEqual(twResult.body.items,twItems);
let twMe=twResult.body.people.find(p=>p.id===twResult.body.meId);
twResult=await host('POST',{action:'select',roomId:taiwanRoom,revision:twMe.revision,itemIds:['tw-noodles']});
twMe=twResult.body.people.find(p=>p.id===twResult.body.meId);
twResult=await host('POST',{action:'complete',roomId:taiwanRoom,revision:twMe.revision});
assert.equal(twResult.body.totals[twMe.id],140);
assert.equal((await host('POST',{action:'create',roomId:crypto.randomUUID(),name:'Host',expected:1,items:[twItems[0],{...twItems[1],currency:'USD'}]})).status,400);
console.log('PASS: currency and equal-share fee metadata round-trips; TWD calculation; reject mixed currencies.');
sql.close();
