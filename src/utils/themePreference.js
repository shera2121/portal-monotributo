export const THEME_STORAGE_KEY = 'gr_portal_theme_v1';

export function leerTemaGuardado() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (val === 'dark' || val === 'light') return val;
    }
  } catch {
    // Ignorar en entornos restringidos o tests sin localStorage
  }
  return 'light';
}

export function guardarTema(tema) {
  const normalizado = tema === 'dark' ? 'dark' : 'light';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalizado);
    }
  } catch {
    // Ignorar
  }
  return normalizado;
}

export function aplicarTemaDom(tema) {
  const esOscuro = tema === 'dark';
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.toggle('dark', esOscuro);
      document.documentElement.style.colorScheme = esOscuro ? 'dark' : 'light';
    }
  } catch {
    // Ignorar en entornos sin DOM
  }
  return esOscuro ? 'dark' : 'light';
}

export function inicializarTema() {
  const tema = leerTemaGuardado();
  return aplicarTemaDom(tema);
}
