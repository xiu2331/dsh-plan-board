const API = 'api/dsh-plan-board';

export class ApiError extends Error {
  constructor(message, code = 'network', status = 0, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.payload = payload;
  }
}

async function request(path, init) {
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...init,
      headers: {
        ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(init?.headers ?? {}),
      },
    });
  } catch (error) {
    throw new ApiError(String(error?.message ?? error), 'network');
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(`HTTP ${response.status}`, 'bad-response', response.status);
  }
  if (!response.ok || payload?.ok !== true) {
    throw new ApiError(
      payload?.error?.message ?? `HTTP ${response.status}`,
      payload?.error?.code ?? 'http',
      response.status,
      payload,
    );
  }
  return payload.value;
}

export const api = {
  snapshot: () => request('/snapshot'),
  save: (state, baseRevision) =>
    request('/save', {
      method: 'POST',
      body: JSON.stringify({ state, baseRevision }),
    }),
  health: () => request('/health'),
};
