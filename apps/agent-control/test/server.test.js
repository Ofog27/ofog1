import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.js';
import { buildGate } from '../src/main.js';

let server;
let base;

before(async () => {
  server = createAppServer(buildGate());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const post = (path, body) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('sirve la interfaz en /', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
});

test('flujo completo: acción de riesgo → revisión → aprobación → auditoría', async () => {
  const sent = await (await post('/api/actions', { agent: 'bot', action: 'transfer', params: { amount: 500 } })).json();
  assert.equal(sent.status, 'pending_review');

  const reviews = await (await fetch(base + '/api/reviews')).json();
  assert.ok(reviews.reviews.some((r) => r.id === sent.reviewId && r.status === 'pending'));

  const decided = await post(`/api/reviews/${sent.reviewId}/decision`, { decision: 'approved', by: 'Fabián' });
  assert.equal((await decided.json()).status, 'succeeded');

  const audit = await (await fetch(base + '/api/audit')).json();
  assert.equal(audit.integrity.ok, true);
  assert.ok(audit.entries.some((e) => e.type === 'review.approved'));
});

test('valida entrada en la frontera del sistema', async () => {
  assert.equal((await post('/api/actions', { agent: '', action: 'echo' })).status, 400);
  assert.equal((await post('/api/actions', { agent: 'a', action: 'echo', params: [1] })).status, 400);
  assert.equal((await post('/api/actions', '{no json')).status, 400);
  assert.equal((await post('/api/actions', { agent: 'a', action: 'inexistente' })).status, 400);
  assert.equal((await post('/api/reviews/../../x/decision', { decision: 'approved', by: 'x' })).status, 404);
  assert.equal((await post('/api/reviews/rv_999/decision', { decision: 'approved', by: 'x' })).status, 404);
});

test('ruta desconocida responde 404 y no 500', async () => {
  const res = await fetch(base + '/api/nada');
  assert.equal(res.status, 404);
});
