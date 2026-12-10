import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const EMPTY = { audit: [], queue: { items: [], seq: 0 } };

/** Carga el estado guardado. Si no existe, devuelve un estado vacío. */
export function loadState(file) {
  if (!existsSync(file)) return structuredClone(EMPTY);
  const state = JSON.parse(readFileSync(file, 'utf8'));
  const valid =
    Array.isArray(state?.audit) &&
    Array.isArray(state?.queue?.items) &&
    Number.isInteger(state?.queue?.seq);
  if (!valid) throw new Error(`estado inválido en ${file}`);
  return state;
}

/** Guarda el estado de forma atómica: nunca deja un archivo a medio escribir. */
export function saveState(file, state) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, file);
}
