import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.js';
import { buildGate } from '../src/main.js';

const TOKEN = 'secreto-de-prueba-123';
let server;
let base;

before(async () => {
  server = createAppServer(buildGate(), { token: TOKEN });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const auth = (t) => (t ? { Authorization: `Bearer ${t}` } : {});

test('la API exige token cuando está configurado', async () => {
  assert.equal((await fetch(base + '/api/audit')).status, 401);
  assert.equal((await fetch(base + '/api/audit', { headers: auth('malo') })).status, 401);
  assert.equal((await fetch(base + '/api/audit', { headers: auth('') })).status, 401);
  assert.equal((await fetch(base + '/api/audit', { headers: auth(TOKEN) })).status, 200);
});

test('el token se compara en longitud distinta sin lanzar error', async () => {
  const res = await fetch(base + '/api/reviews', { headers: auth('x') });
  assert.equal(res.status, 401);
});

test('la interfaz y su script son públicos; no contienen datos', async () => {
  const html = await fetch(base + '/');
  assert.equal(html.status, 200);
  assert.match(await html.text(), /<script src="\/app\.js">/);
  const js = await fetch(base + '/app.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
});

test('cabeceras de seguridad presentes en las respuestas', async () => {
  const res = await fetch(base + '/');
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('la auditoría acepta limit y reporta el total', async () => {
  for (let i = 0; i < 3; i++) {
    await fetch(base + '/api/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth(TOKEN) },
      body: JSON.stringify({ agent: 'a', action: 'echo', params: { i } }),
    });
  }
  const data = await (await fetch(base + '/api/audit?limit=2', { headers: auth(TOKEN) })).json();
  assert.equal(data.entries.length, 2);
  assert.ok(data.total >= 3);
  assert.equal(data.integrity.ok, true);
});

test('limit inválido responde 400', async () => {
  for (const bad of ['0', '-1', 'abc', '1.5']) {
    const res = await fetch(base + `/api/audit?limit=${bad}`, { headers: auth(TOKEN) });
    assert.equal(res.status, 400, `limit=${bad}`);
  }
});

test('un cuerpo null en la decisión responde 400, no 500', async () => {
  const res = await fetch(base + '/api/reviews/rv_1/decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(TOKEN) },
    body: 'null',
  });
  assert.equal(res.status, 400); // decisión ausente: se rechaza antes de buscar la revisión
});

test('rutas fuera de /api ni /app.js responden 404', async () => {
  assert.equal((await fetch(base + '/etc/passwd')).status, 404);
  assert.equal((await fetch(base + '/..%2fpackage.json')).status, 404);
});
