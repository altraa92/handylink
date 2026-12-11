import type { AuthSessionResponse } from './types';

export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiFetchOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  skipRefresh?: boolean;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

let inMemoryAccessToken: string | null = null;
let refreshInFlight: Promise<AuthSessionResponse | null> | null = null;

type SessionListener = (session: AuthSessionResponse | null) => void;
const sessionListeners = new Set<SessionListener>();

export function subscribeSessionRefresh(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function notifySessionListeners(session: AuthSessionResponse | null): void {
  for (const listener of sessionListeners) {
    listener(session);
  }
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalizedPath}`;
}

interface RawApiErrorBody {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
  message?: unknown;
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  let code = `HTTP_${res.status}`;
  let message = res.statusText || 'Request failed';
  let details: unknown;

  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const parsed = (await res.json()) as RawApiErrorBody;
      if (parsed.error && typeof parsed.error === 'object') {
        if (typeof parsed.error.code === 'string' && parsed.error.code.length > 0) {
          code = parsed.error.code;
        }
        if (typeof parsed.error.message === 'string' && parsed.error.message.length > 0) {
          message = parsed.error.message;
        }
        if ('details' in parsed.error) {
          details = parsed.error.details;
        }
      } else if (typeof parsed.message === 'string' && parsed.message.length > 0) {
        message = parsed.message;
      }
    } catch {
      // Ignore malformed JSON error payload and fall back to status text.
    }
  } else {
    try {
      const text = await res.text();
      if (text.trim().length > 0 && text.trim().length < 300) {
        message = text.trim();
      }
    } catch {
      // Ignore read error.
    }
  }

  return new ApiClientError(res.status, code, message, details);
}

/**
 * Performs a single deduplicated silent refresh against `/api/v1/auth/refresh`
 * using the HTTP-only refresh cookie.
 */
export async function refreshAuthSession(): Promise<AuthSessionResponse | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async (): Promise<AuthSessionResponse | null> => {
    try {
      const res = await fetch(buildUrl('/api/v1/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        setAccessToken(null);
        notifySessionListeners(null);
        return null;
      }

      const data = (await res.json()) as AuthSessionResponse;
      setAccessToken(data.accessToken);
      notifySessionListeners(data);
      return data;
    } catch {
      setAccessToken(null);
      notifySessionListeners(null);
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function shouldAttemptRefresh(path: string, skipRefresh?: boolean): boolean {
  if (skipRefresh) return false;
  const pathname = path.split('?')[0] ?? path;
  return pathname !== '/api/v1/auth/refresh' && pathname !== '/api/v1/auth/login';
}

async function performRequest(path: string, opts: ApiFetchOptions): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(opts.headers ?? {}),
  };

  if (inMemoryAccessToken) {
    headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }

  let bodyPayload: BodyInit | undefined;
  if (opts.formData) {
    bodyPayload = opts.formData;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyPayload = JSON.stringify(opts.body);
  }

  return fetch(buildUrl(path), {
    method: opts.method ?? (bodyPayload !== undefined ? 'POST' : 'GET'),
    credentials: 'include',
    headers,
    body: bodyPayload,
    signal: opts.signal,
  });
}

export async function apiFetch<T>(path: string, opts: ApiFetchOptions = {}): Promise<T> {
  let res = await performRequest(path, opts);

  if (res.status === 401 && shouldAttemptRefresh(path, opts.skipRefresh)) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.accessToken) {
      res = await performRequest(path, { ...opts, skipRefresh: true });
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }

  return (await res.text()) as unknown as T;
}

export async function apiDownloadText(path: string): Promise<string> {
  const makeRequest = async (): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'text/csv, text/plain, */*',
    };
    if (inMemoryAccessToken) {
      headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
    }
    return fetch(buildUrl(path), {
      method: 'GET',
      credentials: 'include',
      headers,
    });
  };

  let res = await makeRequest();

  if (res.status === 401 && shouldAttemptRefresh(path)) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.accessToken) {
      res = await makeRequest();
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return res.text();
}
