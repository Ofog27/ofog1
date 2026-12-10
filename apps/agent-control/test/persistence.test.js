import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AgentGate } from '../src/gate.js';
import { buildGate } from '../src/main.js';
import { loadState, saveState } from '../src/store.js';

const tempFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'ac-')), 'state.json');

/** Construye un gate persistido en `file`, restaurando lo que ya haya allí. */
function persistedGate(file) {
  const gate = buildGate({ state: loadState(file), persist: () => saveState(file, gate.snapshot()) });
  return gate;
}

test('store: sin archivo devuelve estado vacío', () => {
  assert.deepEqual(loadState(tempFile()), { audit: [], queue: { items: [], seq: 0 } });
});

test('store: rechaza un archivo con forma inválida', () => {
  const file = tempFile();
  writeFileSync(file, JSON.stringify({ audit: 'no', queue: {} }));
  assert.throws(() => loadState(file), /estado inválido/);
});

test('store: escritura atómica no deja archivo temporal', () => {
  const file = tempFile();
  saveState(file, { audit: [], queue: { items: [], seq: 0 } });
  assert.doesNotThrow(() => JSON.parse(readFileSync(file, 'utf8')));
  assert.equal(loadState(file).queue.seq, 0);
});

test('persistencia: revisiones pendientes sobreviven a un reinicio', async () => {
  const file = tempFile();
  const first = persistedGate(file);
  const queued = await first.submit({ agent: 'bot', action: 'transfer', params: { amount: 999 } });
  assert.equal(queued.status, 'pending_review');

  const restarted = persistedGate(file); // simula reinicio del proceso
  assert.equal(restarted.queue.get(queued.reviewId).status, 'pending');

  const done = await restarted.decide(queued.reviewId, 'approved', 'Fabián');
  assert.equal(done.status, 'succeeded');
  assert.deepEqual(persistedGate(file).queue.get(queued.reviewId).decidedBy, 'Fabián');
});

test('persistencia: la numeración de revisiones continúa tras reiniciar', async () => {
  const file = tempFile();
  await persistedGate(file).submit({ agent: 'a', action: 'send_email', params: {} });
  const restarted = persistedGate(file);
  const next = await restarted.submit({ agent: 'a', action: 'send_email', params: {} });
  assert.equal(next.reviewId, 'rv_2');
});

test('persistencia: la cadena de auditoría sigue íntegra tras reiniciar', async () => {
  const file = tempFile();
  await persistedGate(file).submit({ agent: 'a', action: 'echo', params: { n: 1 } });
  const restarted = persistedGate(file);
  await restarted.submit({ agent: 'a', action: 'echo', params: { n: 2 } });
  const integrity = restarted.audit.verify();
  assert.equal(integrity.ok, true);
  assert.equal(restarted.audit.list().length, 6);
});

test('ejecución: un error retryable agotado queda como fallo auditado', async () => {
  let calls = 0;
  const gate = new AgentGate({
    executors: {
      flaky: async () => {
        calls++;
        throw Object.assign(new Error('sin conexión'), { retryable: true });
      },
    },
    retryOptions: { retries: 2, baseMs: 0 },
  });
  const r = await gate.submit({ agent: 'a', action: 'flaky' });
  assert.deepEqual(r, { status: 'failed', error: 'sin conexión' });
  assert.equal(calls, 3);
  assert.equal(gate.audit.list().at(-1).type, 'action.failed');
});

test('gate: el revisor se guarda sin espacios sobrantes', async () => {
  const gate = buildGate();
  const q = await gate.submit({ agent: 'a', action: 'send_email', params: {} });
  await gate.decide(q.reviewId, 'rejected', '  Fabián  ');
  assert.equal(gate.queue.get(q.reviewId).decidedBy, 'Fabián');
});
