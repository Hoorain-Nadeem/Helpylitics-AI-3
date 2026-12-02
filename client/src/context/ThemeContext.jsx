import { createContext, useCallback, useContext, useState } from 'react';

const Ctx = createContext({ theme: 'light', dark: false, toggle: () => {} });
export const useTheme = () => useContext(Ctx);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute('data-theme') || 'light');
  const toggle = useCallback(() => {
    const root = document.documentElement;
    root.classList.add('theme-anim'); // smooth cross-fade, only while switching
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('hl-theme', next); } catch { /* storage unavailable */ }
    setTheme(next);
    setTimeout(() => root.classList.remove('theme-anim'), 600);
  }, []);
  return <Ctx.Provider value={{ theme, dark: theme === 'dark', toggle }}>{children}</Ctx.Provider>;
}
