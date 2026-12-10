import { AuditLog } from './audit.js';
import { ReviewQueue } from './review.js';
import { withRetry } from './retry.js';

const DECISIONS = ['approved', 'rejected'];

/**
 * Punto único por el que pasan las acciones de los agentes:
 * política → (revisión humana) → ejecución con reintentos → auditoría.
 * `persist` se invoca después de cada cambio de estado.
 */
export class AgentGate {
  constructor({
    executors,
    policy = () => 'auto',
    audit = new AuditLog(),
    queue = new ReviewQueue(),
    retryOptions = {},
    persist = () => {},
  }) {
    this.executors = executors;
    this.policy = policy;
    this.audit = audit;
    this.queue = queue;
    this.retryOptions = retryOptions;
    this.persist = persist;
  }

  snapshot() {
    return { audit: this.audit.list(), queue: this.queue.snapshot() };
  }

  async submit({ agent, action, params = {} }) {
    if (!Object.hasOwn(this.executors, action)) {
      throw Object.assign(new Error(`acción desconocida: ${action}`), { status: 400 });
    }
    this.audit.append('action.submitted', { agent, action, params });

    if (this.policy(action, params) === 'review') {
      const item = this.queue.submit({ agent, action, params });
      this.audit.append('review.queued', { reviewId: item.id, agent, action });
      this.persist();
      return { status: 'pending_review', reviewId: item.id };
    }
    this.persist();
    return this.#execute({ agent, action, params });
  }

  async decide(reviewId, decision, by) {
    if (!DECISIONS.includes(decision)) {
      throw Object.assign(new Error('decisión inválida'), { status: 400 });
    }
    if (typeof by !== 'string' || by.trim() === '') {
      throw Object.assign(new Error('falta el revisor (by)'), { status: 400 });
    }
    const item = this.queue.decide(reviewId, decision, by.trim());
    this.audit.append(`review.${decision}`, { reviewId, by: item.decidedBy });
    this.persist();
    if (decision === 'rejected') return { status: 'rejected' };
    return this.#execute(item.action);
  }

  async #execute({ agent, action, params }) {
    this.audit.append('action.started', { agent, action });
    try {
      const result = await withRetry(() => this.executors[action](params), this.retryOptions);
      this.audit.append('action.succeeded', { agent, action, result });
      return { status: 'succeeded', result };
    } catch (err) {
      this.audit.append('action.failed', { agent, action, message: err.message });
      return { status: 'failed', error: err.message };
    } finally {
      this.persist();
    }
  }
}
