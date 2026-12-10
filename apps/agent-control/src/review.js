/** Cola de acciones pendientes de aprobación humana. */
export class ReviewQueue {
  #items = new Map();
  #seq = 0;

  constructor({ items = [], seq = 0 } = {}) {
    for (const item of items) this.#items.set(item.id, structuredClone(item));
    const maxId = Math.max(0, ...items.map((item) => Number(item.id.replace('rv_', '')) || 0));
    this.#seq = Math.max(seq, maxId);
  }

  submit(action) {
    const id = `rv_${++this.#seq}`;
    const item = { id, action, status: 'pending', decidedBy: null, decidedAt: null };
    this.#items.set(id, item);
    return structuredClone(item);
  }

  decide(id, decision, by) {
    const item = this.#items.get(id);
    if (!item) throw Object.assign(new Error(`revisión no encontrada: ${id}`), { status: 404 });
    if (item.status !== 'pending') {
      throw Object.assign(new Error(`revisión ya decidida: ${item.status}`), { status: 409 });
    }
    Object.assign(item, { status: decision, decidedBy: by, decidedAt: new Date().toISOString() });
    return structuredClone(item);
  }

  get(id) {
    const item = this.#items.get(id);
    return item ? structuredClone(item) : null;
  }

  list() {
    return [...this.#items.values()].map((item) => structuredClone(item));
  }

  snapshot() {
    return { items: this.list(), seq: this.#seq };
  }
}
