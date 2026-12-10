import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { AgentGate } from './gate.js';
import { AuditLog } from './audit.js';
import { ReviewQueue } from './review.js';
import { loadState, saveState } from './store.js';
import { createAppServer } from './server.js';

const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

/** Acciones de ejemplo. Son simuladas: no envían correos ni mueven dinero. */
export const demoExecutors = {
  echo: async (params) => ({ echoed: params }),
  send_email: async ({ to }) => ({ simulated: true, queuedTo: to }),
  transfer: async ({ amount }) => ({ simulated: true, amount }),
};

/** Revisión humana obligatoria para correos y para montos mayores a 100. */
export const demoPolicy = (action, params = {}) =>
  action === 'send_email' || Number(params.amount ?? 0) > 100 ? 'review' : 'auto';

/** Construye el gate. Sin `state` arranca vacío; sin `persist` no guarda nada. */
export function buildGate({ state, persist, ...overrides } = {}) {
  return new AgentGate({
    executors: demoExecutors,
    policy: demoPolicy,
    audit: new AuditLog(state?.audit ?? []),
    queue: new ReviewQueue(state?.queue ?? {}),
    persist,
    ...overrides,
  });
}

function startFromEnv() {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? '127.0.0.1';
  const token = process.env.AGENT_CONTROL_TOKEN || null;
  const dataFile = process.env.DATA_FILE ?? path.join(APP_DIR, 'data', 'state.json');

  if (!token && !LOOPBACK.has(host)) {
    console.error(`Negado: HOST=${host} expone la app sin token. Define AGENT_CONTROL_TOKEN o usa HOST=127.0.0.1.`);
    process.exit(1);
  }

  const state = loadState(dataFile);
  const gate = buildGate({ state, persist: () => saveState(dataFile, gate.snapshot()) });
  const integrity = gate.audit.verify();
  if (!integrity.ok) console.warn(`Advertencia: la auditoría está rota en el evento ${integrity.brokenAt}`);

  const server = createAppServer(gate, { token });
  server.listen(port, host, () => {
    console.log(`agent-control en http://${host}:${port} · datos: ${dataFile}${token ? ' · con token' : ''}`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) startFromEnv();
