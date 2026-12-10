const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reintenta fn con backoff exponencial. Solo reintenta errores marcados como
 * `retryable === true`; el resto falla de inmediato.
 */
export async function withRetry(fn, { retries = 3, baseMs = 100, factor = 2, sleep = wait } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries || err?.retryable !== true) throw err;
      await sleep(baseMs * factor ** attempt);
    }
  }
}
