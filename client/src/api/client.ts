const BASE_URL = '/api/v1';
const REFRESH_LOCK_NAME = 'dicey:auth-refresh';
const REFRESH_LEASE_KEY = 'dicey:refresh-lease';
const REFRESH_TS_KEY = 'dicey:last-refresh-at';
const RECENT_REFRESH_WINDOW_MS = 4000;
const LEASE_TTL_MS = 10000;
const BROADCAST_WAIT_TIMEOUT_MS = 10500;
const LEASE_VERIFY_DELAY_MS = 25;
const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export class ApiError extends Error {
  public statusCode: number;
  public code?: string;

  constructor(message: string, statusCode: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface RefreshLease {
  owner: string;
  token: string;
  expiresAt: number;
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

const readActiveLease = (now = Date.now()): RefreshLease | null => {
  try {
    const raw = localStorage.getItem(REFRESH_LEASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RefreshLease>;
    if (
      typeof parsed?.owner === 'string' &&
      typeof parsed?.token === 'string' &&
      typeof parsed?.expiresAt === 'number' &&
      parsed.expiresAt > now
    ) {
      return parsed as RefreshLease;
    }
    return null;
  } catch {
    return null;
  }
};

const waitWithBroadcastFallback = (startedAt: number): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(REFRESH_LOCK_NAME) : null;
    let settled = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(pollTimer);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onStorage);
      }
      channel?.close();
      resolve(ok);
    };

    const checkCompletedInStorage = (): boolean => {
      if (getLastRefreshAt() >= startedAt - RECENT_REFRESH_WINDOW_MS) {
        finish(true);
        return true;
      }
      return false;
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === REFRESH_TS_KEY) {
        checkCompletedInStorage();
      } else if (event.key === REFRESH_LEASE_KEY && !event.newValue) {
        // Lease released by owner; check whether refresh succeeded
        finish(getLastRefreshAt() >= startedAt - RECENT_REFRESH_WINDOW_MS);
      }
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', onStorage);
    }

    const pollTimer = setInterval(() => {
      if (checkCompletedInStorage()) return;
      const activeLease = readActiveLease();
      if (!activeLease) {
        finish(getLastRefreshAt() >= startedAt - RECENT_REFRESH_WINDOW_MS);
      }
    }, 100);

    const timer = setTimeout(() => {
      finish(getLastRefreshAt() >= startedAt - RECENT_REFRESH_WINDOW_MS);
    }, BROADCAST_WAIT_TIMEOUT_MS);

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

const tryAcquireStorageLease = async (tabId: string): Promise<RefreshLease | null> => {
  const now = Date.now();
  const existing = readActiveLease(now);
  if (existing && existing.owner !== tabId) {
    return null;
  }
  const candidate: RefreshLease = {
    owner: tabId,
    token: `${tabId}-${now}-${Math.random().toString(36).slice(2)}`,
    expiresAt: now + LEASE_TTL_MS,
  };
  try {
    localStorage.setItem(REFRESH_LEASE_KEY, JSON.stringify(candidate));
  } catch {
    return candidate;
  }
  // Short verification delay to detect simultaneous read-then-write races across tabs
  await new Promise((resolve) => setTimeout(resolve, LEASE_VERIFY_DELAY_MS));
  const verified = readActiveLease();
  if (verified && verified.token !== candidate.token) {
    return null;
  }
  return candidate;
};

export const executeRefreshWithLeaseFallback = async (
  startedAt: number,
  tabId = TAB_ID
): Promise<boolean> => {
  const lease = await tryAcquireStorageLease(tabId);
  if (!lease) {
    return waitWithBroadcastFallback(startedAt);
  }
  try {
    return await executeRefresh(startedAt);
  } finally {
    try {
      const current = readActiveLease();
      if (current && current.token === lease.token) {
        localStorage.removeItem(REFRESH_LEASE_KEY);
      }
    } catch {
      // ignore
    }
  }
};

export const refreshSession = (): Promise<boolean> => {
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

  const publicAuthPaths = new Set([
    '/auth/login',
    '/auth/register',
    '/auth/refresh-token',
    '/auth/logout',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/auth/verify-email',
    '/auth/resend-verification',
  ]);
  const pathname = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (response.status === 401 && !publicAuthPaths.has(pathname)) {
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
