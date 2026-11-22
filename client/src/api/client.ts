const BASE_URL = '/api/v1';
const REFRESH_LOCK_NAME = 'dicey:auth-refresh';
const REFRESH_LEASE_KEY = 'dicey:refresh-lease';
const REFRESH_TS_KEY = 'dicey:last-refresh-at';
const RECENT_REFRESH_WINDOW_MS = 4000;
const LEASE_TTL_MS = 8000;
const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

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

const waitWithBroadcastFallback = (startedAt: number): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(REFRESH_LOCK_NAME) : null;
    const finish = (ok: boolean) => {
      window.clearTimeout(timer);
      channel?.close();
      resolve(ok);
    };
    const timer = window.setTimeout(() => {
      finish(getLastRefreshAt() >= startedAt - RECENT_REFRESH_WINDOW_MS);
    }, 3000);
    if (channel) {
      channel.onmessage = (event) => {
        if (event.data?.type === 'done') {
          finish(Boolean(event.data.ok));
        }
      };
    }
  });

const broadcastRefreshDone = (ok: boolean): void => {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(REFRESH_LOCK_NAME);
    channel.postMessage({ type: 'done', ok });
    channel.close();
  } catch {
    // ignore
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
      broadcastRefreshDone(true);
      return true;
    }
    broadcastRefreshDone(false);
    return false;
  } catch {
    broadcastRefreshDone(false);
    return false;
  }
};

const executeRefreshWithLeaseFallback = async (startedAt: number): Promise<boolean> => {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(REFRESH_LEASE_KEY);
    if (raw) {
      const lease = JSON.parse(raw) as { owner?: string; expiresAt?: number };
      if (lease.owner && lease.owner !== TAB_ID && (lease.expiresAt ?? 0) > now) {
        return waitWithBroadcastFallback(startedAt);
      }
    }
    localStorage.setItem(REFRESH_LEASE_KEY, JSON.stringify({ owner: TAB_ID, expiresAt: now + LEASE_TTL_MS }));
  } catch {
    // storage unavailable; proceed directly
  }
  try {
    return await executeRefresh(startedAt);
  } finally {
    try {
      const raw = localStorage.getItem(REFRESH_LEASE_KEY);
      if (raw && JSON.parse(raw)?.owner === TAB_ID) {
        localStorage.removeItem(REFRESH_LEASE_KEY);
      }
    } catch {
      // ignore
    }
  }
};

const refreshSession = (): Promise<boolean> => {
  if (!refreshRequest) {
    const startedAt = Date.now();
    const run = async (): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks?.request) {
        return Boolean(await navigator.locks.request(REFRESH_LOCK_NAME, () => executeRefresh(startedAt)));
      }
      return executeRefreshWithLeaseFallback(startedAt);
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
