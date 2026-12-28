import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const rows = [];
const records = [];
const DB = {
  insert: (_, row) => { const saved = { id: String(rows.length + 1), ...row }; rows.push(saved); return saved; },
  all: () => rows,
  filter: (_, predicate) => rows.filter(predicate),
  update: (_, id, patch) => Object.assign(rows.find(row => row.id === id), patch),
  delete: (_, id) => rows.splice(rows.findIndex(row => row.id === id), 1),
  find: () => null,
  _applyServerRecord: (table, record, version) => { records.push({ table, record, version }); return true; },
};
const context = {
  DB,
  localStorage: { getItem: () => null, setItem: () => {} },
  location: { hash: '' },
  document: { getElementById: () => null },
  toast: () => {},
  TFSPApi: { enabled: () => true, push: async () => ({ results: [] }), pull: async () => ({
    items: [
      { cursor: 1, entity_type: 'incident', entity_id: 'remote-1', kind: 'create', version: 1,
        data: { payload: { title: 'Project Alpha' } } },
      { cursor: 2, entity_type: 'project', entity_id: 'project-2', kind: 'create', version: 1,
        data: { name: 'Remote name', status: 'ACTIVE', payload: { clientCode: 'P-1' } } },
    ], next_cursor: 2, has_more: false,
  }) },
  setTimeout,
};
runInNewContext(readFileSync(new URL('./js/record-registry.js', import.meta.url), 'utf8') +
  readFileSync(new URL('./js/views/sync.js', import.meta.url), 'utf8') + '\nthis.queue = ViewSync;', context);
context.queue.enqueue('projects', 'create', { id: 'project-1', name: 'Project Alpha' });
await context.queue.triggerSync();
assert.equal(rows[0].status, 'FAILED');
assert.equal(rows[0].errorMessage, 'NO_SERVER_ACK');
await context.queue.pullFromServer();
assert.equal(records.length, 2);
assert.equal(records[0].record.title, 'Project Alpha');
assert.equal(records[0].record.id, 'remote-1');
assert.equal(records[1].record.name, 'Remote name');
