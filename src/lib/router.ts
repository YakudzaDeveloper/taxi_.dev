// Oddiy hash-router: #/local, #/order/12 ...
import { useEffect, useState } from 'preact/hooks';

export function currentPath(): string {
  // Telegram heshga o'z parametrlarini qo'shadi (#tgWebAppData=...) — ularni e'tiborsiz qoldiramiz
  const h = location.hash.replace(/^#/, '').split('&tgWebApp')[0];
  return h.startsWith('/') ? h : '/';
}

let depth = 0;

export function go(path: string, replace = false) {
  if (replace) history.replaceState(null, '', `#${path}`);
  else {
    history.pushState(null, '', `#${path}`);
    depth++;
  }
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.scrollTo(0, 0);
}

export function back(fallback = '/') {
  if (depth > 0) {
    depth--;
    history.back();
  } else go(fallback, true);
}

export function useRoute(): string {
  const [path, setPath] = useState(currentPath());
  useEffect(() => {
    const on = () => {
      setPath(currentPath());
    };
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  return path;
}

export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/');
  const a = path.split('?')[0].split('/');
  if (p.length !== a.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) out[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return out;
}
