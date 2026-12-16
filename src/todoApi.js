/**
 * Thin browser client for the installed `dsh-todos` plugin. Both plugins are
 * served from the same authenticated origin, so the normal session cookie is
 * used; no tokens or ports are hard-coded.
 */

import { ApiError } from './api.js';

const TODO_API = 'api/dsh-todos';

async function request(path, init) {
  let response;
  try {
    response = await fetch(`${TODO_API}${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...init,
      headers: {
        ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(init?.headers ?? {}),
      },
    });
  } catch (error) {
    throw new ApiError(String(error?.message ?? error), 'todo-network');
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(`待办插件返回异常 HTTP ${response.status}`, 'todo-bad-response', response.status);
  }
  if (!response.ok || payload?.ok !== true) {
    throw new ApiError(
      payload?.error?.message ?? `待办插件 HTTP ${response.status}`,
      payload?.error?.code ?? 'todo-http',
      response.status,
      payload,
    );
  }
  return payload.value;
}

const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });

export const todoApi = {
  snapshot: () => request('/snapshot'),
  create: (item) => post('/tasks/create', { items: [item] }),
  update: (id, patch) => post('/tasks/update', { updates: [{ id, ...patch }] }),
  complete: (ids, completed = true) => post('/tasks/complete', { ids, completed }),
  remove: (ids) => post('/tasks/delete', { ids }),
};
