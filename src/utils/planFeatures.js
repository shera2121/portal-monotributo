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
    descripcionCorta:
      '$15.000 del 1 al 5 · $18.000 lista · Fact. C y NC C ilimitadas, voz, logo propio, Ticket 58/80 mm y Mercado Pago.',
    notaServiciosExtra:
      'Solo App: facturación ilimitada, dictado por voz, marca propia, Ticket 58/80 mm, Caja Rápida, Mercado Pago, Gastos Fijos y Asistente GR IA. Sin OCR de gastos, Semáforo, Constancias, Extractos ni consultas al estudio.',
    maxUnidadesExplotacion: 1,
    maxFacturasMes: null,
    maxGastosMes: 0,
    maxExtractosMes: 0,
    maxClientesAgenda: 20,
    habilitaSimuladorFacturacion: false,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaPresupuestosPdf: true,
    habilitaDisenoFactura: true,
    habilitaMercadoPago: true,
    habilitaEvaluadorPrestamos: false,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: false,
    habilitaLecturaIaGastos: false,
    habilitaDictadoVoz: true,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    habilitaInformeMensual: false,
    habilitaSemaforoTopes: false,
    habilitaConstanciasEstudio: false,
    habilitaAlertasDfe: false,
    habilitaWhatsappContador: false,
    habilitaGestionIntegralDgr: false,
    prioridadConsulta: 'ESTANDAR',
    etiquetaPrioridad: 'Solo App (autogestión sin consultas al estudio)',
    slaHorasHabiles: 48,
    canalesConsulta: '',
    canalesConsultaList: [],
    destacado: 'Solo App · Facturá y cobrá sin topes'
  },
  {
    codigoPlan: 'PLUS',
    nombreVisible: 'Plan Plus',
    activo: true,
    ordenVisual: 2,
    badgeDestacado: 'Más elegido',
    honorarioMensualArs: 45000,
    honorarioDescripcion: '$45.000/mes (1 al 5) · $49.000 lista · Plan Plus',
    descripcionCorta:
      '$45.000 del 1 al 5 · $49.000 lista · Todo Plan Esencial + 60 gastos OCR/mes, Semáforo 12m, Asistente GR, Constancias y WhatsApp.',
    notaServiciosExtra:
      'App Full + Consultas: hasta 60 gastos OCR/mes, Asistente GR IA, Semáforo 12 meses, Constancias y consultas por WhatsApp. Extractos Banco/MP, Alertas DFE y DGR Salta/CM exclusivos Plan Integral.',
    maxUnidadesExplotacion: 2,
    maxFacturasMes: null,
    maxGastosMes: 60,
    maxExtractosMes: 0,
    maxClientesAgenda: 50,
    habilitaSimuladorFacturacion: true,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaPresupuestosPdf: true,
    habilitaDisenoFactura: true,
    habilitaMercadoPago: true,
    habilitaEvaluadorPrestamos: true,
    habilitaGastosFijos: true,
    habilitaSubidaExtractos: false,
    habilitaLecturaIaGastos: true,
    habilitaDictadoVoz: true,
    habilitaAsistenteGrIa: true,
    habilitaModoPc: true,
    habilitaInformeMensual: true,
    habilitaSemaforoTopes: true,
    habilitaConstanciasEstudio: true,
    habilitaAlertasDfe: false,
    habilitaWhatsappContador: true,
    habilitaGestionIntegralDgr: false,
    prioridadConsulta: 'PRIORITARIA',
    etiquetaPrioridad: 'Consultas orientativas · Horario comercial',
    slaHorasHabiles: 24,
    canalesConsulta: 'WhatsApp · Asistente GR',
    canalesConsultaList: ['WhatsApp', 'Asistente GR'],
    destacado: 'App Full + 60 gastos OCR y Semáforo 12m'
  },
  {
    codigoPlan: 'ELITE',
    nombreVisible: 'Plan Integral',
    activo: true,
    ordenVisual: 3,
    badgeDestacado: 'Todo incluido',
    honorarioMensualArs: 0,
    honorarioDescripcion: 'Honorario a medida · Plan Integral',
    descripcionCorta:
      'Honorario a medida · Todo ilimitado: Extractos Banco/MP, Alertas DFE, DGR Salta/IIBB/CM y acompañamiento integral.',
    notaServiciosExtra:
      'Plan Integral Estudio: honorario personalizado. Gastos OCR y extractos ilimitados, buzón DFE, DGR Salta/IIBB/CM, recategorización y seguimiento integral del estudio.',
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
    habilitaInformeMensual: true,
    habilitaSemaforoTopes: true,
    habilitaConstanciasEstudio: true,
    habilitaAlertasDfe: true,
    habilitaWhatsappContador: true,
    habilitaGestionIntegralDgr: true,
    prioridadConsulta: 'PREFERENCIAL',
    etiquetaPrioridad: 'Preferencial · Atención prioritaria en el día',
    slaHorasHabiles: 8,
    canalesConsulta: 'WhatsApp · Asistente GR',
    canalesConsultaList: ['WhatsApp', 'Asistente GR'],
    destacado: 'Gestión completa + DGR Salta + Extractos'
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
  habilitaModoPc: 'Modo PC de escritorio',
  habilitaInformeMensual: 'Informe Mensual',
  habilitaSemaforoTopes: 'Semáforo de Monotributo y alertas de recategorización',
  habilitaConstanciasEstudio: 'Constancias y documentos del estudio (Inscripción / F.184 / F.152)',
  habilitaAlertasDfe: 'Buzón de Alertas ARCA / DFE',
  habilitaWhatsappContador: 'Consultas por WhatsApp con GR Estudio',
  habilitaGestionIntegralDgr: 'Gestión integral DGR Salta / IIBB / Convenio Multilateral'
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
  habilitaModoPc: 'modoPc',
  habilitaInformeMensual: 'informeMensual',
  habilitaSemaforoTopes: 'semaforoTopes',
  habilitaConstanciasEstudio: 'constanciasEstudio',
  habilitaAlertasDfe: 'alertasDfe',
  habilitaWhatsappContador: 'whatsappContador',
  habilitaGestionIntegralDgr: 'gestionIntegralDgr'
};

const SHEET_HEADER_KEY_MAP = {
  habilitaDisenoFactura: ['Habilita_Diseno_Factura', 'disenoFactura'],
  habilitaMercadoPago: ['Habilita_Mercado_Pago', 'mercadoPago'],
  habilitaLecturaIaGastos: ['Habilita_Lectura_IA_Gastos', 'lecturaIaGastos'],
  habilitaSemaforoTopes: ['Habilita_Semaforo_Topes', 'semaforoTopes'],
  habilitaConstanciasEstudio: ['Habilita_Constancias_Estudio', 'constanciasEstudio'],
  habilitaAlertasDfe: ['Habilita_Alertas_DFE', 'alertasDfe'],
  habilitaWhatsappContador: ['Habilita_WhatsApp_Contador', 'whatsappContador', 'reclamoWhatsapp'],
  habilitaGestionIntegralDgr: ['Habilita_Gestion_Integral_DGR', 'gestionIntegralDgr'],
  habilitaInformeMensual: ['Habilita_Informe_Mensual', 'informeMensual']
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
    clean === 'FULL' ||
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

export function parseCanalesConsultaList(raw, fallback = []) {
  if (raw === undefined || raw === null) {
    return Array.isArray(fallback) ? [...fallback] : [];
  }
  if (Array.isArray(raw)) {
    return raw
      .map((c) => String(c || '').trim())
      .filter((c) => {
        const tok = cleanToken(c);
        return Boolean(c) && tok !== 'NINGUNO' && tok !== 'NONE' && tok !== 'SIN_CANALES';
      });
  }
  const s = String(raw).trim();
  if (!s) return Array.isArray(fallback) ? [...fallback] : [];
  const tok = cleanToken(s);
  if (tok === 'NINGUNO' || tok === 'NONE' || tok === 'SIN_CANALES' || s === '-') {
    return [];
  }
  return s
    .split(/[,;|·•]+/)
    .map((c) => String(c || '').trim())
    .filter((c) => {
      const ct = cleanToken(c);
      return Boolean(c) && ct !== 'NINGUNO' && ct !== 'NONE' && ct !== 'SIN_CANALES';
    });
}

function formatCanalesConsultaText(raw, fallback = '') {
  if (raw === undefined || raw === null) return fallback;
  const list = parseCanalesConsultaList(raw, []);
  if (Array.isArray(raw) && raw.length === 0) return '';
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return fallback;
    const tok = cleanToken(s);
    if (tok === 'NINGUNO' || tok === 'NONE' || tok === 'SIN_CANALES' || s === '-') {
      return '';
    }
  }
  return list.join(' · ');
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
      const semaforoRaw = parseBooleanFlag(
        item?.habilitaSemaforoTopes ?? item?.Habilita_Semaforo_Topes ?? item?.semaforoTopes
      );
      const constanciasRaw = parseBooleanFlag(
        item?.habilitaConstanciasEstudio ??
          item?.Habilita_Constancias_Estudio ??
          item?.constanciasEstudio
      );
      const alertasDfeRaw = parseBooleanFlag(
        item?.habilitaAlertasDfe ?? item?.Habilita_Alertas_DFE ?? item?.alertasDfe
      );
      const whatsappRaw = parseBooleanFlag(
        item?.habilitaWhatsappContador ??
          item?.Habilita_WhatsApp_Contador ??
          item?.whatsappContador
      );
      const gestionDgrRaw = parseBooleanFlag(
        item?.habilitaGestionIntegralDgr ??
          item?.Habilita_Gestion_Integral_DGR ??
          item?.gestionIntegralDgr
      );
      const nombreVisibleFinal = normalizeVisiblePlanName(
        item?.nombreVisible || item?.nombre || base.nombreVisible,
        code
      );
      const rawHon = item?.honorarioMensualArs ?? item?.honorarioMensual;
      const canalesList = parseCanalesConsultaList(item?.canalesConsulta, base.canalesConsultaList);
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
        habilitaSemaforoTopes:
          semaforoRaw !== undefined ? semaforoRaw : base.habilitaSemaforoTopes,
        habilitaConstanciasEstudio:
          constanciasRaw !== undefined ? constanciasRaw : base.habilitaConstanciasEstudio,
        habilitaAlertasDfe:
          alertasDfeRaw !== undefined ? alertasDfeRaw : base.habilitaAlertasDfe,
        habilitaWhatsappContador:
          whatsappRaw !== undefined ? whatsappRaw : base.habilitaWhatsappContador,
        habilitaGestionIntegralDgr:
          gestionDgrRaw !== undefined ? gestionDgrRaw : base.habilitaGestionIntegralDgr,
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
        canalesConsultaList: canalesList,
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
  const rawEfectivo =
    source?.planEfectivo ||
    planInfo?.planEfectivo ||
    source?.cliente?.planEfectivo ||
    null;
  const rawConfigBase =
    source?.planConfig ||
    source?.config ||
    planInfo?.planConfig ||
    planInfo?.config ||
    source?.cliente?.planConfig ||
    source?.cliente?.planInfo?.planConfig ||
    source?.cliente?.planInfo?.config ||
    (source?.codigoPlan ? source : null);
  const rawConfig =
    rawConfigBase || rawEfectivo
      ? { ...(rawConfigBase || {}), ...(rawEfectivo || {}) }
      : null;

  const code = normalizePlanCode(
    rawConfig?.codigoPlan ||
      rawConfig?.codigo ||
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
    maxUnidadesExplotacion: (() => {
      const rawMaxU =
        rawConfig?.maxUnidadesExplotacion ?? legacyLimites?.maxUnidadesExplotacion;
      if (rawMaxU !== undefined && rawMaxU !== null && rawMaxU !== '') {
        const n = Number(rawMaxU);
        if (Number.isFinite(n) && n >= 0) return Math.trunc(n);
      }
      return code === 'SIN_PLAN' ? 0 : fallback.maxUnidadesExplotacion;
    })(),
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
    canalesConsultaList: parseCanalesConsultaList(rawConfig?.canalesConsulta, fallback.canalesConsultaList),
    notaServiciosExtra:
      rawConfig?.notaServiciosExtra !== undefined
        ? rawConfig.notaServiciosExtra
        : fallback.notaServiciosExtra
  };

  for (const [cfgKey, legacyKey] of Object.entries(LEGACY_FEATURE_KEY_MAP)) {
    let rawFlag = parseBooleanFlag(rawConfig?.[cfgKey]);
    if (rawFlag === undefined && SHEET_HEADER_KEY_MAP[cfgKey]) {
      for (const aliasKey of SHEET_HEADER_KEY_MAP[cfgKey]) {
        const cand = parseBooleanFlag(rawConfig?.[aliasKey]);
        if (cand !== undefined) {
          rawFlag = cand;
          break;
        }
      }
    }
    if (rawFlag === undefined && cfgKey === 'habilitaDisenoFactura') {
      rawFlag = parseBooleanFlag(rawConfig?.permisos?.disenoFactura);
    }
    const rawPresupFlag =
      cfgKey === 'habilitaDisenoFactura'
        ? parseBooleanFlag(rawConfig?.habilitaPresupuestosPdf ?? rawConfig?.Habilita_Presupuestos_PDF)
        : undefined;
    if (rawFlag !== undefined) {
      merged[cfgKey] = rawFlag;
    } else if (cfgKey === 'habilitaDisenoFactura' && rawPresupFlag !== undefined) {
      merged[cfgKey] = rawPresupFlag;
    } else if (typeof legacyFeatures?.[legacyKey] === 'boolean') {
      merged[cfgKey] = legacyFeatures[legacyKey];
    } else {
      merged[cfgKey] = Boolean(fallback[cfgKey]);
    }
  }

  if (
    source?._pendienteValidacionCore === true ||
    rawConfig?._pendienteValidacionCore === true ||
    planInfo?._pendienteValidacionCore === true ||
    planInfo?.config?._pendienteValidacionCore === true ||
    source?.cliente?._pendienteValidacionCore === true ||
    source?.cliente?.planInfo?._pendienteValidacionCore === true ||
    source?.cliente?.planInfo?.config?._pendienteValidacionCore === true
  ) {
    merged._pendienteValidacionCore = true;
  }

  return merged;
}

export function getFechaArgentinaParts(now = new Date()) {
  const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(dt);
  const year = Number(parts.find((p) => p.type === 'year')?.value || dt.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || dt.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || dt.getUTCDate());
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    year,
    month,
    day,
    isoDate: `${year}-${mm}-${dd}`,
    periodoYm: `${year}-${mm}`
  };
}

export function parseFechaProrrogaIsoAR(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (y >= 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const ar = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (ar) {
    const d = Number(ar[1]);
    const m = Number(ar[2]);
    const y = ar[3].length === 2 ? 2000 + Number(ar[3]) : Number(ar[3]);
    if (y >= 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Regla determinística oficial de mora automática en America/Argentina/Buenos_Aires (UTC-3):
 * - SOLO_LECTURA_DIA_20 = true cuando:
 *   diaDelMesAR >= 20 AND estadoHonorariosNormalizado !== 'PAGADO' (ni exento)
 *   AND NO existe Vencimiento_Plan_Portal con fecha válida >= hoyAR.
 */
export function evaluarMoraAutomaticaAR({
  estadoHonorarios = '',
  vencimientoPlan = '',
  now = new Date()
} = {}) {
  const { day, isoDate, periodoYm } = getFechaArgentinaParts(now);
  const estNorm = String(estadoHonorarios || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

  const pagadoOExento =
    estNorm === 'PAGADO' ||
    estNorm === 'AL DIA' ||
    estNorm.includes('CONFIRM') ||
    estNorm.includes('EXENTO') ||
    estNorm.includes('BONIFICAD');

  if (pagadoOExento) {
    return {
      estado: 'AL_DIA',
      avisoMora: false,
      soloLecturaMora: false,
      diaDelMesAR: day,
      fechaHoyAR: isoDate,
      periodoYm,
      prorrogadoHasta: null,
      motivo: ''
    };
  }

  const vtoIso = parseFechaProrrogaIsoAR(vencimientoPlan);
  if (vtoIso && vtoIso >= isoDate) {
    return {
      estado: 'AL_DIA',
      avisoMora: false,
      soloLecturaMora: false,
      diaDelMesAR: day,
      fechaHoyAR: isoDate,
      periodoYm,
      prorrogadoHasta: vtoIso,
      motivo: ''
    };
  }

  if (day >= 20) {
    return {
      estado: 'SOLO_LECTURA_DIA_20',
      avisoMora: false,
      soloLecturaMora: true,
      diaDelMesAR: day,
      fechaHoyAR: isoDate,
      periodoYm,
      prorrogadoHasta: null,
      motivo:
        'Tu cuenta está en modo solo lectura por honorarios pendientes del mes en curso (día 20). Podés consultar/descargar tu historial y subir tu comprobante de pago para reactivarla.'
    };
  }

  if (day >= 15) {
    return {
      estado: 'AVISO_DIA_15',
      avisoMora: true,
      soloLecturaMora: false,
      diaDelMesAR: day,
      fechaHoyAR: isoDate,
      periodoYm,
      prorrogadoHasta: null,
      motivo:
        'Recordatorio: tenés honorarios pendientes del mes en curso. Regularizá antes del día 20 para evitar el paso automático a modo solo lectura.'
    };
  }

  return {
    estado: 'AL_DIA',
    avisoMora: false,
    soloLecturaMora: false,
    diaDelMesAR: day,
    fechaHoyAR: isoDate,
    periodoYm,
    prorrogadoHasta: null,
    motivo: ''
  };
}

/**
 * Resuelve el estado de mora automática del cliente (`AL_DIA` | `AVISO_DIA_15` | `SOLO_LECTURA_DIA_20`).
 * Combina lo reportado por backend + evaluación determinística fail-closed en hora AR (UTC-3).
 * En Modo Demo siempre devuelve `AL_DIA` sin restricciones.
 */
export function resolveMoraStatus(source, { esSesionDemo = false, now } = {}) {
  if (esSesionDemo) {
    return {
      estado: 'AL_DIA',
      avisoMora: false,
      soloLecturaMora: false,
      motivo: ''
    };
  }
  const moraInfo =
    source?.moraInfo ||
    source?.planInfo?.moraInfo ||
    source?.cliente?.moraInfo ||
    source?.cliente?.planInfo?.moraInfo ||
    null;
  const rawEstado = String(
    moraInfo?.estado ||
      source?.moraEstado ||
      source?.planEfectivo?.moraEstado ||
      source?.planInfo?.moraEstado ||
      source?.cliente?.moraEstado ||
      source?.cliente?.planInfo?.moraEstado ||
      'AL_DIA'
  )
    .trim()
    .toUpperCase();
  const soloLecturaFlag =
    Boolean(
      moraInfo?.soloLecturaMora ||
        source?.soloLecturaMora ||
        source?.planEfectivo?.soloLecturaMora ||
        source?.planInfo?.soloLecturaMora ||
        source?.cliente?.soloLecturaMora ||
        source?.cliente?.planInfo?.soloLecturaMora
    ) || rawEstado === 'SOLO_LECTURA_DIA_20';

  let estado = soloLecturaFlag
    ? 'SOLO_LECTURA_DIA_20'
    : rawEstado === 'AVISO_DIA_15'
      ? 'AVISO_DIA_15'
      : 'AL_DIA';
  let prorrogadoHasta = moraInfo?.prorrogadoHasta || null;

  // Defensa en profundidad fail-closed: si tenemos estadoHonorarios en el payload y el backend
  // no acreditó pago/exención ni prórroga válida >= hoyAR, evaluamos la regla oficial en UTC-3.
  const estadoHonPayload = String(
    source?.cliente?.estadoHonorarios ??
      source?.estadoHonorarios ??
      moraInfo?.estadoHonorariosControl ??
      ''
  ).trim();
  const vtoPlanPayload = String(
    source?.cliente?.vencimientoPlan ??
      source?.vencimientoPlan ??
      moraInfo?.prorrogadoHasta ??
      ''
  ).trim();

  if (
    estado !== 'SOLO_LECTURA_DIA_20' &&
    estadoHonPayload &&
    moraInfo?.pagadoMes !== true &&
    moraInfo?.exentoMes !== true
  ) {
    const evalLocal = evaluarMoraAutomaticaAR({
      estadoHonorarios: estadoHonPayload,
      vencimientoPlan: vtoPlanPayload,
      now: now || new Date()
    });
    if (evalLocal.soloLecturaMora) {
      estado = 'SOLO_LECTURA_DIA_20';
      prorrogadoHasta = null;
    } else if (evalLocal.avisoMora && estado === 'AL_DIA') {
      estado = 'AVISO_DIA_15';
    } else if (evalLocal.prorrogadoHasta && !prorrogadoHasta) {
      prorrogadoHasta = evalLocal.prorrogadoHasta;
    }
  }

  const motivo =
    String(moraInfo?.motivo || moraInfo?.mensaje || '').trim() ||
    (estado === 'SOLO_LECTURA_DIA_20'
      ? 'Tu cuenta está en modo solo lectura por honorarios pendientes del mes en curso (día 20). Podés consultar/descargar tu historial y subir tu comprobante de pago para reactivarla.'
      : estado === 'AVISO_DIA_15'
        ? 'Recordatorio: tenés honorarios pendientes del mes en curso. Regularizá antes del día 20 para evitar el paso automático a modo solo lectura.'
        : '');

  return {
    estado,
    avisoMora: estado === 'AVISO_DIA_15',
    soloLecturaMora: estado === 'SOLO_LECTURA_DIA_20',
    motivo,
    prorrogadoHasta
  };
}

const RESTRICTED_UPGRADE_FEATURES = new Set([
  'habilitaLecturaIaGastos',
  'habilitaSemaforoTopes',
  'habilitaConstanciasEstudio',
  'habilitaSubidaExtractos',
  'habilitaAlertasDfe',
  'habilitaWhatsappContador',
  'habilitaSimuladorFacturacion',
  'habilitaEvaluadorPrestamos',
  'habilitaGestionIntegralDgr'
]);

/**
 * Verifica dinámicamente si un módulo/funcionalidad está habilitado para el cliente actual.
 * Fail-closed en recarga (F5): mientras el snapshot local espera revalidación viva de Core
 * (`_pendienteValidacionCore === true`), nunca destraba momentáneamente módulos pagos/restringidos.
 */
export function isFeatureEnabled(source, featureKey, { esSesionDemo = false } = {}) {
  if (esSesionDemo) return true;
  const pendienteValidacion =
    source?._pendienteValidacionCore === true ||
    source?.planConfig?._pendienteValidacionCore === true ||
    source?.planInfo?._pendienteValidacionCore === true ||
    source?.planInfo?.config?._pendienteValidacionCore === true ||
    source?.cliente?._pendienteValidacionCore === true ||
    source?.cliente?.planInfo?._pendienteValidacionCore === true ||
    source?.cliente?.planInfo?.config?._pendienteValidacionCore === true;
  if (pendienteValidacion && RESTRICTED_UPGRADE_FEATURES.has(featureKey)) {
    return false;
  }
  if (source && typeof source === 'object' && typeof source[featureKey] === 'boolean') {
    return source[featureKey];
  }
  const cfg = resolvePlanConfig(source);
  if (cfg?._pendienteValidacionCore === true && RESTRICTED_UPGRADE_FEATURES.has(featureKey)) {
    return false;
  }
  return Boolean(cfg?.[featureKey]);
}

const PLAN_HIERARCHY_RANK = {
  SIN_PLAN: 0,
  BASICO: 1,
  PLUS: 2,
  ELITE: 3
};

export function getPlanHierarchyRank(planOrCfg) {
  const raw =
    typeof planOrCfg === 'string'
      ? planOrCfg
      : planOrCfg?.codigoPlan ||
        planOrCfg?.codigo ||
        planOrCfg?.plan ||
        planOrCfg?.planPortal ||
        planOrCfg?.Plan_Portal ||
        '';
  const norm = normalizePlanCode(raw, 'SIN_PLAN');
  return PLAN_HIERARCHY_RANK[norm] ?? 0;
}

/**
 * Busca dinámicamente el primer plan (ordenado por `ordenVisual`) que habilita un módulo dado.
 * Si se pasa `currentPlanOrCfg`, valida la jerarquía (`SIN_PLAN < BASICO < PLUS < ELITE`):
 * - JAMÁS sugiere un CTA de downgrade ("Mejorar a Plan Esencial") a un cliente en plan igual o superior.
 * - Si el módulo ya pertenece al plan del cliente pero fue desactivado por override del estudio,
 *   devuelve `esOverrideDesactivado: true` con texto coherente ("Módulo desactivado para tu cuenta").
 */
export function findMinPlanForFeature(
  planesComparativa,
  featureKey,
  currentPlanOrCfg = null
) {
  const lista = resolvePlanesComparativa({ planesComparativa });
  const match = lista.find((plan) => Boolean(plan?.[featureKey]));
  const hasCurrent = Boolean(
    currentPlanOrCfg &&
      (typeof currentPlanOrCfg === 'string'
        ? currentPlanOrCfg.trim()
        : currentPlanOrCfg.codigoPlan ||
          currentPlanOrCfg.codigo ||
          currentPlanOrCfg.plan ||
          currentPlanOrCfg.planPortal ||
          currentPlanOrCfg.Plan_Portal)
  );
  const currentRank = hasCurrent ? getPlanHierarchyRank(currentPlanOrCfg) : -1;

  if (match) {
    const matchRank = getPlanHierarchyRank(match.codigoPlan);
    if (hasCurrent && currentRank >= matchRank) {
      return {
        codigo: null,
        nombreVisible: '',
        label: 'Módulo desactivado para tu cuenta',
        ctaLabel: 'Consultar al estudio',
        esOverrideDesactivado: true,
        puedeMejorarPlan: false,
        motivoDefault:
          'Este módulo está desactivado temporalmente para tu cuenta. Consultá con GR Estudio para rehabilitarlo.'
      };
    }
    return {
      codigo: match.codigoPlan,
      nombreVisible: match.nombreVisible,
      label: `Disponible desde ${match.nombreVisible}`,
      ctaLabel: `Mejorar a ${match.nombreVisible}`,
      esOverrideDesactivado: false,
      puedeMejorarPlan: true,
      motivoDefault: `Disponible desde ${match.nombreVisible}.`
    };
  }

  const elite = lista[lista.length - 1] || getDefaultPlanByCode('ELITE');
  const eliteRank = getPlanHierarchyRank(elite.codigoPlan);
  if (hasCurrent && currentRank >= eliteRank) {
    return {
      codigo: null,
      nombreVisible: '',
      label: 'Módulo desactivado para tu cuenta',
      ctaLabel: 'Consultar al estudio',
      esOverrideDesactivado: true,
      puedeMejorarPlan: false,
      motivoDefault:
        'Este módulo está desactivado temporalmente para tu cuenta. Consultá con GR Estudio para rehabilitarlo.'
    };
  }

  return {
    codigo: elite.codigoPlan,
    nombreVisible: elite.nombreVisible,
    label: `Consultar disponibilidad (${elite.nombreVisible})`,
    ctaLabel: `Consultar ${elite.nombreVisible}`,
    esOverrideDesactivado: false,
    puedeMejorarPlan: true,
    motivoDefault: `Disponible en ${elite.nombreVisible}.`
  };
}

export function getMaxUnidadesPlan(source) {
  const cfg = resolvePlanConfig(source);
  const raw = Number(cfg.maxUnidadesExplotacion);
  if (Number.isFinite(raw) && raw >= 0) return Math.trunc(raw);
  return cfg.codigoPlan === 'SIN_PLAN' ? 0 : 1;
}
