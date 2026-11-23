import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, executeRefreshWithLeaseFallback, request } from '../src/api/client.ts';
import { authApi } from '../src/api/auth.ts';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

test('authApi exposes development verificationToken, resetToken, and emailSent', async () => {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/register')) {
        return jsonResponse(201, {
          success: true,
          data: {
            user: { id: 'u1', name: 'Dev', email: 'dev@example.com', role: 'user', isActive: true, isVerified: false },
            emailSent: false,
            verificationToken: '654321',
          },
        });
      }
      if (url.endsWith('/auth/resend-verification')) {
        return jsonResponse(200, {
          success: true,
          message: 'If an unverified account exists with that email, a verification code has been sent.',
          data: { verificationToken: '112233' },
        });
      }
      if (url.endsWith('/auth/forgot-password')) {
        return jsonResponse(200, {
          success: true,
          message: 'If an active account exists with that email, a password reset code has been sent.',
          data: { resetToken: '998877' },
        });
      }
      return jsonResponse(404, { success: false });
    }) as typeof fetch;

    const reg = await authApi.register('Dev', 'dev@example.com', 'Password123!');
    assert.equal(reg.verificationToken, '654321');
    assert.equal(reg.emailSent, false);

    const resend = await authApi.resendVerification('dev@example.com');
    assert.equal(resend.data?.verificationToken, '112233');

    const forgot = await authApi.forgotPassword('dev@example.com');
    assert.equal(forgot.data?.resetToken, '998877');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Refresh failure while several API requests are pending coalesces refresh and rejects all pending calls', async () => {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  const origFetch = globalThis.fetch;
  let refreshCalls = 0;
  let protectedCalls = 0;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh-token')) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 40));
        return jsonResponse(401, {
          success: false,
          message: 'Refresh token expired',
          code: 'REFRESH_TOKEN_EXPIRED',
        });
      }
      protectedCalls += 1;
      return jsonResponse(401, {
        success: false,
        message: 'Access token expired',
        code: 'TOKEN_EXPIRED',
      });
    }) as typeof fetch;

    const results = await Promise.allSettled([
      request('/auth/me'),
      request('/rooms/active'),
      request('/matches/history'),
    ]);

    assert.equal(refreshCalls, 1, 'Concurrent 401 requests must coalesce into a single refresh call');
    assert.equal(protectedCalls, 3, 'Failed refresh must not retry the 3 protected endpoints');
    for (const res of results) {
      assert.equal(res.status, 'rejected');
      assert.ok(res.reason instanceof ApiError);
      assert.equal(res.reason.statusCode, 401);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Two browser tabs refreshing simultaneously via lease + BroadcastChannel share a single refresh', async () => {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  const origFetch = globalThis.fetch;
  let refreshNetworkCalls = 0;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh-token')) {
        refreshNetworkCalls += 1;
        await new Promise((r) => setTimeout(r, 90));
        return jsonResponse(200, { success: true, message: 'Token pair refreshed successfully' });
      }
      return jsonResponse(200, { success: true });
    }) as typeof fetch;

    const startedAt = Date.now();
    // Tab A starts acquiring lease, Tab B arrives right after while lease is held
    const tabAPromise = executeRefreshWithLeaseFallback(startedAt, 'tab-A');
    await new Promise((r) => setTimeout(r, 5));
    const tabBPromise = executeRefreshWithLeaseFallback(startedAt, 'tab-B');

    const [okA, okB] = await Promise.all([tabAPromise, tabBPromise]);
    assert.equal(okA, true);
    assert.equal(okB, true);
    assert.equal(refreshNetworkCalls, 1, 'Only one tab should perform the network refresh call');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Finding 5: /auth/logout-all triggers token refresh on 401 while /auth/logout does not', async () => {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  const origFetch = globalThis.fetch;
  let refreshCalls = 0;
  let logoutAllCalls = 0;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh-token')) {
        refreshCalls += 1;
        return jsonResponse(200, { success: true });
      }
      if (url.endsWith('/auth/logout-all')) {
        logoutAllCalls += 1;
        if (logoutAllCalls === 1) {
          return jsonResponse(401, { success: false, message: 'Expired', code: 'TOKEN_EXPIRED' });
        }
        return jsonResponse(200, { success: true });
      }
      if (url.endsWith('/auth/logout')) {
        return jsonResponse(401, { success: false, message: 'Unauthorized' });
      }
      return jsonResponse(404, { success: false });
    }) as typeof fetch;

    const logoutAllRes = await request<{ success: boolean }>('/auth/logout-all', { method: 'POST' });
    assert.equal(logoutAllRes.success, true);
    assert.equal(refreshCalls, 1, '/auth/logout-all must trigger automatic refresh on 401');
    assert.equal(logoutAllCalls, 2, '/auth/logout-all must be retried after refresh');

    await assert.rejects(
      () => request('/auth/logout', { method: 'POST' }),
      (err: unknown) => err instanceof ApiError && err.statusCode === 401,
    );
    assert.equal(refreshCalls, 1, '/auth/logout must remain excluded from automatic refresh');
  } finally {
    globalThis.fetch = origFetch;
  }
});
