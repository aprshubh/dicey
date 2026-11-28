import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getRouteTitle,
  isKnownRoute,
  parseRoute,
  type AppRoute,
} from '../router/routes.js';
import { applySeoMeta, normalizePathname } from '../seo/pages.js';

export interface LocationState {
  pathname: string;
  search: string;
}

export function readBrowserLocation(): LocationState {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '' };
  }
  return {
    pathname: normalizePathname(window.location.pathname),
    search: window.location.search || '',
  };
}

export function splitUrl(url: string): LocationState {
  const qIdx = url.indexOf('?');
  if (qIdx === -1) {
    return { pathname: normalizePathname(url), search: '' };
  }
  return {
    pathname: normalizePathname(url.slice(0, qIdx)),
    search: url.slice(qIdx),
  };
}

export function useAppRouter() {
  const [locationState, setLocationState] = useState<LocationState>(readBrowserLocation);

  const route: AppRoute = useMemo(
    () => parseRoute(locationState.pathname, locationState.search),
    [locationState.pathname, locationState.search],
  );

  const currentFullUrl = `${locationState.pathname}${locationState.search}`;

  const pushUrl = useCallback((nextUrl: string, options?: { scrollTop?: boolean }) => {
    const next = splitUrl(nextUrl);
    const full = `${next.pathname}${next.search}`;
    if (typeof window !== 'undefined') {
      const current = `${normalizePathname(window.location.pathname)}${window.location.search || ''}`;
      if (current !== full) {
        window.history.pushState({}, '', full);
      }
      if (options?.scrollTop) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
    setLocationState(next);
  }, []);

  const replaceUrl = useCallback((nextUrl: string) => {
    const next = splitUrl(nextUrl);
    const full = `${next.pathname}${next.search}`;
    if (typeof window !== 'undefined') {
      const current = `${normalizePathname(window.location.pathname)}${window.location.search || ''}`;
      if (current !== full) {
        window.history.replaceState({}, '', full);
      }
    }
    setLocationState(next);
  }, []);

  const navigateTo = useCallback(
    (nextPath: string) => {
      pushUrl(nextPath, { scrollTop: true });
    },
    [pushUrl],
  );

  useEffect(() => {
    if (!isKnownRoute(locationState.pathname)) {
      replaceUrl('/');
    }
  }, [locationState.pathname, replaceUrl]);

  useEffect(() => {
    applySeoMeta(locationState.pathname, getRouteTitle(route));
  }, [locationState.pathname, route]);

  return {
    locationState,
    setLocationState,
    route,
    currentFullUrl,
    pushUrl,
    replaceUrl,
    navigateTo,
  };
}
