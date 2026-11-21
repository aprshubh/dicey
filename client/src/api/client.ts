const BASE_URL = '/api/v1';

// Remove access tokens left by older builds; authentication now uses HttpOnly cookies.
try {
  localStorage.removeItem('dicey_token');
} catch {
  // Storage can be unavailable in restricted browser contexts; cookies still work.
}

export class ApiError extends Error {
  constructor(message: string, public statusCode: number, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshRequest: Promise<boolean> | null = null;

const refreshSession = (): Promise<boolean> => {
  if (!refreshRequest) {
    refreshRequest = fetch(`${BASE_URL}/auth/refresh-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    }).then((response) => response.ok).catch(() => false).finally(() => {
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
    const message = data?.message || `Request failed with status ${response.status}`;
    const code = data?.code;
    throw new ApiError(message, response.status, code);
  }

  return data;
}
