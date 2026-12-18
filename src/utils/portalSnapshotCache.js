import { cleanCUIT } from './fiscalCalculations.js';
import {
  eliminarStorageSeguro,
  guardarJsonSeguro,
  leerJsonSeguro
} from './storage.js';

export const SNAPSHOT_PORTAL_PREFIX = 'gr_portal_snapshot_v1_';
export const SNAPSHOT_PORTAL_VERSION = 1;

const CAMPOS_SENSIBLES_SNAPSHOT = new Set([
  'pin',
  'chatid',
  'chat_id',
  'token',
  'sig',
  'exp',
  'link_privado',
  'linkprivado',
  'webhook',
  'secret',
  'admin_portal_key'
]);

function limpiarObjetoSensible(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => limpiarObjetoSensible(item));
  }
  const copia = {};
  for (const [k, v] of Object.entries(obj)) {
    if (CAMPOS_SENSIBLES_SNAPSHOT.has(String(k).toLowerCase())) continue;
    copia[k] = v && typeof v === 'object' ? limpiarObjetoSensible(v) : v;
  }
  return copia;
}

export function buildSnapshotStorageKey(cuit = '') {
  const cuitLimpio = cleanCUIT(cuit);
  if (!/^\d{11}$/.test(cuitLimpio)) return '';
  return `${SNAPSHOT_PORTAL_PREFIX}${cuitLimpio}`;
}

export function sanitizarPortalDataParaSnapshot(portalData = null) {
  if (!portalData || typeof portalData !== 'object') return null;
  if (portalData.isDemo === true) return null;
  if (portalData.suspendido === true || portalData.sinPlanHabilitado === true) return null;

  const cuitCli = cleanCUIT(portalData?.cliente?.CUIT || portalData?.cliente?.cuit || '');
  if (!/^\d{11}$/.test(cuitCli)) return null;

  return limpiarObjetoSensible(portalData);
}

export function guardarSnapshotPortal(cuit = '', portalData = null) {
  const key = buildSnapshotStorageKey(cuit || portalData?.cliente?.CUIT || '');
  if (!key) return false;
  const sanitizado = sanitizarPortalDataParaSnapshot(portalData);
  if (!sanitizado) return false;

  guardarJsonSeguro(key, {
    version: SNAPSHOT_PORTAL_VERSION,
    savedAt: new Date().toISOString(),
    cuit: cleanCUIT(cuit || sanitizado?.cliente?.CUIT),
    data: sanitizado
  });
  return true;
}

export function leerSnapshotPortal(cuit = '') {
  const cuitLimpio = cleanCUIT(cuit);
  const key = buildSnapshotStorageKey(cuitLimpio);
  if (!key) return null;

  const registro = leerJsonSeguro(key, null);
  if (!registro || typeof registro !== 'object') return null;
  if (registro.version !== SNAPSHOT_PORTAL_VERSION) return null;
  if (cleanCUIT(registro.cuit) !== cuitLimpio) return null;

  const sanitizado = sanitizarPortalDataParaSnapshot(registro.data);
  if (!sanitizado) return null;
  if (cleanCUIT(sanitizado?.cliente?.CUIT || sanitizado?.cliente?.cuit) !== cuitLimpio) {
    return null;
  }
  return sanitizado;
}

export function limpiarSnapshotPortal(cuit = '') {
  const key = buildSnapshotStorageKey(cuit);
  if (!key) return;
  eliminarStorageSeguro(key);
}

export function limpiarTodosSnapshotsPortal() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(SNAPSHOT_PORTAL_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignorar en modo privado o sin window
  }
}
