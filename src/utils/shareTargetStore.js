/**
 * ============================================================================
 * WEB SHARE TARGET STORE (Cache API compartida entre sw.js y la PWA)
 * ============================================================================
 * Permite que el Service Worker (POST /share-target) almacene el archivo
 * recibido desde WhatsApp / galería / gestor de archivos en Android y que
 * CargarComprobanteTab lo consuma inmediatamente al abrir la pantalla.
 */

export const SHARE_TARGET_CACHE_NAME = 'gr-share-target-v1';
export const SHARE_TARGET_CACHE_URL = '/__gr_shared_file__';

export async function hayArchivoCompartidoPendiente() {
  if (typeof window === 'undefined' || !('caches' in window)) return false;
  try {
    const cache = await window.caches.open(SHARE_TARGET_CACHE_NAME);
    const match = await cache.match(SHARE_TARGET_CACHE_URL);
    return Boolean(match);
  } catch {
    return false;
  }
}

export async function consumirArchivoCompartido() {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(SHARE_TARGET_CACHE_NAME);
    const response = await cache.match(SHARE_TARGET_CACHE_URL);
    if (!response) return null;

    const blob = await response.blob();
    const rawName = response.headers.get('X-GR-File-Name') || '';
    const rawType = response.headers.get('X-GR-File-Type') || blob.type || 'application/octet-stream';
    const rawText = response.headers.get('X-GR-Share-Text') || '';

    let fileName = 'comprobante_whatsapp';
    if (rawName) {
      try {
        fileName = decodeURIComponent(rawName);
      } catch {
        fileName = rawName;
      }
    }
    if (!/\.[a-z0-9]{2,5}$/i.test(fileName)) {
      if (rawType.includes('pdf')) fileName += '.pdf';
      else if (rawType.includes('png')) fileName += '.png';
      else if (rawType.includes('webp')) fileName += '.webp';
      else fileName += '.jpg';
    }

    let textoCompartido = '';
    if (rawText) {
      try {
        textoCompartido = decodeURIComponent(rawText);
      } catch {
        textoCompartido = rawText;
      }
    }

    await cache.delete(SHARE_TARGET_CACHE_URL);

    if (!blob || blob.size === 0) return null;

    const file = new File([blob], fileName, {
      type: rawType,
      lastModified: Date.now()
    });

    return { file, textoCompartido };
  } catch {
    return null;
  }
}
