import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const rows = [];
const DB = {
  insert: (_, row) => { const saved = { id: String(rows.length + 1), ...row }; rows.push(saved); return saved; },
  all: () => rows,
  filter: (_, predicate) => rows.filter(predicate),
  update: (_, id, patch) => Object.assign(rows.find(row => row.id === id), patch),
  delete: (_, id) => rows.splice(rows.findIndex(row => row.id === id), 1),
};
const context = {
  DB,
  localStorage: { getItem: () => null, setItem: () => {} },
  location: { hash: '' },
  document: { getElementById: () => null },
  toast: () => {},
  TFSPApi: { enabled: () => true, push: async () => ({ results: [] }) },
  setTimeout,
};
runInNewContext(readFileSync(new URL('./js/views/sync.js', import.meta.url), 'utf8') + '\nthis.queue = ViewSync;', context);
context.queue.enqueue('projects', 'create', { id: 'project-1', name: 'Project Alpha' });
await context.queue.triggerSync();
assert.equal(rows[0].status, 'FAILED');
assert.equal(rows[0].errorMessage, 'NO_SERVER_ACK');
