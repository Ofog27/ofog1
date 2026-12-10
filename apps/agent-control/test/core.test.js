import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuditLog } from '../src/audit.js';
import { withRetry } from '../src/retry.js';
import { runEvals } from '../src/evals.js';
import { AgentGate } from '../src/gate.js';
import { buildGate } from '../src/main.js';

test('audit: cadena íntegra y detección de manipulación', () => {
  const log = new AuditLog();
  log.append('a', { x: 1 });
  log.append('b', { x: 2 });
  assert.deepEqual(log.verify(), { ok: true, length: 2 });

  log.list()[0].data.x = 99; // copia: no altera el log interno
  assert.equal(log.verify().ok, true);
});

test('audit: list() devuelve copias, no referencias internas', () => {
  const log = new AuditLog();
  log.append('a', { secret: 'original' });
  const entries = log.list();
  entries[0].data.secret = 'alterado';
  assert.equal(log.list()[0].data.secret, 'original');
});

test('retry: reintenta errores retryable y respeta el límite', async () => {
  let calls = 0;
  const flaky = async () => {
    calls++;
    if (calls < 3) throw Object.assign(new Error('timeout'), { retryable: true });
    return 'ok';
  };
  const out = await withRetry(flaky, { retries: 3, baseMs: 0 });
  assert.equal(out, 'ok');
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    withRetry(async () => { calls++; throw Object.assign(new Error('x'), { retryable: true }); }, { retries: 2, baseMs: 0 }),
    /x/,
  );
  assert.equal(calls, 3); // 1 intento + 2 reintentos
});

test('retry: no reintenta errores no retryable', async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => { calls++; throw new Error('fatal'); }, { baseMs: 0 }));
  assert.equal(calls, 1);
});

test('evals: calcula tasa de aciertos y reporta fallos', async () => {
  const cases = [
    { name: 'suma', input: [1, 2], expected: 3 },
    { name: 'resta', input: [5, 2], expected: 4 },
    { name: 'error', input: null, check: () => true },
  ];
  const fn = async (input) => {
    if (input === null) throw new Error('boom');
    return input[0] + input[1];
  };
  const r = await runEvals(cases, fn);
  assert.equal(r.total, 3);
  assert.equal(r.passed, 1);
  assert.equal(r.failures.length, 2);
  assert.equal(r.failures[1].error, 'boom');
});

test('gate: acción automática se ejecuta y queda auditada', async () => {
  const gate = buildGate();
  const r = await gate.submit({ agent: 'a1', action: 'echo', params: { hola: 1 } });
  assert.equal(r.status, 'succeeded');
  const types = gate.audit.list().map((e) => e.type);
  assert.deepEqual(types, ['action.submitted', 'action.started', 'action.succeeded']);
  assert.equal(gate.audit.verify().ok, true);
});

test('gate: acción de riesgo queda en revisión y se ejecuta al aprobar', async () => {
  const gate = buildGate();
  const queued = await gate.submit({ agent: 'a1', action: 'transfer', params: { amount: 250 } });
  assert.equal(queued.status, 'pending_review');
  assert.equal(gate.queue.get(queued.reviewId).status, 'pending');

  const done = await gate.decide(queued.reviewId, 'approved', 'Fabián');
  assert.equal(done.status, 'succeeded');
  assert.deepEqual(done.result, { simulated: true, amount: 250 });
});

test('gate: rechazar no ejecuta la acción', async () => {
  let executed = false;
  const gate = new AgentGate({
    executors: { pay: async () => { executed = true; } },
    policy: () => 'review',
  });
  const q = await gate.submit({ agent: 'a1', action: 'pay', params: {} });
  const r = await gate.decide(q.reviewId, 'rejected', 'revisor');
  assert.equal(r.status, 'rejected');
  assert.equal(executed, false);
});

test('gate: una revisión no puede decidirse dos veces', async () => {
  const gate = buildGate();
  const q = await gate.submit({ agent: 'a1', action: 'send_email', params: { to: 'x' } });
  await gate.decide(q.reviewId, 'approved', 'r1');
  await assert.rejects(gate.decide(q.reviewId, 'rejected', 'r2'), (err) => err.status === 409);
});

test('gate: rechaza acciones desconocidas y revisor vacío', async () => {
  const gate = buildGate();
  await assert.rejects(gate.submit({ agent: 'a', action: 'nope' }), (err) => err.status === 400);
  const q = await gate.submit({ agent: 'a', action: 'send_email', params: {} });
  await assert.rejects(gate.decide(q.reviewId, 'approved', '  '), (err) => err.status === 400);
});

test('gate: fallo de ejecución queda registrado sin romper el flujo', async () => {
  const gate = new AgentGate({
    executors: { boom: async () => { throw new Error('caída'); } },
    retryOptions: { baseMs: 0 },
  });
  const r = await gate.submit({ agent: 'a', action: 'boom' });
  assert.deepEqual(r, { status: 'failed', error: 'caída' });
  assert.equal(gate.audit.list().at(-1).type, 'action.failed');
});
