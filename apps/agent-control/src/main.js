import { AgentGate } from './gate.js';
import { createAppServer } from './server.js';

/** Acciones de ejemplo. Son simuladas: no envían correos ni mueven dinero. */
export const demoExecutors = {
  echo: async (params) => ({ echoed: params }),
  send_email: async ({ to }) => ({ simulated: true, queuedTo: to }),
  transfer: async ({ amount }) => ({ simulated: true, amount }),
};

/** Revisión humana obligatoria para correos y para montos mayores a 100. */
export const demoPolicy = (action, params = {}) =>
  action === 'send_email' || Number(params.amount ?? 0) > 100 ? 'review' : 'auto';

export function buildGate(overrides = {}) {
  return new AgentGate({ executors: demoExecutors, policy: demoPolicy, ...overrides });
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const port = Number(process.env.PORT ?? 3000);
  createAppServer(buildGate()).listen(port, () => {
    console.log(`agent-control escuchando en http://localhost:${port}`);
  });
}
