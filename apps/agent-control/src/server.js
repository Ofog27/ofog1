import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};
const MAX_BODY = 64 * 1024;
const AUDIT_DEFAULT = 200;
const AUDIT_MAX = 1000;
const ID_RE = /^rv_\d+$/;
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'cuerpo demasiado grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        resolve(parsed ?? {});
      } catch {
        reject(new HttpError(400, 'JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const payload = type.startsWith('application/json') ? JSON.stringify(body) : body;
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(payload);
}

function tokenMatches(given, expected) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function requireToken(req, token) {
  if (!token) return;
  const header = req.headers.authorization ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!tokenMatches(given, token)) throw new HttpError(401, 'token requerido');
}

function validateAction(body) {
  const { agent, action, params } = body;
  if (typeof agent !== 'string' || agent.trim() === '' || agent.length > 64) {
    throw new HttpError(400, 'agent inválido');
  }
  if (typeof action !== 'string' || action.length > 64) {
    throw new HttpError(400, 'action inválida');
  }
  if (params !== undefined && (typeof params !== 'object' || params === null || Array.isArray(params))) {
    throw new HttpError(400, 'params debe ser un objeto');
  }
  return { agent: agent.trim(), action, params: params ?? {} };
}

function auditLimit(url) {
  const raw = url.searchParams.get('limit');
  if (raw === null) return AUDIT_DEFAULT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'limit inválido');
  return Math.min(n, AUDIT_MAX);
}

/**
 * `token`: si se define, todas las rutas /api exigen `Authorization: Bearer <token>`.
 */
export function createAppServer(gate, { token = null } = {}) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      const staticFile = req.method === 'GET' ? STATIC_FILES[url.pathname] : undefined;
      if (staticFile) {
        const [file, type] = staticFile;
        const body = await readFile(path.join(PUBLIC_DIR, file), 'utf8');
        return send(res, 200, body, type);
      }

      if (!url.pathname.startsWith('/api/')) throw new HttpError(404, 'no encontrado');
      requireToken(req, token);

      if (req.method === 'GET' && url.pathname === '/api/audit') {
        const all = gate.audit.list();
        const entries = all.slice(-auditLimit(url));
        return send(res, 200, { total: all.length, entries, integrity: gate.audit.verify() });
      }
      if (req.method === 'GET' && url.pathname === '/api/reviews') {
        return send(res, 200, { reviews: gate.queue.list() });
      }
      if (req.method === 'POST' && url.pathname === '/api/actions') {
        const result = await gate.submit(validateAction(await readJson(req)));
        return send(res, 200, result);
      }
      const match = url.pathname.match(/^\/api\/reviews\/([^/]+)\/decision$/);
      if (req.method === 'POST' && match) {
        if (!ID_RE.test(match[1])) throw new HttpError(400, 'id inválido');
        const { decision, by } = await readJson(req);
        const result = await gate.decide(match[1], decision, by);
        return send(res, 200, result);
      }
      throw new HttpError(404, 'no encontrado');
    } catch (err) {
      const status = err.status && err.status < 600 ? err.status : 500;
      if (status === 500) console.error(err);
      const message = status === 500 ? 'error interno' : err.message;
      send(res, status, { error: message });
    }
  });
}
