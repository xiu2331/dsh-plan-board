import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthorize, isLoopbackRequest } from '../lib/routes.js';

function request(overrides = {}) {
  return {
    headers: { host: '127.0.0.1:8131', 'sec-fetch-site': 'same-origin' },
    socket: { remoteAddress: '127.0.0.1' },
    method: 'GET',
    url: '/api/dsh-plan-board/health',
    ...overrides,
  };
}

test('loopback check rejects remote hosts and cross-site fetches', () => {
  assert.equal(isLoopbackRequest(request()), true);
  assert.equal(isLoopbackRequest(request({ headers: { host: 'evil.example', 'sec-fetch-site': 'same-origin' } })), false);
  assert.equal(isLoopbackRequest(request({ headers: { host: '127.0.0.1:8131', 'sec-fetch-site': 'cross-site' } })), false);
  assert.equal(isLoopbackRequest(request({ socket: { remoteAddress: '10.0.0.5' } })), false);
});

test('authorize prefers connection.admit and maps rejections', () => {
  const allow = createAuthorize(() => ({ admit: () => ({ peer: { id: 'p' } }) }));
  assert.equal(allow(request()), undefined);
  const unauthorized = createAuthorize(() => ({ admit: () => ({ rejection: 401 }) }));
  assert.equal(unauthorized(request()), 401);
  const forbidden = createAuthorize(() => ({ admit: () => ({ rejection: 403 }) }));
  assert.equal(forbidden(request()), 403);
});

test('authorize falls back to loopback when admission throws', () => {
  const authorize = createAuthorize(() => ({
    admit() {
      throw new Error('boom');
    },
  }));
  assert.equal(authorize(request()), undefined);
  assert.equal(authorize(request({ socket: { remoteAddress: '10.0.0.5' } })), 403);
});
