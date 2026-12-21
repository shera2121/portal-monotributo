/**
 * Helpers dinámicos de planes de Monotributo (`BASICO` / `PLUS` / `ELITE`).
 * Consume la configuración viva desde `Config_Planes_Monotributo` (`planConfig` y `planesComparativa`),
 * manteniendo un fallback local seguro cuando la sesión o el endpoint aún no lo envían.
 */

export const DEFAULT_PLANES_COMPARATIVA = [
  {
    codigoPlan: 'BASICO',
    nombreVisible: 'Plan Básico',
    activo: true,
    ordenVisual: 1,
    badgeDestacado: '',
    honorarioMensualArs: 65000,
    honorarioDescripcion: '$65.000/mes · Plan Básico',
    descripcionCorta: 'Cumplimiento esencial con topes mensuales del portal.',
    notaServiciosExtra: '',
    maxUnidadesExplotacion: 1,
    maxFacturasMes: 10,
    maxGastosMes: 15,
    maxExtractosMes: 1,
    maxClientesAgenda: 20,
    habilitaSimuladorFacturacion: false,
    habilitaCuadernoCaja: false,
    habilitaAgruparVentasDia: false,
    habilitaPresupuestosPdf: false,
    habilitaDisenoFactura: false,
    habilitaEvaluadorPrestamos: false,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: true,
    habilitaLecturaIaGastos: false,
    habilitaDictadoVoz: false,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    prioridadConsulta: 'ESTANDAR',
    etiquetaPrioridad: 'Estándar (48h)',
    slaHorasHabiles: 48,
    canalesConsulta: 'Portal + WhatsApp estudio',
    destacado: 'Ideal para arrancar ordenado',
    bullets: [
      'Hasta 1 unidad de explotación',
      'Hasta 10 facturas ARCA/mes y 15 gastos',
      'Hasta 1 extracto Banco/MP por mes',
      'Atención Estándar (48h)'
    ]
  },
  {
    codigoPlan: 'PLUS',
    nombreVisible: 'Plan Plus',
    activo: true,
    ordenVisual: 2,
    badgeDestacado: 'Más elegido',
    honorarioMensualArs: 95000,
    honorarioDescripcion: '$95.000/mes · Plan Plus',
    descripcionCorta: 'Automatización IA, caja diaria y simulador en tiempo real.',
    notaServiciosExtra: 'Incluye lectura automática IA, dictado por voz y Cuaderno de Caja.',
    maxUnidadesExplotacion: 2,
    maxFacturasMes: null,
    maxGastosMes: null,
    maxExtractosMes: 3,
    maxClientesAgenda: 100,
    habilitaSimuladorFacturacion: true,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaPresupuestosPdf: false,
    habilitaDisenoFactura: false,
    habilitaEvaluadorPrestamos: true,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: true,
    habilitaLecturaIaGastos: true,
    habilitaDictadoVoz: true,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    prioridadConsulta: 'PRIORITARIA',
    etiquetaPrioridad: 'Prioritaria (24h)',
    slaHorasHabiles: 24,
    canalesConsulta: 'Portal + WhatsApp prioritario',
    destacado: 'Automatizá tickets con IA y dictado',
    bullets: [
      'Hasta 2 unidades de explotación',
      'Facturas y gastos ilimitados · 3 extractos/mes',
      'Simulador, Lectura IA, Dictado voz y Cuaderno de Caja',
      'Atención Prioritaria (24h)'
    ]
  },
  {
    codigoPlan: 'ELITE',
    nombreVisible: 'Plan Elite',
    activo: true,
    ordenVisual: 3,
    badgeDestacado: 'Todo incluido',
    honorarioMensualArs: 135000,
    honorarioDescripcion: '$135.000/mes · Plan Elite',
    descripcionCorta: 'Máxima capacidad operativa, presupuestos con marca y atención preferencial.',
    notaServiciosExtra: 'Hasta 3 unidades de explotación y SLA preferencial de 4h hábiles.',
    maxUnidadesExplotacion: 3,
    maxFacturasMes: null,
    maxGastosMes: null,
    maxExtractosMes: null,
    maxClientesAgenda: null,
    habilitaSimuladorFacturacion: true,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaPresupuestosPdf: true,
    habilitaDisenoFactura: true,
    habilitaEvaluadorPrestamos: true,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: true,
    habilitaLecturaIaGastos: true,
    habilitaDictadoVoz: true,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    prioridadConsulta: 'PREFERENCIAL',
    etiquetaPrioridad: 'Preferencial (4h)',
    slaHorasHabiles: 4,
    canalesConsulta: 'Portal + WhatsApp directo + Llamada programada',
    destacado: 'Gestión completa con imagen propia',
    bullets: [
      'Hasta 3 unidades de explotación',
      'Comprobantes y extractos ilimitados',
      'Presupuestos PDF con marca y todas las funciones IA',
      'Atención Preferencial (4h)'
    ]
  }
];

export const FEATURE_LABELS_ES = {
  habilitaSimuladorFacturacion: 'Simulador de facturación y recategorización',
  habilitaCuadernoCaja: 'Cuaderno de Caja Rápida',
  habilitaAgruparVentasDia: 'Agrupar ventas del día en 1 Factura C',
  habilitaPresupuestosPdf: 'Presupuestos PDF con marca',
  habilitaDisenoFactura: 'Diseño de comprobantes con tu logo y colores',
  habilitaEvaluadorPrestamos: 'Evaluador de Préstamos / CFT',
  habilitaGastosFijos: 'Seguimiento de Gastos Fijos',
  habilitaSubidaExtractos: 'Subida y conciliación de extractos Banco / MP',
  habilitaLecturaIaGastos: 'Lectura automática con IA (OCR)',
  habilitaDictadoVoz: 'Dictado inteligente por voz',
  habilitaAsistenteGrIa: 'Asistente GR con IA',
  habilitaModoPc: 'Modo PC de escritorio'
};

const LEGACY_FEATURE_KEY_MAP = {
  habilitaSimuladorFacturacion: 'simulador',
  habilitaCuadernoCaja: 'cuadernoCaja',
  habilitaAgruparVentasDia: 'agruparVentasDia',
  habilitaPresupuestosPdf: 'presupuestosMarca',
  habilitaDisenoFactura: 'disenoFactura',
  habilitaEvaluadorPrestamos: 'evaluadorPrestamos',
  habilitaGastosFijos: 'gastosFijos',
  habilitaSubidaExtractos: 'subidaExtractos',
  habilitaLecturaIaGastos: 'lecturaIaGastos',
  habilitaDictadoVoz: 'dictadoVoz',
  habilitaAsistenteGrIa: 'asistenteGrIa',
  habilitaModoPc: 'modoPc'
};

export function normalizePlanCode(rawCode, fallback = 'BASICO') {
  const clean = String(rawCode || '')
    .trim()
    .toUpperCase();
  if (clean === 'BASICO' || clean === 'PLUS' || clean === 'ELITE') return clean;
  if (clean.includes('ELITE')) return 'ELITE';
  if (clean.includes('PLUS')) return 'PLUS';
  if (clean.includes('BASIC')) return 'BASICO';
  return fallback;
}

export function formatARSPlan(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return 'A confirmar';
  return `$${n.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}/mes`;
}

function getDefaultPlanByCode(code) {
  const norm = normalizePlanCode(code, 'BASICO');
  return (
    DEFAULT_PLANES_COMPARATIVA.find((p) => p.codigoPlan === norm) ||
    DEFAULT_PLANES_COMPARATIVA[0]
  );
}

function formatCanalesConsultaText(raw, fallback = '') {
  if (Array.isArray(raw)) {
    const clean = raw.map((c) => String(c || '').trim()).filter(Boolean);
    return clean.length > 0 ? clean.join(' · ') : fallback;
  }
  const s = String(raw || '').trim();
  return s || fallback;
}

function parseBooleanFlag(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const clean = val.trim().toUpperCase();
    if (clean === 'SI' || clean === 'SÍ' || clean === 'TRUE' || clean === '1' || clean === 'YES') return true;
    if (clean === 'NO' || clean === 'FALSE' || clean === '0') return false;
  }
  return undefined;
}

/**
 * Resuelve la matriz pública de planes comparativos ordenados por `ordenVisual`.
 */
export function resolvePlanesComparativa(source) {
  const rawList =
    source?.planesComparativa ||
    source?.planInfo?.planesComparativa ||
    source?.cliente?.planesComparativa ||
    source?.cliente?.planInfo?.planesComparativa;

  if (!Array.isArray(rawList) || rawList.length === 0) {
    return DEFAULT_PLANES_COMPARATIVA;
  }

  return [...rawList]
    .map((item) => {
      const base = getDefaultPlanByCode(item?.codigoPlan || item?.codigo);
      const disenoRaw = parseBooleanFlag(
        item?.habilitaDisenoFactura ?? item?.Habilita_Diseno_Factura
      );
      const presupRaw = parseBooleanFlag(
        item?.habilitaPresupuestosPdf ?? item?.Habilita_Presupuestos_PDF
      );
      return {
        ...base,
        ...item,
        codigoPlan: normalizePlanCode(item?.codigoPlan || item?.codigo, base.codigoPlan),
        habilitaDisenoFactura:
          disenoRaw !== undefined
            ? disenoRaw
            : presupRaw !== undefined
              ? presupRaw
              : base.habilitaDisenoFactura,
        honorarioMensualArs:
          Number(item?.honorarioMensualArs ?? item?.honorarioMensual ?? base.honorarioMensualArs) ||
          base.honorarioMensualArs,
        maxUnidadesExplotacion:
          Number(item?.maxUnidadesExplotacion ?? base.maxUnidadesExplotacion) ||
          base.maxUnidadesExplotacion,
        canalesConsulta: formatCanalesConsultaText(item?.canalesConsulta, base.canalesConsulta)
      };
    })
    .filter((p) => p.activo !== false)
    .sort((a, b) => Number(a.ordenVisual || 99) - Number(b.ordenVisual || 99));
}

/**
 * Resuelve el objeto `planConfig` normalizado del usuario actual.
 */
export function resolvePlanConfig(source) {
  const planInfo = source?.planInfo || source?.cliente?.planInfo || (source?.limites ? source : null);
  const rawConfig =
    source?.planConfig ||
    planInfo?.planConfig ||
    source?.cliente?.planConfig ||
    (source?.codigoPlan ? source : null);

  const code = normalizePlanCode(
    rawConfig?.codigoPlan ||
      source?.codigoPlan ||
      source?.planPortal ||
      planInfo?.codigo ||
      source?.Plan_Portal ||
      source?.plan ||
      'BASICO',
    'BASICO'
  );
  const fallback = getDefaultPlanByCode(code);
  const legacyFeatures = planInfo?.features || {};
  const legacyLimites = planInfo?.limites || {};

  const merged = {
    ...fallback,
    ...(rawConfig && typeof rawConfig === 'object' ? rawConfig : {}),
    codigoPlan: code,
    nombreVisible: rawConfig?.nombreVisible || planInfo?.nombre || fallback.nombreVisible,
    honorarioMensualArs:
      Number(
        rawConfig?.honorarioMensualArs ??
          planInfo?.honorarioMensual ??
          source?.honorarioMensual ??
          fallback.honorarioMensualArs
      ) || fallback.honorarioMensualArs,
    honorarioDescripcion:
      source?.honorarioDescripcion ||
      planInfo?.honorarioDescripcion ||
      rawConfig?.honorarioDescripcion ||
      formatARSPlan(
        rawConfig?.honorarioMensualArs ??
          planInfo?.honorarioMensual ??
          source?.honorarioMensual ??
          fallback.honorarioMensualArs
      ),
    maxUnidadesExplotacion:
      Number(
        rawConfig?.maxUnidadesExplotacion ??
          legacyLimites?.maxUnidadesExplotacion ??
          fallback.maxUnidadesExplotacion
      ) || fallback.maxUnidadesExplotacion,
    maxFacturasMes:
      rawConfig?.maxFacturasMes !== undefined
        ? rawConfig.maxFacturasMes
        : legacyLimites?.maxFacturasMes !== undefined
          ? legacyLimites.maxFacturasMes
          : fallback.maxFacturasMes,
    maxGastosMes:
      rawConfig?.maxGastosMes !== undefined
        ? rawConfig.maxGastosMes
        : legacyLimites?.maxGastosMes !== undefined
          ? legacyLimites.maxGastosMes
          : fallback.maxGastosMes,
    maxExtractosMes:
      rawConfig?.maxExtractosMes !== undefined
        ? rawConfig.maxExtractosMes
        : legacyLimites?.maxExtractosMes !== undefined
          ? legacyLimites.maxExtractosMes
          : fallback.maxExtractosMes,
    maxClientesAgenda:
      rawConfig?.maxClientesAgenda !== undefined
        ? rawConfig.maxClientesAgenda
        : legacyLimites?.maxClientesAgenda !== undefined
          ? legacyLimites.maxClientesAgenda
          : fallback.maxClientesAgenda,
    prioridadConsulta: rawConfig?.prioridadConsulta || fallback.prioridadConsulta,
    etiquetaPrioridad: rawConfig?.etiquetaPrioridad || fallback.etiquetaPrioridad,
    slaHorasHabiles: Number(rawConfig?.slaHorasHabiles ?? fallback.slaHorasHabiles) || fallback.slaHorasHabiles,
    canalesConsulta: formatCanalesConsultaText(rawConfig?.canalesConsulta, fallback.canalesConsulta),
    notaServiciosExtra:
      rawConfig?.notaServiciosExtra !== undefined
        ? rawConfig.notaServiciosExtra
        : fallback.notaServiciosExtra
  };

  for (const [cfgKey, legacyKey] of Object.entries(LEGACY_FEATURE_KEY_MAP)) {
    const rawFlag =
      cfgKey === 'habilitaDisenoFactura'
        ? parseBooleanFlag(
            rawConfig?.habilitaDisenoFactura ??
              rawConfig?.Habilita_Diseno_Factura ??
              rawConfig?.permisos?.disenoFactura
          )
        : parseBooleanFlag(rawConfig?.[cfgKey]);
    if (rawFlag !== undefined) {
      merged[cfgKey] = rawFlag;
    } else if (typeof legacyFeatures?.[legacyKey] === 'boolean') {
      merged[cfgKey] = legacyFeatures[legacyKey];
    } else if (
      cfgKey === 'habilitaDisenoFactura' &&
      typeof rawConfig?.habilitaPresupuestosPdf === 'boolean'
    ) {
      // Fallback retrocompatible mientras Config_Planes_Monotributo no tenga la columna Habilita_Diseno_Factura
      merged[cfgKey] = rawConfig.habilitaPresupuestosPdf;
    } else {
      merged[cfgKey] = Boolean(fallback[cfgKey]);
    }
  }

  return merged;
}

/**
 * Verifica dinámicamente si un módulo/funcionalidad está habilitado para el cliente actual.
 */
export function isFeatureEnabled(source, featureKey, { esSesionDemo = false } = {}) {
  if (esSesionDemo) return true;
  if (source && typeof source === 'object' && typeof source[featureKey] === 'boolean') {
    return source[featureKey];
  }
  const cfg = resolvePlanConfig(source);
  return Boolean(cfg?.[featureKey]);
}

/**
 * Busca dinámicamente el primer plan (ordenado por `ordenVisual`) que habilita un módulo dado.
 */
export function findMinPlanForFeature(planesComparativa, featureKey) {
  const lista = resolvePlanesComparativa({ planesComparativa });
  const match = lista.find((plan) => Boolean(plan?.[featureKey]));
  if (match) {
    return {
      codigo: match.codigoPlan,
      nombreVisible: match.nombreVisible,
      label: `Disponible desde ${match.nombreVisible}`
    };
  }
  const elite = lista[lista.length - 1] || getDefaultPlanByCode('ELITE');
  return {
    codigo: elite.codigoPlan,
    nombreVisible: elite.nombreVisible,
    label: `Consultar disponibilidad (${elite.nombreVisible})`
  };
}

export function getMaxUnidadesPlan(source) {
  const cfg = resolvePlanConfig(source);
  return Math.max(1, Number(cfg.maxUnidadesExplotacion || 1));
}
