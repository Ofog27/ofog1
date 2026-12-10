import { isDeepStrictEqual } from 'node:util';

/**
 * Ejecuta casos de prueba contra un agente o función.
 * Cada caso: { name, input, expected } o { name, input, check(output) => boolean }.
 */
export async function runEvals(cases, fn) {
  const failures = [];
  let passed = 0;

  for (const c of cases) {
    let output;
    let error = null;
    try {
      output = await fn(c.input);
    } catch (err) {
      error = err.message;
    }
    const ok = error === null && (c.check ? Boolean(c.check(output)) : isDeepStrictEqual(output, c.expected));
    if (ok) passed++;
    else failures.push({ name: c.name, output: error ?? output, error });
  }

  const total = cases.length;
  return { total, passed, passRate: total === 0 ? 0 : passed / total, failures };
}
