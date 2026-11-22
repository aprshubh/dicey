const BASE_URL = '/api/v1';
const REFRESH_LOCK_NAME = 'dicey:auth-refresh';
const REFRESH_TS_KEY = 'dicey:last-refresh-at';
const RECENT_REFRESH_WINDOW_MS = 4000;

export class ApiError extends Error {
  constructor(message: string, public statusCode: number, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshRequest: Promise<boolean> | null = null;

const getLastRefreshAt = (): number => {
  try {
    return Number(localStorage.getItem(REFRESH_TS_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
};

const markRefreshedNow = (): void => {
  try {
    localStorage.setItem(REFRESH_TS_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
};

const executeRefresh = async (startedAt: number): Promise<boolean> => {
  // Another tab just rotated the cookies while we waited for the lock — reuse its fresh cookies!
  if (getLastRefreshAt() >= startedAt - RECENT_REFRESH_WINDOW_MS) {
    return true;
  }
  try {
    const response = await fetch(`${BASE_URL}/auth/refresh-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    });
    if (response.ok) {
      markRefreshedNow();
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

const refreshSession = (): Promise<boolean> => {
  if (!refreshRequest) {
    const startedAt = Date.now();
    const run = async (): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks?.request) {
        return Boolean(await navigator.locks.request(REFRESH_LOCK_NAME, () => executeRefresh(startedAt)));
      }
      return executeRefresh(startedAt);
    };
    refreshRequest = run().finally(() => {
      refreshRequest = null;
    });
  }
  return refreshRequest;
};

export async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('Content-Type', 'application/json');

  const fetchOptions: RequestInit = {
    ...options,
    headers,
    credentials: 'include',
  };
  let response = await fetch(`${BASE_URL}${path}`, fetchOptions);

  const publicAuthPaths = ['/auth/login', '/auth/register', '/auth/refresh-token', '/auth/logout', '/auth/forgot-password', '/auth/reset-password', '/auth/verify-email', '/auth/resend-verification'];
  if (response.status === 401 && !publicAuthPaths.some((authPath) => path.startsWith(authPath))) {
    if (await refreshSession()) {
      response = await fetch(`${BASE_URL}${path}`, fetchOptions);
    }
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const firstFieldError = Array.isArray(data?.errors) && data.errors[0]?.message
      ? String(data.errors[0].message)
      : null;
    const message = firstFieldError || data?.message || `Request failed with status ${response.status}`;
    const code = data?.code;
    throw new ApiError(message, response.status, code);
  }

  return data;
}
