import { createHash } from 'node:crypto';

const GENESIS = '0'.repeat(64);
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** Registro append-only con cadena de hashes: cualquier edición posterior rompe verify(). */
export class AuditLog {
  #entries;

  constructor(entries = []) {
    this.#entries = structuredClone(entries);
  }

  append(type, data = {}) {
    const prev = this.#entries.at(-1)?.hash ?? GENESIS;
    const body = {
      seq: this.#entries.length,
      ts: new Date().toISOString(),
      type,
      data: structuredClone(data),
      prev,
    };
    const entry = { ...body, hash: sha256(JSON.stringify(body)) };
    this.#entries.push(entry);
    return structuredClone(entry);
  }

  list() {
    return structuredClone(this.#entries);
  }

  verify() {
    let prev = GENESIS;
    for (let i = 0; i < this.#entries.length; i++) {
      const { hash, ...body } = this.#entries[i];
      if (body.prev !== prev || sha256(JSON.stringify(body)) !== hash) {
        return { ok: false, brokenAt: i };
      }
      prev = hash;
    }
    return { ok: true, length: this.#entries.length };
  }
}
