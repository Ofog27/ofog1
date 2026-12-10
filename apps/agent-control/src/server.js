import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MAX_BODY = 64 * 1024;
const ID_RE = /^rv_\d+$/;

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
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new HttpError(400, 'JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const payload = type.startsWith('application/json') ? JSON.stringify(body) : body;
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(payload);
}

function validateAction(body) {
  const { agent, action, params } = body ?? {};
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

export function createAppServer(gate) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const html = await readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
        return send(res, 200, html, 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' && url.pathname === '/api/audit') {
        return send(res, 200, { entries: gate.audit.list(), integrity: gate.audit.verify() });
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
      const message = status === 500 ? 'error interno' : err.message;
      send(res, status, { error: message });
    }
  });
}
