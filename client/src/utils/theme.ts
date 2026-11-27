export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'dicey:theme';
const LIGHT_THEME_COLOR = '#faf6ee';
const DARK_THEME_COLOR = '#12131a';

type ThemeListener = (pref: ThemePreference, resolved: ResolvedTheme) => void;

const listeners = new Set<ThemeListener>();

const readStoredPreference = (): ThemePreference => {
  if (typeof window === 'undefined') return 'system';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage access failures
  }
  return 'system';
};

export const getSystemTheme = (): ResolvedTheme => {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const resolveTheme = (pref: ThemePreference): ResolvedTheme =>
  pref === 'system' ? getSystemTheme() : pref;

let currentPreference: ThemePreference = readStoredPreference();

const applyMetaToDocument = (pref: ThemePreference) => {
  if (typeof document === 'undefined') return;
  const schemeValue = pref === 'system' ? 'light dark' : pref;
  let csMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!csMeta) {
    csMeta = document.createElement('meta');
    csMeta.name = 'color-scheme';
    document.head.appendChild(csMeta);
  }
  csMeta.content = schemeValue;

  const resolved = resolveTheme(pref);
  const tcMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (tcMeta) {
    tcMeta.content = resolved === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  }
};

const notifyListeners = () => {
  const resolved = resolveTheme(currentPreference);
  listeners.forEach((fn) => fn(currentPreference, resolved));
};

let initialized = false;

export const initTheme = () => {
  if (typeof window === 'undefined') return;
  currentPreference = readStoredPreference();
  applyMetaToDocument(currentPreference);

  if (initialized) return;
  initialized = true;

  // Sync across tabs when localStorage changes
  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    currentPreference = readStoredPreference();
    applyMetaToDocument(currentPreference);
    notifyListeners();
  });

  // React to OS theme changes (never removing an explicit user override)
  if (window.matchMedia) {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      applyMetaToDocument(currentPreference);
      notifyListeners();
    };
    mediaQuery.addEventListener('change', handleMediaChange);
  }
};

export const getThemePreference = (): ThemePreference => currentPreference;

export const getResolvedTheme = (): ResolvedTheme => resolveTheme(currentPreference);

export const setThemePreference = (next: ThemePreference) => {
  currentPreference = next;
  if (typeof window !== 'undefined') {
    try {
      if (next === 'system') {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      }
    } catch {
      // ignore storage errors; still apply theme to page
    }
  }
  applyMetaToDocument(next);
  notifyListeners();
};

export const subscribeTheme = (listener: ThemeListener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
