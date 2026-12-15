/**
 * Host HTTP routes for 枝线. The Client uses document-relative fetch URLs so a
 * sub-path deployment keeps working; registered route paths stay absolute.
 */

import { ModelError } from '../shared/model.js';
import { StoreError } from './store.js';

export const ROUTE_PREFIX = '/api/dsh-plan-board';
const MAX_BODY_BYTES = 4 * 1024 * 1024;

export function isLoopbackRequest(req) {
  const address = req.socket?.remoteAddress ?? '';
  const loopback =
    address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.');
  if (!loopback) return false;
  let hostname;
  try {
    hostname = new URL(`http://${req.headers.host ?? ''}`).hostname;
  } catch {
    return false;
  }
  if (!(hostname === 'localhost' || hostname === '[::1]' || /^127\./.test(hostname))) return false;
  return req.headers['sec-fetch-site'] !== 'cross-site';
}

/**
 * Prefer the Host's own connection admission (cookie + Host/Origin checks).
 * Fall back to strict loopback only when the service is absent in a minimal
 * composition. `admit` is the 0.3 API; the older requestRejection path is kept
 * as a harmless fallback for nearby versions.
 */
export function createAuthorize(getConnection = () => undefined) {
  return function authorize(req) {
    let connection;
    try {
      connection = getConnection();
    } catch {
      connection = undefined;
    }

    if (connection) {
      try {
        if (typeof connection.admit === 'function') {
          const url = `http://${req.headers?.host ?? '127.0.0.1'}${req.url ?? '/'}`;
          const admission = connection.admit({
            headers: req.headers ?? {},
            method: req.method,
            url,
            transport: 'http',
            signal: undefined,
          });
          if (admission && typeof admission === 'object') {
            if ('peer' in admission) return undefined;
            if (admission.rejection === 401) return 401;
            if (admission.rejection === 503) return 503;
            if (admission.rejection !== undefined) return 403;
          }
        }
        if (typeof connection.requestRejection === 'function') {
          const rejection = connection.requestRejection({ headers: req.headers ?? {} });
          if (rejection === undefined) return undefined;
          if (rejection === 401 || rejection === 503) return rejection;
          if (rejection === 403) return 403;
        }
      } catch {
        /* fall through to loopback check */
      }
    }

    return isLoopbackRequest(req) ? undefined : 403;
  };
}

function writeJson(res, status, body, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.end(JSON.stringify(body));
}

function writeRejection(res, rejection) {
  if (rejection === 401) {
    writeJson(res, 401, { ok: false, error: { code: 'unauthorized', message: '需要已登录的浏览器会话' } });
  } else if (rejection === 503) {
    writeJson(res, 503, { ok: false, error: { code: 'unavailable', message: '认证服务暂时不可用' } });
  } else {
    writeJson(res, 403, { ok: false, error: { code: 'forbidden', message: '只允许本机已认证页面访问' } });
  }
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new StoreError('payload-too-large', '请求体过大');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new StoreError('invalid-json', '请求体不是合法 JSON');
  }
}

export function createRoutes(store, options = {}) {
  const authorize = options.authorize ?? createAuthorize();

  function endpoint(method, path, handle) {
    return {
      kind: 'exact',
      path: `${ROUTE_PREFIX}${path}`,
      handler: async (req, res) => {
        const rejection = authorize(req);
        if (rejection !== undefined) {
          writeRejection(res, rejection);
          return;
        }
        if (req.method !== method) {
          res.setHeader('allow', method);
          writeJson(res, 405, { ok: false, error: { code: 'method-not-allowed', message: `请使用 ${method}` } });
          return;
        }
        try {
          const body = method === 'GET' ? {} : await readJsonBody(req);
          const value = await handle(body, req);
          writeJson(res, 200, { ok: true, value });
        } catch (error) {
          const code = error instanceof StoreError || error instanceof ModelError ? error.code : 'internal';
          const status =
            code === 'internal'
              ? 500
              : code === 'conflict'
                ? 409
                : code === 'payload-too-large'
                  ? 413
                  : 400;
          const payload = { ok: false, error: { code, message: String(error?.message ?? error) } };
          if (error && typeof error === 'object' && 'current' in error) payload.current = error.current;
          writeJson(res, status, payload);
        }
      },
    };
  }

  return [
    endpoint('GET', '/health', () => store.info()),
    endpoint('GET', '/snapshot', () => store.snapshot()),
    endpoint('POST', '/save', (body) => {
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        throw new StoreError('invalid-request', '请求格式无效');
      }
      return store.saveState(body.state, body.baseRevision);
    }),
  ];
}
