import { initData } from './tg';
import { setOffline } from './store';

export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-init-data': initData() },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
    });
  } catch {
    setOffline(true);
    throw new ApiError('offline', 'offline', 0);
  }
  setOffline(false);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message || 'Error', data.error || 'error', res.status);
  return data as T;
}

export const api = {
  get: <T = any>(path: string) => request<T>('GET', path),
  post: <T = any>(path: string, body: unknown = {}) => request<T>('POST', path, body),
};
