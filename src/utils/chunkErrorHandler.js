const CHUNK_RELOAD_KEY = 'gr_chunk_reload_at';
const CHUNK_RELOAD_WINDOW_MS = 15000;

export function esErrorDeChunk(error) {
  const msg = String(error?.message || error || '');
  const name = String(error?.name || '');
  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
      msg
    )
  );
}

export async function recargarLimpioServiceWorker() {
  try {
    if (typeof window === 'undefined') return;
    const ahora = Date.now();
    try {
      const prev = Number(window.sessionStorage?.getItem(CHUNK_RELOAD_KEY) || 0);
      if (prev > 0 && ahora - prev < CHUNK_RELOAD_WINDOW_MS) {
        return;
      }
      window.sessionStorage?.setItem(CHUNK_RELOAD_KEY, String(ahora));
    } catch {
      // Ignorar si sessionStorage no está disponible
    }

    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
    window.location.reload();
  } catch {
    // noop
  }
}
