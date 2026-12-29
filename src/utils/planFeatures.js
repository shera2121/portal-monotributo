/**
 * Helpers dinámicos de planes de Monotributo (`BASICO` / `PLUS` / `ELITE`).
 * Consume la configuración viva desde `Config_Planes_Monotributo` (`planConfig` y `planesComparativa`),
 * manteniendo un fallback local seguro cuando la sesión o el endpoint aún no lo envían.
 */

export function normalizeQuotaLimit(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    const s = val.trim();
    if (!s || /ilimit/i.test(s)) return null;
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0) return null;
    return n === 0 ? 0 : Math.trunc(n);
  }
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return n === 0 ? 0 : Math.trunc(n);
}

export const DEFAULT_PLANES_COMPARATIVA = [
  {
    codigoPlan: 'BASICO',
    nombreVisible: 'Plan Esencial',
    activo: true,
    ordenVisual: 1,
    badgeDestacado: '',
    honorarioMensualArs: 15000,
    honorarioDescripcion: '$15.000/mes (1 al 5) · $18.000 lista · Plan Esencial',
    descripcionCorta: '$15.000 del 1 al 5 · $18.000 lista · Facturación mensual esencial y presupuestos.',
    notaServiciosExtra: 'Hasta 30 facturas/mes y presupuestos PDF. Sin conexión automática Mercado Pago ni carga de gastos OCR.',
    maxUnidadesExplotacion: 1,
    maxFacturasMes: 30,
    maxGastosMes: 0,
    maxExtractosMes: 0,
    maxClientesAgenda: 20,
    habilitaSimuladorFacturacion: false,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: false,
    habilitaPresupuestosPdf: true,
    habilitaDisenoFactura: false,
    habilitaMercadoPago: false,
    habilitaEvaluadorPrestamos: false,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: false,
    habilitaLecturaIaGastos: false,
    habilitaDictadoVoz: false,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    prioridadConsulta: 'ESTANDAR',
    etiquetaPrioridad: 'Estándar · 24–48 hs hábiles',
    slaHorasHabiles: 48,
    canalesConsulta: 'WhatsApp · Asistente GR',
    destacado: 'Ideal para arrancar ordenado'
  },
  {
    codigoPlan: 'PLUS',
    nombreVisible: 'Plan Plus',
    activo: true,
    ordenVisual: 2,
    badgeDestacado: 'Más elegido',
    honorarioMensualArs: 45000,
    honorarioDescripcion: '$45.000/mes (1 al 5) · $49.000 lista · Plan Plus',
    descripcionCorta: '$45.000 del 1 al 5 · $49.000 lista · Fact. ilimitadas, Mercado Pago y gastos OCR.',
    notaServiciosExtra: 'Facturación ilimitada, conexión automática Mercado Pago, carga de gastos OCR, presupuestos con marca y simulador.',
    maxUnidadesExplotacion: 2,
    maxFacturasMes: null,
    maxGastosMes: 60,
    maxExtractosMes: 4,
    maxClientesAgenda: 50,
    habilitaSimuladorFacturacion: true,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaPresupuestosPdf: true,
    habilitaDisenoFactura: true,
    habilitaMercadoPago: true,
    habilitaEvaluadorPrestamos: true,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: true,
    habilitaLecturaIaGastos: true,
    habilitaDictadoVoz: true,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    prioridadConsulta: 'PRIORITARIA',
    etiquetaPrioridad: 'Prioritaria · Menos de 24 hs hábiles',
    slaHorasHabiles: 24,
    canalesConsulta: 'WhatsApp · Asistente GR · Email',
    destacado: 'Automatizá tickets con IA y dictado'
  },
  {
    codigoPlan: 'ELITE',
    nombreVisible: 'Plan Integral',
    activo: true,
    ordenVisual: 3,
    badgeDestacado: 'Todo incluido',
    honorarioMensualArs: 0,
    honorarioDescripcion: 'Consultar honorarios · Plan Integral',
    descripcionCorta: 'Consultar honorarios · Fact. ilimitadas, acompañamiento integral del estudio y todos los módulos.',
    notaServiciosExtra: 'Honorario personalizado. Control CCMA prioritario, recategorización semestral, seguimiento IIBB y todos los módulos App GR.',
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
    habilitaMercadoPago: true,
    habilitaEvaluadorPrestamos: true,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: true,
    habilitaLecturaIaGastos: true,
    habilitaDictadoVoz: true,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    prioridadConsulta: 'PREFERENCIAL',
    etiquetaPrioridad: 'Preferencial · Atención prioritaria en el día',
    slaHorasHabiles: 8,
    canalesConsulta: 'WhatsApp · Asistente GR · Email · Llamada',
    destacado: 'Gestión completa con imagen propia'
  }
];

export const FEATURE_LABELS_ES = {
  habilitaSimuladorFacturacion: 'Simulador de facturación y recategorización',
  habilitaCuadernoCaja: 'Cuaderno de Caja Rápida',
  habilitaAgruparVentasDia: 'Agrupar ventas del día en 1 Factura C',
  habilitaPresupuestosPdf: 'Presupuestos PDF con marca',
  habilitaDisenoFactura: 'Diseño de comprobantes con tu logo y colores',
  habilitaMercadoPago: 'Conexión automática con Mercado Pago',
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
  habilitaMercadoPago: 'mercadoPago',
  habilitaEvaluadorPrestamos: 'evaluadorPrestamos',
  habilitaGastosFijos: 'gastosFijos',
  habilitaSubidaExtractos: 'subidaExtractos',
  habilitaLecturaIaGastos: 'lecturaIaGastos',
  habilitaDictadoVoz: 'dictadoVoz',
  habilitaAsistenteGrIa: 'asistenteGrIa',
  habilitaModoPc: 'modoPc'
};

const LEGACY_VISIBLE_PLAN_NAMES = {
  SOLO_APP: 'Plan Esencial',
  PLAN_BASICO: 'Plan Esencial',
  BASICO: 'Plan Esencial',
  PLAN_ESENCIAL: 'Plan Esencial',
  ESENCIAL: 'Plan Esencial',
  APP_FULL_CONSULTAS: 'Plan Plus',
  APP_FULL: 'Plan Plus',
  PLAN_PLUS: 'Plan Plus',
  PLUS: 'Plan Plus',
  PLAN_INTEGRAL_ESTUDIO: 'Plan Integral',
  PLAN_INTEGRAL: 'Plan Integral',
  INTEGRAL: 'Plan Integral',
  PLAN_ELITE: 'Plan Integral',
  ELITE: 'Plan Integral'
};

function cleanToken(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function normalizePlanCode(rawCode, fallback = 'BASICO') {
  const clean = cleanToken(rawCode);
  if (!clean) return fallback;
  if (clean === 'SIN_PLAN' || clean === 'SINPLAN' || clean === 'NO_ACTIVO' || clean === 'NINGUNO') {
    return fallback === 'SIN_PLAN' || rawCode !== undefined ? 'SIN_PLAN' : fallback;
  }
  if (clean === 'PERSONALIZADO') {
    return 'PERSONALIZADO';
  }
  if (clean === 'BASICO' || clean === 'PLUS' || clean === 'ELITE') return clean;
  if (
    clean === 'INTEGRAL' ||
    clean === 'PLAN_INTEGRAL' ||
    clean === 'PLAN_INTEGRAL_ESTUDIO' ||
    clean === 'PLAN_ELITE' ||
    clean.includes('ELITE') ||
    clean.includes('INTEGRAL')
  ) {
    return 'ELITE';
  }
  if (
    clean === 'PLAN_PLUS' ||
    clean === 'APP_FULL' ||
    clean === 'APP_FULL_CONSULTAS' ||
    clean.includes('PLUS') ||
    clean.includes('APP_FULL')
  ) {
    return 'PLUS';
  }
  if (
    clean === 'ESENCIAL' ||
    clean === 'PLAN_ESENCIAL' ||
    clean === 'PLAN_BASICO' ||
    clean === 'SOLO_APP' ||
    clean.includes('BASIC') ||
    clean.includes('ESENCIAL') ||
    clean.includes('SOLO_APP')
  ) {
    return 'BASICO';
  }
  return fallback;
}

export function normalizeVisiblePlanName(rawName, code = 'BASICO') {
  const trimmed = String(rawName || '').trim();
  const base = getDefaultPlanByCode(code);
  if (!trimmed) return base.nombreVisible;
  const tok = cleanToken(trimmed);
  if (LEGACY_VISIBLE_PLAN_NAMES[tok]) {
    return LEGACY_VISIBLE_PLAN_NAMES[tok];
  }
  return trimmed;
}

export function formatARSPlan(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return 'Consultar honorarios';
  return `$${n.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}/mes`;
}

function getDefaultPlanByCode(code) {
  const norm = normalizePlanCode(code, 'BASICO');
  return (
    DEFAULT_PLANES_COMPARATIVA.find((p) => p.codigoPlan === norm) ||
    DEFAULT_PLANES_COMPARATIVA[0]
  );
}

function parseHonorarioMensual(rawVal, fallback) {
  if (rawVal === undefined || rawVal === null || rawVal === '') return fallback;
  const n = Number(rawVal);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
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
      const code = normalizePlanCode(item?.codigoPlan || item?.codigo, base.codigoPlan);
      const disenoRaw = parseBooleanFlag(
        item?.habilitaDisenoFactura ?? item?.Habilita_Diseno_Factura
      );
      const presupRaw = parseBooleanFlag(
        item?.habilitaPresupuestosPdf ?? item?.Habilita_Presupuestos_PDF
      );
      const mercadoPagoRaw = parseBooleanFlag(
        item?.habilitaMercadoPago ?? item?.Habilita_Mercado_Pago ?? item?.mercadoPago
      );
      const lecturaIaRaw = parseBooleanFlag(
        item?.habilitaLecturaIaGastos ??
          item?.Habilita_Lectura_IA_Gastos ??
          item?.lecturaIaGastos
      );
      const nombreVisibleFinal = normalizeVisiblePlanName(
        item?.nombreVisible || item?.nombre || base.nombreVisible,
        code
      );
      const rawHon = item?.honorarioMensualArs ?? item?.honorarioMensual;
      return {
        ...base,
        ...item,
        codigoPlan: code,
        nombreVisible: nombreVisibleFinal,
        habilitaDisenoFactura:
          disenoRaw !== undefined
            ? disenoRaw
            : presupRaw !== undefined
              ? presupRaw
              : base.habilitaDisenoFactura,
        habilitaMercadoPago:
          mercadoPagoRaw !== undefined ? mercadoPagoRaw : base.habilitaMercadoPago,
        habilitaLecturaIaGastos:
          lecturaIaRaw !== undefined ? lecturaIaRaw : base.habilitaLecturaIaGastos,
        honorarioMensualArs: parseHonorarioMensual(rawHon, base.honorarioMensualArs),
        maxFacturasMes:
          item?.maxFacturasMes !== undefined
            ? normalizeQuotaLimit(item.maxFacturasMes)
            : base.maxFacturasMes,
        maxGastosMes:
          item?.maxGastosMes !== undefined
            ? normalizeQuotaLimit(item.maxGastosMes)
            : base.maxGastosMes,
        maxExtractosMes:
          item?.maxExtractosMes !== undefined
            ? normalizeQuotaLimit(item.maxExtractosMes)
            : base.maxExtractosMes,
        maxClientesAgenda:
          item?.maxClientesAgenda !== undefined
            ? normalizeQuotaLimit(item.maxClientesAgenda)
            : base.maxClientesAgenda,
        maxUnidadesExplotacion:
          Number(item?.maxUnidadesExplotacion ?? base.maxUnidadesExplotacion) ||
          base.maxUnidadesExplotacion,
        canalesConsulta: formatCanalesConsultaText(item?.canalesConsulta, base.canalesConsulta),
        bullets: Array.isArray(item?.bullets) && item.bullets.length > 0 ? item.bullets : undefined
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
  const rawHon =
    rawConfig?.honorarioMensualArs ??
    planInfo?.honorarioMensual ??
    source?.honorarioMensual;
  const honorarioResuelto = parseHonorarioMensual(rawHon, fallback.honorarioMensualArs);

  const merged = {
    ...fallback,
    ...(rawConfig && typeof rawConfig === 'object' ? rawConfig : {}),
    codigoPlan: code,
    nombreVisible: normalizeVisiblePlanName(
      rawConfig?.nombreVisible || planInfo?.nombre || fallback.nombreVisible,
      code
    ),
    honorarioMensualArs: honorarioResuelto,
    honorarioDescripcion:
      source?.honorarioDescripcion ||
      planInfo?.honorarioDescripcion ||
      rawConfig?.honorarioDescripcion ||
      formatARSPlan(honorarioResuelto),
    maxUnidadesExplotacion:
      Number(
        rawConfig?.maxUnidadesExplotacion ??
          legacyLimites?.maxUnidadesExplotacion ??
          fallback.maxUnidadesExplotacion
      ) || fallback.maxUnidadesExplotacion,
    maxFacturasMes:
      rawConfig?.maxFacturasMes !== undefined
        ? normalizeQuotaLimit(rawConfig.maxFacturasMes)
        : legacyLimites?.maxFacturasMes !== undefined
          ? normalizeQuotaLimit(legacyLimites.maxFacturasMes)
          : normalizeQuotaLimit(fallback.maxFacturasMes),
    maxGastosMes:
      rawConfig?.maxGastosMes !== undefined
        ? normalizeQuotaLimit(rawConfig.maxGastosMes)
        : legacyLimites?.maxGastosMes !== undefined
          ? normalizeQuotaLimit(legacyLimites.maxGastosMes)
          : normalizeQuotaLimit(fallback.maxGastosMes),
    maxExtractosMes:
      rawConfig?.maxExtractosMes !== undefined
        ? normalizeQuotaLimit(rawConfig.maxExtractosMes)
        : legacyLimites?.maxExtractosMes !== undefined
          ? normalizeQuotaLimit(legacyLimites.maxExtractosMes)
          : normalizeQuotaLimit(fallback.maxExtractosMes),
    maxClientesAgenda:
      rawConfig?.maxClientesAgenda !== undefined
        ? normalizeQuotaLimit(rawConfig.maxClientesAgenda)
        : legacyLimites?.maxClientesAgenda !== undefined
          ? normalizeQuotaLimit(legacyLimites.maxClientesAgenda)
          : normalizeQuotaLimit(fallback.maxClientesAgenda),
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
        : cfgKey === 'habilitaMercadoPago'
          ? parseBooleanFlag(
              rawConfig?.habilitaMercadoPago ??
                rawConfig?.Habilita_Mercado_Pago ??
                rawConfig?.mercadoPago
            )
          : cfgKey === 'habilitaLecturaIaGastos'
            ? parseBooleanFlag(
                rawConfig?.habilitaLecturaIaGastos ??
                  rawConfig?.Habilita_Lectura_IA_Gastos ??
                  rawConfig?.lecturaIaGastos
              )
            : parseBooleanFlag(rawConfig?.[cfgKey]);
    const rawPresupFlag =
      cfgKey === 'habilitaDisenoFactura'
        ? parseBooleanFlag(rawConfig?.habilitaPresupuestosPdf ?? rawConfig?.Habilita_Presupuestos_PDF)
        : undefined;
    if (rawFlag !== undefined) {
      merged[cfgKey] = rawFlag;
    } else if (cfgKey === 'habilitaDisenoFactura' && rawPresupFlag !== undefined) {
      // Fallback retrocompatible mientras Config_Planes_Monotributo no tenga la columna Habilita_Diseno_Factura
      merged[cfgKey] = rawPresupFlag;
    } else if (typeof legacyFeatures?.[legacyKey] === 'boolean') {
      merged[cfgKey] = legacyFeatures[legacyKey];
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
