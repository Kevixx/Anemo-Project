import { useCallback, useEffect, useState } from 'react';

export type AppTheme = 'ocean-dark' | 'ocean-light';

const THEME_STORAGE_KEY = 'anemohub_theme';

function readInitialTheme(): AppTheme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'ocean-light' || saved === 'ocean-dark') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'ocean-dark';
}

export function useTheme() {
  const [theme, setTheme] = useState<AppTheme>(() => readInitialTheme());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'ocean-dark' ? 'ocean-light' : 'ocean-dark'));
  }, []);

  return { theme, toggleTheme };
}
