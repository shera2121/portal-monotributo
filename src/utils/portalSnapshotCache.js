import { cleanCUIT } from './fiscalCalculations.js';
import {
  eliminarStorageSeguro,
  guardarJsonSeguro,
  leerJsonSeguro
} from './storage.js';

export const SNAPSHOT_PORTAL_PREFIX = 'gr_portal_snapshot_v1_';
export const SNAPSHOT_PORTAL_VERSION = 1;
export const SNAPSHOT_PORTAL_TTL_MS = 5 * 60 * 1000; // 5 minutos máximo para reflejar cambios de plan/mora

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

export function leerSnapshotPortal(
  cuit = '',
  { nowMs = Date.now(), ttlMs = SNAPSHOT_PORTAL_TTL_MS } = {}
) {
  const cuitLimpio = cleanCUIT(cuit);
  const key = buildSnapshotStorageKey(cuitLimpio);
  if (!key) return null;

  const registro = leerJsonSeguro(key, null);
  if (!registro || typeof registro !== 'object') return null;
  if (registro.version !== SNAPSHOT_PORTAL_VERSION) return null;
  if (cleanCUIT(registro.cuit) !== cuitLimpio) return null;

  // Expirar snapshot viejo (> TTL) para evitar destrabes transitorios ante downgrade o mora
  if (Number.isFinite(ttlMs) && ttlMs > 0) {
    const savedAtMs = Date.parse(String(registro.savedAt || ''));
    if (!Number.isFinite(savedAtMs) || nowMs - savedAtMs > ttlMs) {
      eliminarStorageSeguro(key);
      return null;
    }
  }

  const sanitizado = sanitizarPortalDataParaSnapshot(registro.data);
  if (!sanitizado) return null;
  if (cleanCUIT(sanitizado?.cliente?.CUIT || sanitizado?.cliente?.cuit) !== cuitLimpio) {
    return null;
  }
  // Fail-closed en F5: marcar como pendiente de revalidación viva contra Core tanto en la raíz
  // como en cliente/planInfo/planConfig para evitar destrabes momentáneos en tabs hijos antes
  // de recibir /api/portal/core/bootstrap o /api/portal/core/estado.
  const clientePrev = sanitizado.cliente && typeof sanitizado.cliente === 'object' ? sanitizado.cliente : null;
  const planConfigPrev =
    sanitizado.planConfig && typeof sanitizado.planConfig === 'object' ? sanitizado.planConfig : null;
  const planInfoPrev =
    sanitizado.planInfo && typeof sanitizado.planInfo === 'object' ? sanitizado.planInfo : null;
  const clientePlanInfoPrev =
    clientePrev?.planInfo && typeof clientePrev.planInfo === 'object' ? clientePrev.planInfo : null;

  const marcarPlanInfo = (pi) =>
    pi
      ? {
          ...pi,
          _pendienteValidacionCore: true,
          config:
            pi.config && typeof pi.config === 'object'
              ? { ...pi.config, _pendienteValidacionCore: true }
              : pi.config
        }
      : pi;

  return {
    ...sanitizado,
    _pendienteValidacionCore: true,
    ...(planConfigPrev
      ? { planConfig: { ...planConfigPrev, _pendienteValidacionCore: true } }
      : {}),
    ...(planInfoPrev ? { planInfo: marcarPlanInfo(planInfoPrev) } : {}),
    ...(clientePrev
      ? {
          cliente: {
            ...clientePrev,
            _pendienteValidacionCore: true,
            ...(clientePrev.planConfig && typeof clientePrev.planConfig === 'object'
              ? {
                  planConfig: {
                    ...clientePrev.planConfig,
                    _pendienteValidacionCore: true
                  }
                }
              : {}),
            ...(clientePlanInfoPrev
              ? { planInfo: marcarPlanInfo(clientePlanInfoPrev) }
              : {})
          }
        }
      : {})
  };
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
