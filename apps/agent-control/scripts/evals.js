import { runEvals } from '../src/evals.js';
import { demoExecutors, demoPolicy } from '../src/main.js';

/** Evalúa la política de revisión y las acciones de ejemplo. Sale con código 1 si algo falla. */
const cases = [
  { name: 'send_email exige revisión', input: { kind: 'policy', action: 'send_email', params: {} }, expected: 'review' },
  { name: 'transfer > 100 exige revisión', input: { kind: 'policy', action: 'transfer', params: { amount: 250 } }, expected: 'review' },
  { name: 'transfer <= 100 es automática', input: { kind: 'policy', action: 'transfer', params: { amount: 100 } }, expected: 'auto' },
  { name: 'echo es automática', input: { kind: 'policy', action: 'echo', params: {} }, expected: 'auto' },
  {
    name: 'echo devuelve el parámetro',
    input: { kind: 'exec', action: 'echo', params: { x: 1 } },
    expected: { echoed: { x: 1 } },
  },
  {
    name: 'transfer simulada devuelve el monto',
    input: { kind: 'exec', action: 'transfer', params: { amount: 40 } },
    expected: { simulated: true, amount: 40 },
  },
  {
    name: 'send_email simulada registra el destinatario',
    input: { kind: 'exec', action: 'send_email', params: { to: 'a@b.cl' } },
    expected: { simulated: true, queuedTo: 'a@b.cl' },
  },
];

const evaluate = async ({ kind, action, params }) =>
  kind === 'policy' ? demoPolicy(action, params) : demoExecutors[action](params);

const report = await runEvals(cases, evaluate);
console.log(`Evaluaciones: ${report.passed}/${report.total} (${(report.passRate * 100).toFixed(0)}%)`);
for (const f of report.failures) console.log(`  FALLA: ${f.name} → ${JSON.stringify(f.output)}`);
process.exitCode = report.passRate === 1 ? 0 : 1;
