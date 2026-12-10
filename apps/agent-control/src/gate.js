import { AuditLog } from './audit.js';
import { ReviewQueue } from './review.js';
import { withRetry } from './retry.js';

/**
 * Punto único por el que pasan las acciones de los agentes:
 * política → (revisión humana) → ejecución con reintentos → auditoría.
 */
export class AgentGate {
  constructor({
    executors,
    policy = () => 'auto',
    audit = new AuditLog(),
    queue = new ReviewQueue(),
    retryOptions = {},
  }) {
    this.executors = executors;
    this.policy = policy;
    this.audit = audit;
    this.queue = queue;
    this.retryOptions = retryOptions;
    this.pending = new Map();
  }

  async submit({ agent, action, params = {} }) {
    if (!Object.hasOwn(this.executors, action)) {
      throw Object.assign(new Error(`acción desconocida: ${action}`), { status: 400 });
    }
    this.audit.append('action.submitted', { agent, action, params });

    if (this.policy(action, params) === 'review') {
      const item = this.queue.submit({ agent, action, params });
      this.pending.set(item.id, { agent, action, params });
      this.audit.append('review.queued', { reviewId: item.id, agent, action });
      return { status: 'pending_review', reviewId: item.id };
    }
    return this.#execute({ agent, action, params });
  }

  async decide(reviewId, decision, by) {
    if (!['approved', 'rejected'].includes(decision)) {
      throw Object.assign(new Error('decisión inválida'), { status: 400 });
    }
    if (typeof by !== 'string' || by.trim() === '') {
      throw Object.assign(new Error('falta el revisor (by)'), { status: 400 });
    }
    const item = this.queue.decide(reviewId, decision, by);
    this.audit.append(`review.${decision}`, { reviewId, by });
    const request = this.pending.get(reviewId);
    this.pending.delete(reviewId);
    if (decision === 'rejected') return { status: 'rejected' };
    return this.#execute(request ?? item.action);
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
    }
  }
}
