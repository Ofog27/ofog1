/** Cola de acciones pendientes de aprobación humana. */
export class ReviewQueue {
  #items = new Map();
  #seq = 0;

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
}
