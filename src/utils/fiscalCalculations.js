import {
  ESCALA_MONOTRIBUTO,
  TOPE_CATEGORIA_K_VIGENTE,
  TOPE_MAXIMO_ANUAL,
  UMBRAL_ALERTA_PREVENTIVA_ART20
} from '../data/escalasMonotributo.js';
import {
  normalizePlanCode,
  normalizeQuotaLimit,
  parseCanalesConsultaList,
  resolveMoraStatus
} from './planFeatures.js';
export {
  normalizePlanCode,
  normalizeQuotaLimit,
  parseCanalesConsultaList,
  resolveMoraStatus
};

export const parseMontoSeguro = (val, fallback = 0) => {
  if (typeof val === 'number') return Number.isNaN(val) ? fallback : val;
  if (!val) return fallback;
  let s = String(val).replace(/[^\d.,-]/g, '').trim();
  if (!s) return fallback;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return Number.isNaN(n) ? fallback : n;
};

export const formatearImporteInputAR = (valorRaw) => {
  if (valorRaw === null || valorRaw === undefined || valorRaw === '') return '';
  if (typeof valorRaw === 'number') {
    if (!Number.isFinite(valorRaw) || valorRaw <= 0) return '';
    const redondeado = Math.round(valorRaw * 100) / 100;
    const [ent, dec] = redondeado.toFixed(2).split('.');
    const entFmt = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    if (dec && dec !== '00') {
      return `${entFmt},${dec.replace(/0+$/, '')}`;
    }
    return entFmt;
  }

  let s = String(valorRaw).replace(/[^\d.,]/g, '');
  if (!s) return '';

  const tieneComa = s.includes(',');
  if (tieneComa) {
    const idx = s.indexOf(',');
    const entRaw = s.slice(0, idx).replace(/\D/g, '');
    const decRaw = s.slice(idx + 1).replace(/\D/g, '').slice(0, 2);
    const entLimpio = entRaw.replace(/^0+(?=\d)/, '') || (entRaw ? '0' : '0');
    const entFmt = entLimpio.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${entFmt},${decRaw}`;
  }

  const soloDigitos = s.replace(/\D/g, '');
  if (!soloDigitos) return '';
  const entLimpio = soloDigitos.replace(/^0+(?=\d)/, '') || '0';
  return entLimpio.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

export const parseImporteInputAR = (valorRaw) => {
  if (typeof valorRaw === 'number') return Number.isFinite(valorRaw) ? valorRaw : 0;
  if (!valorRaw) return 0;
  const s = String(valorRaw).replace(/[^\d.,-]/g, '').trim();
  if (!s) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return Number.isNaN(n) ? 0 : n;
  }
  return parseMontoSeguro(s, 0);
};

export const getMesAnioActualTexto = (fechaRef = new Date()) => {
  try {
    const texto = new Intl.DateTimeFormat('es-AR', {
      month: 'long',
      year: 'numeric'
    }).format(fechaRef);
    const limpio = String(texto || '').replace(/\s+de\s+/i, ' ').trim();
    return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : '';
  } catch {
    return '';
  }
};

export const parseInputSimulador = (valorTexto) => {
  const limpio = String(valorTexto || '').replace(/\D/g, '');
  if (!limpio) return 0;
  const n = parseInt(limpio, 10);
  return Number.isNaN(n) ? 0 : n;
};

export const formatearInputMiles = (num) => {
  const n = Number(num);
  if (!n || Number.isNaN(n) || n <= 0) return '';
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(n));
};

/**
 * Formatea importes en Pesos Argentinos: $ 1.250.000,00
 */
export const formatARS = (valor) => {
  const num = Number(valor);
  const seguro = Number.isNaN(num) ? 0 : num;
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Math.abs(seguro));
  return `${seguro < 0 ? '-' : ''}$ ${formatted}`;
};

export const formatARSSinDecimales = (valor) => {
  const num = Number(valor);
  const seguro = Number.isNaN(num) ? 0 : num;
  const formatted = new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: 0
  }).format(Math.round(Math.abs(seguro)));
  return `${seguro < 0 ? '-' : ''}$ ${formatted}`;
};

/**
 * Limpia y formatea CUIT visualmente como XX-XXXXXXXX-X
 */
export const cleanCUIT = (valor) => String(valor || '').replace(/\D/g, '').slice(0, 11);

export const formatCUIT = (valor) => {
  const digits = cleanCUIT(valor);
  if (digits.length <= 2) return digits;
  if (digits.length <= 10) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10, 11)}`;
};

const MESES_EN_MAP = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12'
};

const REGEX_FECHA_JS_LARGA =
  /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{4})(?:\s+\d{2}:\d{2}:\d{2})?(?:\s+GMT[+-]\d{4})?(?:\s*\([^)]*\))?/gi;

/**
 * Reemplaza fechas largas generadas por Date.toString() de JavaScript / Google Sheets
 * (ej. "Sun Nov 01 2026 00:00:00 GMT-0300 (hora estándar de Argentina)") por "01/11/2026".
 */
export const limpiarFechasLargasEnTexto = (texto) => {
  if (texto === null || texto === undefined) return '';
  const str = String(texto);
  if (!str) return '';
  return str.replace(REGEX_FECHA_JS_LARGA, (_, mesEn, dia, anio) => {
    const mesNum = MESES_EN_MAP[String(mesEn).toLowerCase()] || '01';
    const diaPad = String(dia).padStart(2, '0');
    return `${diaPad}/${mesNum}/${anio}`;
  });
};

export const formatFechaAR = (isoDate) => {
  if (isoDate === null || isoDate === undefined || isoDate === '') return '-';
  const raw = limpiarFechasLargasEnTexto(String(isoDate)).trim();
  if (!raw) return '-';
  // Formato ISO YYYY-MM-DD (o YYYY/MM/DD)
  const matchIso = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (matchIso) return `${matchIso[3]}/${matchIso[2]}/${matchIso[1]}`;
  // Formato ARCA WSFE compacto YYYYMMDD (ej. 20261209 -> 09/12/2026)
  const matchCompacto = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (matchCompacto) return `${matchCompacto[3]}/${matchCompacto[2]}/${matchCompacto[1]}`;
  // Ya está en DD/MM/YYYY
  const matchAr = raw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (matchAr) return `${matchAr[1]}/${matchAr[2]}/${matchAr[3]}`;
  return raw;
};

/**
 * Extrae el vencimiento de CAE aceptando todos los nombres de campo usados por ARCA,
 * el puente Vercel y el historial de planilla.
 */
export const extraerVtoCae = (obj) => {
  if (!obj || typeof obj !== 'object') return '';
  const candidatos = [
    obj.caeVto,
    obj.caeFchVto,
    obj.CAEFchVto,
    obj.vtoCae,
    obj.fechaVtoCae,
    obj.vencimientoCae,
    obj.item?.caeVto,
    obj.item?.caeFchVto,
    obj.item?.CAEFchVto,
    obj.item?.vtoCae,
    obj.item?.fechaVtoCae,
    obj.item?.vencimientoCae
  ];
  for (const c of candidatos) {
    const limpio = String(c ?? '').trim();
    if (limpio && limpio !== '-') return limpio;
  }
  return '';
};

export const getHoyArgentinaISO = (fechaRef = new Date()) => {
  const ref = fechaRef instanceof Date ? fechaRef : new Date(fechaRef);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Salta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(ref);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback UTC-3 fijo
  }
  return new Date(ref.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
};

export const getRangoMesActualArgentina = (fechaRef = new Date()) => {
  const hoyIso = getHoyArgentinaISO(fechaRef);
  const [yStr, mStr] = hoyIso.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const inicio = `${yStr}-${mStr}-01`;
  const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const fin = `${yStr}-${mStr}-${String(ultimoDia).padStart(2, '0')}`;
  return { inicio, fin };
};

export const getHoyISO = () => getHoyArgentinaISO();

export const getPeriodoActual = () => getHoyArgentinaISO().slice(0, 7);

export const getRangoMesActual = () => getRangoMesActualArgentina();

const CATEGORIAS_VALIDAS = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']);

/**
 * Normaliza un texto en minúsculas, sin tildes ni diacríticos y con espacios colapsados.
 */
export const normalizarTextoSinAcentos = (valor = '') =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Determina si la actividad declarada corresponde al régimen de "Venta de cosas muebles"
 * (tope de compras Art. 20 del 80% s/ Cat. K y tabla de cuota de bienes), reconociendo
 * variantes como "Venta de muebles", "Venta de cosas muebles", "Bienes", "Comercio",
 * "Productos", "Mercaderías", etc. (case-insensitive y sin acentos).
 */
export const esActividadVentaCosasMuebles = (actividadRaw = '') => {
  const norm = normalizarTextoSinAcentos(actividadRaw);
  if (!norm) return false;

  // Toda actividad que comience con "Servicios" ("Servicios", "Servicios - Profesional",
  // "Servicios - Locación Inmuebles") aplica topes y límite de compras (40%) de Servicios,
  // sin límite de precio unitario.
  if (/^servicios\b/.test(norm)) {
    return false;
  }

  // Excluir frases explícitas de locación/prestación de servicios aunque incluyan "venta de servicios"
  if (/\b(prestacion|locacion|venta)\s+de\s+servicios?\b/.test(norm)) {
    return false;
  }

  return /\b(cosas?\s+muebles?|venta\s+de\s+muebles?|muebles?|bienes?|comercio|comercial(?:es)?|productos?|mercaderias?|reventa|fabricacion|elaboracion|almacen|kiosco|tienda|indumentaria|ferreteria|panaderia|carniceria|verduleria|mayorista|minorista|ventas?)\b/.test(
    norm
  );
};

export const esActividadServiciosMonotributo = (actividadRaw = '') =>
  !esActividadVentaCosasMuebles(actividadRaw);

/**
 * En facturación ARCA fuerza Concepto = 2 (Servicios) y fechas de período (FchServDesde/FchServHasta)
 * cuando la actividad sea "Servicios - Locación Inmuebles" o "Servicios - Profesional".
 */
export const esActividadForzarServiciosArca = (actividadRaw = '') => {
  const norm = normalizarTextoSinAcentos(actividadRaw);
  if (!norm) return false;
  if (/^servicios\s*-\s*(locacion|profesional)/.test(norm)) return true;
  if (
    norm.startsWith('servicios') &&
    (norm.includes('locacion') || norm.includes('inmueble') || norm.includes('profesional'))
  ) {
    return true;
  }
  return false;
};

export const normalizarAplicaIibbUnificado = (valorRaw = 'SI') => {
  const norm = normalizarTextoSinAcentos(valorRaw).toUpperCase();
  if (!norm) return 'SI';
  if (
    norm === 'NO' ||
    norm === 'N' ||
    norm === 'FALSE' ||
    norm === '0' ||
    norm.includes('EXENTO') ||
    norm.includes('CONVENIO')
  ) {
    return 'NO';
  }
  return 'SI';
};

export const normalizarCondicionPrevisionalFiscal = (valorRaw = 'General') => {
  const norm = normalizarTextoSinAcentos(valorRaw);
  if (!norm || norm === 'general') return 'General';

  const esLocacion = norm.includes('locacion') || norm.includes('alquiler') || norm.includes('inmueble');
  const esHasta2 = norm.includes('hasta 2') || norm.includes('2 inm') || norm.includes('27.737') || norm.includes('27737');
  const es3Inm = norm.includes('3 inm') || norm.includes('tres inm');
  const esJub24241 = norm.includes('24.241') || norm.includes('24241');
  const esJubAnterior = norm.includes('jubilado') && norm.includes('anterior');
  const esRelDep = norm.includes('dependencia');
  const esProfCaja = (norm.includes('profesional') && norm.includes('caja')) || norm.includes('caja provincial');
  const esExentoPrev =
    norm.includes('exento previsional') ||
    norm.includes('exento prev') ||
    esJubAnterior ||
    esRelDep ||
    esProfCaja;

  if (esLocacion && esHasta2) {
    if (esJub24241 || (norm.includes('jubilado') && !esJubAnterior)) {
      return 'Locación (Hasta 2 Inm.) + Jubilado 24.241';
    }
    if (esExentoPrev) {
      return 'Locación (Hasta 2 Inm.) + Exento Previsional';
    }
    return 'Locación (Hasta 2 Inmuebles)';
  }
  if (esLocacion && es3Inm) return 'Locación (3 Inmuebles)';
  if (esJub24241) return 'Jubilado Ley 24.241';
  if (esJubAnterior) return 'Jubilado Ley Anterior';
  if (esRelDep) return 'Relación de Dependencia';
  if (esProfCaja) return 'Profesional (Caja Provincial)';
  return 'General';
};

/**
 * Calcula el desglose oficial y total de cuota mensual según:
 * - Categoría (A..K)
 * - Actividad (Servicios* vs Cosas Muebles)
 * - Columna V (condicionPrevisionalFiscal)
 * - Columna W (aplicaIibbUnificado: "SI" / "NO")
 * Usa primero tablaCategoriasDesglose (leída en vivo de Tabla Categorías ARCA!A2:R12) si está disponible.
 */
export function calcularCuotaPersonalizada(catRaw = 'A', opciones = {}) {
  const cat = String(catRaw || 'A').trim().toUpperCase().replace(/[^A-K]/g, '').slice(0, 1) || 'A';
  const tablaLive = Array.isArray(opciones.tablaCategoriasDesglose) && opciones.tablaCategoriasDesglose.length > 0
    ? opciones.tablaCategoriasDesglose
    : null;

  const filaLive = tablaLive
    ? tablaLive.find((r) => String(r.categoria || r.cat || '').trim().toUpperCase() === cat)
    : null;
  const filaCatALive = tablaLive
    ? tablaLive.find((r) => String(r.categoria || r.cat || '').trim().toUpperCase() === 'A')
    : null;
  const filaFb = ESCALA_MONOTRIBUTO.find((e) => e.cat === cat) || ESCALA_MONOTRIBUTO[0];

  const impuestoServicios = parseMontoSeguro(filaLive?.impuestoServicios, filaFb.impuestoServicios);
  const impuestoMuebles = parseMontoSeguro(filaLive?.impuestoMuebles, filaFb.impuestoMuebles);
  const sipaBase = parseMontoSeguro(filaLive?.sipa, filaFb.sipa);
  const sipaCatA = parseMontoSeguro(filaCatALive?.sipa, ESCALA_MONOTRIBUTO[0].sipa);
  const obraSocialBase = parseMontoSeguro(filaLive?.obraSocial, filaFb.obraSocial);
  const iibbBase = filaLive && filaLive.iibb !== undefined
    ? parseMontoSeguro(filaLive.iibb, filaFb.iibb)
    : filaFb.iibb;

  const actividadStr = String(opciones.actividad || '');
  const esVentaBienes =
    opciones.esVentaBienes !== undefined
      ? Boolean(opciones.esVentaBienes)
      : esActividadVentaCosasMuebles(actividadStr);
  const condicion = normalizarCondicionPrevisionalFiscal(opciones.condicionPrevisionalFiscal);
  const aplicaIibbUnificado = normalizarAplicaIibbUnificado(opciones.aplicaIibbUnificado);
  const aplicaIibb = aplicaIibbUnificado === 'SI';

  let impuesto = esVentaBienes ? impuestoMuebles : impuestoServicios;
  let sipa = sipaBase;
  let obraSocial = obraSocialBase;
  const iibb = aplicaIibb ? iibbBase : 0;
  const exencionesActivas = [];

  if (condicion === 'Jubilado Ley 24.241') {
    sipa = sipaCatA;
    obraSocial = 0;
    exencionesActivas.push('SIPA reducido Cat. A (Jubilado Ley 24.241)');
    exencionesActivas.push('Exento Obra Social ($0)');
  } else if (
    condicion === 'Jubilado Ley Anterior' ||
    condicion === 'Relación de Dependencia' ||
    condicion === 'Profesional (Caja Provincial)'
  ) {
    sipa = 0;
    obraSocial = 0;
    exencionesActivas.push('Exento Aporte SIPA ($0)');
    exencionesActivas.push('Exento Obra Social ($0)');
  } else if (condicion === 'Locación (Hasta 2 Inmuebles)') {
    impuesto = 0;
    exencionesActivas.push('Exento Impuesto Integrado (Ley 27.737 - Hasta 2 inmuebles)');
  } else if (condicion === 'Locación (Hasta 2 Inm.) + Jubilado 24.241') {
    impuesto = 0;
    sipa = sipaCatA;
    obraSocial = 0;
    exencionesActivas.push('Exento Impuesto Integrado (Ley 27.737)');
    exencionesActivas.push('SIPA reducido Cat. A (Jubilado Ley 24.241)');
    exencionesActivas.push('Exento Obra Social ($0)');
  } else if (condicion === 'Locación (Hasta 2 Inm.) + Exento Previsional') {
    impuesto = 0;
    sipa = 0;
    obraSocial = 0;
    exencionesActivas.push('Exento Impuesto Integrado (Ley 27.737)');
    exencionesActivas.push('Exento Aporte SIPA ($0)');
    exencionesActivas.push('Exento Obra Social ($0)');
  } else if (condicion === 'Locación (3 Inmuebles)') {
    impuesto = impuestoServicios;
    sipa = sipaBase;
    obraSocial = obraSocialBase;
  }

  if (!aplicaIibb) {
    exencionesActivas.push('Sin IIBB Unificado ($0)');
  }

  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const impuestoR = r2(impuesto);
  const sipaR = r2(sipa);
  const obraSocialR = r2(obraSocial);
  const iibbR = r2(iibb);
  const total = r2(impuestoR + sipaR + obraSocialR + iibbR);

  return {
    cat,
    condicionPrevisionalFiscal: condicion,
    aplicaIibbUnificado,
    cuotaDesglose: {
      impuesto: impuestoR,
      sipa: sipaR,
      obraSocial: obraSocialR,
      iibb: iibbR,
      total
    },
    exencionesActivas,
    esExentoTotal: total <= 0
  };
}

/**
 * Extrae la letra válida de categoría de Monotributo (A..K) sin usar ningún fallback 'C'.
 * Soporta formatos "A", "a", "Cat. A", "Categoría A" y variantes de nombres de propiedad.
 */
export const extraerCategoriaMonotributo = (raw = {}) => {
  if (!raw || typeof raw !== 'object') return '';
  const candidatos = [
    raw.Categoria_Actual,
    raw.categoriaActual,
    raw.categoria_actual,
    raw['Categoría Actual'],
    raw['Categoria Actual'],
    raw['Categoría'],
    raw.Categoria,
    raw.categoria,
    raw.cat,
    raw.Cat
  ];

  for (const cand of candidatos) {
    const str = String(cand ?? '').trim();
    if (!str || str.startsWith('#') || /^s\/d$/i.test(str)) continue;
    const sinPrefijo = str
      .replace(/categor[ií]a/gi, ' ')
      .replace(/\bcat\.?\b/gi, ' ')
      .trim()
      .toUpperCase();
    if (CATEGORIAS_VALIDAS.has(sinPrefijo)) return sinPrefijo;
    const match = sinPrefijo.match(/\b([A-K])\b/);
    if (match && CATEGORIAS_VALIDAS.has(match[1])) return match[1];
  }
  return '';
};

/**
 * Extrae la actividad declarada del cliente desde cualquiera de las variantes de campo
 * de Google Sheets / Apps Script sin forzar "Servicios" cuando viene informada otra clave.
 */
export const extraerActividadCliente = (raw = {}) => {
  if (!raw || typeof raw !== 'object') return '';
  const candidatos = [
    raw.Actividad,
    raw.actividad,
    raw.tipoActividad,
    raw.tipo_actividad,
    raw.Tipo_Actividad,
    raw['Tipo de Actividad'],
    raw['Tipo Actividad'],
    raw['Actividad (Servicios / Cosas Muebles)'],
    raw['Actividad (Servicios / Venta)'],
    raw.actividadPrincipal,
    raw.Actividad_Principal,
    raw.Rubro,
    raw.rubro
  ];

  for (const cand of candidatos) {
    const limpio = String(cand ?? '').trim();
    if (limpio && !limpio.startsWith('#') && !/^s\/d$/i.test(limpio)) {
      return limpio;
    }
  }
  if (raw.esVentaBienes === true) return 'Venta de cosas muebles';
  return '';
};

export const PLANES_CONFIG_DEFAULT = {
  BASICO: {
    codigo: 'BASICO',
    nombre: 'Plan Esencial',
    limites: { maxFacturasMes: 30, maxGastosMes: 0, maxExtractosMes: 0, maxClientesAgenda: 20 },
    features: {
      dictadoVoz: false,
      presupuestosMarca: true,
      disenoFactura: false,
      mercadoPago: false,
      simulador: false,
      reclamoWhatsapp: false,
      lecturaIaGastos: false
    }
  },
  PLUS: {
    codigo: 'PLUS',
    nombre: 'Plan Plus',
    limites: { maxFacturasMes: null, maxGastosMes: 60, maxExtractosMes: 4, maxClientesAgenda: 50 },
    features: {
      dictadoVoz: true,
      presupuestosMarca: true,
      disenoFactura: true,
      mercadoPago: true,
      simulador: true,
      reclamoWhatsapp: true,
      lecturaIaGastos: true
    }
  },
  ELITE: {
    codigo: 'ELITE',
    nombre: 'Plan Integral',
    limites: { maxFacturasMes: null, maxGastosMes: null, maxExtractosMes: null, maxClientesAgenda: null },
    features: {
      dictadoVoz: true,
      presupuestosMarca: true,
      disenoFactura: true,
      mercadoPago: true,
      simulador: true,
      reclamoWhatsapp: true,
      lecturaIaGastos: true
    }
  }
};

export const PLANES_ACTIVOS_VALIDOS = new Set(['BASICO', 'PLUS', 'ELITE']);

export function extraerCodigoPlanRaw(rawPlanInfo = null, rawCliente = {}, rawRoot = null) {
  const candidatos = [
    rawPlanInfo?.codigo,
    rawPlanInfo?.plan,
    rawCliente?.planPortal,
    rawCliente?.Plan_Portal,
    rawCliente?.plan_portal,
    rawCliente?.['Plan Portal'],
    rawCliente?.['Plan_Portal'],
    rawCliente?.plan,
    rawCliente?.Plan,
    rawCliente?.Plan_App,
    rawCliente?.planApp,
    rawRoot?.planPortal,
    rawRoot?.Plan_Portal,
    rawRoot?.plan_portal,
    rawRoot?.['Plan Portal'],
    rawRoot?.plan,
    rawRoot?.Plan,
    rawRoot?.planInfo?.codigo,
    rawRoot?.planInfo?.plan
  ];

  for (const cand of candidatos) {
    if (cand === undefined || cand === null) continue;
    const texto = String(cand).trim();
    if (texto) return texto;
  }
  return '';
}

export function normalizarCodigoPlanStrict(valorRaw = '') {
  const limpio = String(valorRaw || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^PLAN_+/, '');

  if (!limpio || limpio === 'S_D' || limpio === 'NONE' || limpio === 'NINGUNO' || limpio === 'NULL') {
    return 'SIN_PLAN';
  }
  if (limpio === 'SIN_PLAN' || limpio === 'SINPLAN' || limpio === 'NO_ACTIVO') {
    return 'SIN_PLAN';
  }
  if (
    limpio === 'INACTIVO' ||
    limpio === 'CUENTA_INACTIVA' ||
    limpio === 'PLAN_INACTIVO' ||
    limpio === 'DESACTIVADO' ||
    limpio === 'VENCIDO'
  ) {
    return 'INACTIVO';
  }
  if (limpio === 'PERSONALIZADO') return 'PERSONALIZADO';
  if (
    limpio === 'ELITE' ||
    limpio.startsWith('ELITE_') ||
    limpio === 'INTEGRAL' ||
    limpio.startsWith('INTEGRAL_') ||
    limpio.includes('INTEGRAL')
  ) {
    return 'ELITE';
  }
  if (
    limpio === 'PLUS' ||
    limpio.startsWith('PLUS_') ||
    limpio === 'APP_FULL' ||
    limpio.startsWith('APP_FULL_') ||
    limpio.includes('APP_FULL')
  ) {
    return 'PLUS';
  }
  if (
    limpio === 'BASICO' ||
    limpio.startsWith('BASICO_') ||
    limpio === 'ESENCIAL' ||
    limpio.startsWith('ESENCIAL_') ||
    limpio === 'SOLO_APP' ||
    limpio.startsWith('SOLO_APP_')
  ) {
    return 'BASICO';
  }
  return limpio;
}

export function normalizarPlanInfo(rawPlanInfo = null, rawCliente = {}) {
  const valorRaw = extraerCodigoPlanRaw(rawPlanInfo, rawCliente);
  const codigoStrict = normalizarCodigoPlanStrict(valorRaw);
  const estadoCuenta =
    String(
      rawPlanInfo?.estadoCuenta ||
        rawCliente?.estadoPlan ||
        rawCliente?.Estado_Plan ||
        rawCliente?.Estado ||
        rawCliente?.estado ||
        'Activo'
    ).trim() || 'Activo';
  const estadoPlanNorm = normalizarCodigoPlanStrict(estadoCuenta);

  const planHabilitado =
    PLANES_ACTIVOS_VALIDOS.has(codigoStrict) &&
    estadoPlanNorm !== 'INACTIVO' &&
    estadoPlanNorm !== 'SIN_PLAN';

  const codigo = PLANES_ACTIVOS_VALIDOS.has(codigoStrict) ? codigoStrict : 'BASICO';
  const base = PLANES_CONFIG_DEFAULT[codigo];

  const limSrc = rawPlanInfo?.limites || {};
  const usoSrc = rawPlanInfo?.usoActual || {};
  const featSrc = rawPlanInfo?.features || {};
  const planConfigRaw =
    rawPlanInfo?.planConfig && typeof rawPlanInfo.planConfig === 'object'
      ? rawPlanInfo.planConfig
      : rawCliente?.planConfig && typeof rawCliente.planConfig === 'object'
        ? rawCliente.planConfig
        : null;
  const planesComparativaRaw = Array.isArray(rawPlanInfo?.planesComparativa)
    ? rawPlanInfo.planesComparativa
    : Array.isArray(rawCliente?.planesComparativa)
      ? rawCliente.planesComparativa
      : null;
  const honorarioOrigen =
    String(rawPlanInfo?.honorarioOrigen ?? rawCliente?.honorarioOrigen ?? 'PLAN_MONO').trim() ||
    'PLAN_MONO';
  const honorarioDescripcion = String(
    rawPlanInfo?.honorarioDescripcion ?? rawCliente?.honorarioDescripcion ?? ''
  ).trim();

  const moraInfoRaw =
    rawPlanInfo?.moraInfo && typeof rawPlanInfo.moraInfo === 'object'
      ? rawPlanInfo.moraInfo
      : rawCliente?.moraInfo && typeof rawCliente.moraInfo === 'object'
        ? rawCliente.moraInfo
        : null;
  const moraEstadoRaw =
    String(
      rawPlanInfo?.moraEstado ??
        moraInfoRaw?.estado ??
        rawCliente?.moraEstado ??
        rawCliente?.planEfectivo?.moraEstado ??
        ''
    )
      .trim()
      .toUpperCase() || null;
  const soloLecturaMoraRaw = Boolean(
    rawPlanInfo?.soloLecturaMora ||
      moraInfoRaw?.soloLecturaMora ||
      rawCliente?.soloLecturaMora ||
      rawCliente?.planEfectivo?.soloLecturaMora ||
      moraEstadoRaw === 'SOLO_LECTURA_DIA_20'
  );

  return {
    codigo: planHabilitado ? codigo : codigoStrict === 'INACTIVO' || estadoPlanNorm === 'INACTIVO' ? 'INACTIVO' : 'SIN_PLAN',
    codigoOperativo: codigo,
    planHabilitado,
    nombre: planHabilitado
      ? String(rawPlanInfo?.nombre || base.nombre)
      : codigoStrict === 'INACTIVO' || estadoPlanNorm === 'INACTIVO'
        ? 'Plan Inactivo'
        : 'Sin plan habilitado',
    estadoCuenta,
    honorarioOrigen,
    honorarioDescripcion,
    planConfig: planConfigRaw,
    planesComparativa: planesComparativaRaw,
    moraInfo: moraInfoRaw,
    moraEstado: moraEstadoRaw || (soloLecturaMoraRaw ? 'SOLO_LECTURA_DIA_20' : 'AL_DIA'),
    soloLecturaMora: soloLecturaMoraRaw,
    limites: {
      maxFacturasMes:
        limSrc.maxFacturasMes !== undefined
          ? normalizeQuotaLimit(limSrc.maxFacturasMes)
          : planConfigRaw?.maxFacturasMes !== undefined
            ? normalizeQuotaLimit(planConfigRaw.maxFacturasMes)
            : normalizeQuotaLimit(base.limites.maxFacturasMes),
      maxGastosMes:
        limSrc.maxGastosMes !== undefined
          ? normalizeQuotaLimit(limSrc.maxGastosMes)
          : planConfigRaw?.maxGastosMes !== undefined
            ? normalizeQuotaLimit(planConfigRaw.maxGastosMes)
            : normalizeQuotaLimit(base.limites.maxGastosMes),
      maxExtractosMes:
        limSrc.maxExtractosMes !== undefined
          ? normalizeQuotaLimit(limSrc.maxExtractosMes)
          : planConfigRaw?.maxExtractosMes !== undefined
            ? normalizeQuotaLimit(planConfigRaw.maxExtractosMes)
            : normalizeQuotaLimit(base.limites.maxExtractosMes),
      maxClientesAgenda:
        limSrc.maxClientesAgenda !== undefined
          ? normalizeQuotaLimit(limSrc.maxClientesAgenda)
          : planConfigRaw?.maxClientesAgenda !== undefined
            ? normalizeQuotaLimit(planConfigRaw.maxClientesAgenda)
            : normalizeQuotaLimit(base.limites.maxClientesAgenda)
    },
    usoActual: {
      periodo: String(usoSrc.periodo || getPeriodoActual()),
      facturasMes: Number(usoSrc.facturasMes) || 0,
      gastosMes: Number(usoSrc.gastosMes) || 0
    },
    features: {
      dictadoVoz:
        featSrc.dictadoVoz !== undefined
          ? Boolean(featSrc.dictadoVoz)
          : typeof planConfigRaw?.habilitaDictadoVoz === 'boolean'
            ? planConfigRaw.habilitaDictadoVoz
            : base.features.dictadoVoz,
      presupuestosMarca:
        featSrc.presupuestosMarca !== undefined
          ? Boolean(featSrc.presupuestosMarca)
          : typeof planConfigRaw?.habilitaPresupuestosPdf === 'boolean'
            ? planConfigRaw.habilitaPresupuestosPdf
            : base.features.presupuestosMarca,
      disenoFactura:
        featSrc.disenoFactura !== undefined
          ? Boolean(featSrc.disenoFactura)
          : typeof planConfigRaw?.habilitaDisenoFactura === 'boolean'
            ? planConfigRaw.habilitaDisenoFactura
            : typeof planConfigRaw?.habilitaPresupuestosPdf === 'boolean'
              ? planConfigRaw.habilitaPresupuestosPdf
              : base.features.disenoFactura,
      mercadoPago:
        featSrc.mercadoPago !== undefined
          ? Boolean(featSrc.mercadoPago)
          : typeof planConfigRaw?.habilitaMercadoPago === 'boolean'
            ? planConfigRaw.habilitaMercadoPago
            : base.features.mercadoPago,
      simulador:
        featSrc.simulador !== undefined
          ? Boolean(featSrc.simulador)
          : typeof planConfigRaw?.habilitaSimuladorFacturacion === 'boolean'
            ? planConfigRaw.habilitaSimuladorFacturacion
            : base.features.simulador,
      reclamoWhatsapp:
        featSrc.reclamoWhatsapp !== undefined
          ? Boolean(featSrc.reclamoWhatsapp)
          : typeof planConfigRaw?.reclamoWhatsapp === 'boolean'
            ? planConfigRaw.reclamoWhatsapp
            : base.features.reclamoWhatsapp,
      lecturaIaGastos:
        featSrc.lecturaIaGastos !== undefined
          ? Boolean(featSrc.lecturaIaGastos)
          : typeof planConfigRaw?.habilitaLecturaIaGastos === 'boolean'
            ? planConfigRaw.habilitaLecturaIaGastos
            : typeof planConfigRaw?.lecturaIaGastos === 'boolean'
              ? planConfigRaw.lecturaIaGastos
              : base.features.lecturaIaGastos
    }
  };
}

/**
 * Reconcilia el importe total de cuota con el desglose oficial (Impuesto + SIPA + Obra Social + IIBB)
 * según `aplicaIibbUnificado` ('SI' | 'NO'), evitando contradicciones cuando un origen
 * informa la cuota sin sumar el componente IIBB Unificado.
 */
export function reconciliarCuotaYDesglose({
  cuotaDesgloseRaw = null,
  importeCuotaRaw = 0,
  aplicaIibbUnificado = 'SI',
  calcPerfil = null
} = {}) {
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const aplicaIibb = normalizarAplicaIibbUnificado(aplicaIibbUnificado) === 'SI';
  const base = calcPerfil?.cuotaDesglose || {
    impuesto: 0,
    sipa: 0,
    obraSocial: 0,
    iibb: 0,
    total: 0
  };
  const src = cuotaDesgloseRaw && typeof cuotaDesgloseRaw === 'object' ? cuotaDesgloseRaw : null;

  const impuesto = r2(src ? parseMontoSeguro(src.impuesto, base.impuesto) : base.impuesto);
  const sipa = r2(src ? parseMontoSeguro(src.sipa, base.sipa) : base.sipa);
  const obraSocial = r2(src ? parseMontoSeguro(src.obraSocial, base.obraSocial) : base.obraSocial);
  const iibb = aplicaIibb
    ? r2(src ? parseMontoSeguro(src.iibb, base.iibb) : base.iibb)
    : 0;

  const sumaSinIibb = r2(impuesto + sipa + obraSocial);
  const sumaConIibb = r2(sumaSinIibb + iibb);
  const cuotaNum = r2(parseMontoSeguro(importeCuotaRaw, 0));

  let importeCuotaFinal = 0;
  if (sumaConIibb <= 0) {
    importeCuotaFinal = 0;
  } else if (aplicaIibb && iibb > 0) {
    if (cuotaNum > 0 && Math.abs(cuotaNum - sumaConIibb) <= 1) {
      importeCuotaFinal = cuotaNum;
    } else if (cuotaNum > 0 && Math.abs(cuotaNum - sumaSinIibb) <= 1) {
      importeCuotaFinal = r2(cuotaNum + iibb);
    } else {
      importeCuotaFinal = sumaConIibb;
    }
  } else if (cuotaNum > 0 && Math.abs(cuotaNum - sumaSinIibb) <= 1) {
    importeCuotaFinal = cuotaNum;
  } else {
    importeCuotaFinal = sumaSinIibb;
  }

  return {
    cuotaDesglose: {
      impuesto,
      sipa,
      obraSocial,
      iibb,
      total: sumaConIibb
    },
    importeCuotaFinal,
    esExentoCuota: sumaConIibb <= 0
  };
}

export const normalizarCliente = (raw = {}, index = 0) => {
  const catExtraida = extraerCategoriaMonotributo(raw);
  const cat = catExtraida || 'A';

  const escalaObj = ESCALA_MONOTRIBUTO.find((e) => e.cat === cat) || ESCALA_MONOTRIBUTO[0];
  const actividadExtraida = extraerActividadCliente(raw);
  const esServiciosExplicito = actividadExtraida && /^servicios\b/.test(normalizarTextoSinAcentos(actividadExtraida));
  const esBienes = esServiciosExplicito
    ? false
    : Boolean(raw.esVentaBienes) || esActividadVentaCosasMuebles(actividadExtraida);
  const tipoActividadMonotributo = esBienes ? 'Venta de cosas muebles' : 'Servicios';
  const actividadStr = actividadExtraida || tipoActividadMonotributo;

  const condicionPrevisionalFiscal = normalizarCondicionPrevisionalFiscal(
    raw.condicionPrevisionalFiscal ??
      raw.Condicion_Previsional_Fiscal ??
      raw['Condición Previsional / Fiscal'] ??
      'General'
  );
  const aplicaIibbUnificado = normalizarAplicaIibbUnificado(
    raw.aplicaIibbUnificado ??
      raw.Aplica_IIBB_Unificado ??
      raw['Aplica IIBB Unificado'] ??
      'SI'
  );
  const tablaCategoriasDesglose = Array.isArray(raw.tablaCategoriasDesglose)
    ? raw.tablaCategoriasDesglose
    : null;

  const calcPerfil = calcularCuotaPersonalizada(cat, {
    actividad: actividadStr,
    esVentaBienes: esBienes,
    condicionPrevisionalFiscal,
    aplicaIibbUnificado,
    tablaCategoriasDesglose
  });

  const cuotaRaw = parseMontoSeguro(
    raw.Importe_Cuota ??
      raw.cuotaMensual ??
      raw.cuota ??
      raw['Importe Cuota'] ??
      raw['Importe Cuota Mes'] ??
      raw['Importe Cuota Mensual ($)'],
    0
  );
  const reconciliada = reconciliarCuotaYDesglose({
    cuotaDesgloseRaw: raw.cuotaDesglose,
    importeCuotaRaw: cuotaRaw,
    aplicaIibbUnificado,
    calcPerfil
  });
  const cuotaDesgloseRaw = reconciliada.cuotaDesglose;
  const exencionesActivas = Array.isArray(raw.exencionesActivas)
    ? raw.exencionesActivas
    : calcPerfil.exencionesActivas;
  const esExentoCuota = reconciliada.esExentoCuota;

  const topeRaw = parseMontoSeguro(
    raw.Tope_Categoria_Actual ??
      raw.topeCategoria ??
      raw.tope_categoria ??
      raw['Tope Anual Proyectado c/ IPC ($)'],
    0
  );
  const importeCuotaFinal = reconciliada.importeCuotaFinal;
  const limiteComprasRaw = parseMontoSeguro(
    raw.Limite_Compras_Art20_CatK ||
      raw['Límite Anual Compras 40% / 80% s/ Cat. K ($)'] ||
      raw['Límite Anual Compras 40% / 80% ($)'],
    0
  );

  const diaVenc = parseMontoSeguro(
    raw.Dia_Vencimiento || raw['Día Vencimiento'] || raw['Vencimiento (Día)'],
    20
  );

  const hoy = new Date();
  const fechaVencDefault = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(
    Math.min(28, Math.max(1, Math.round(diaVenc)))
  ).padStart(2, '0')}`;

  const modalidadArcaRaw = String(
    raw.Modalidad_ARCA ||
      raw.modalidad_arca ||
      raw.modalidadArca ||
      raw['Modalidad ARCA'] ||
      raw.Modalidad ||
      raw.modalidad ||
      raw.Modo_Facturacion ||
      raw.modoFacturacion ||
      raw['Modo Facturación'] ||
      raw['Modo Facturacion'] ||
      'MANUAL_WEB'
  ).trim();

  const arcaModoRaw = String(
    raw.arcaModo || raw.ARCA_MODO || raw.arca_modo || ''
  )
    .trim()
    .toUpperCase();
  const arcaModo =
    arcaModoRaw === 'HOMO' || arcaModoRaw === 'PROD' || arcaModoRaw === 'COLA_ESTUDIO'
      ? arcaModoRaw
      : 'COLA_ESTUDIO';

  const esAutomaticoWs =
    arcaModo !== 'COLA_ESTUDIO' &&
    (Boolean(raw.facturacionAutomatica) ||
      /autom[aá]tico|automatico_ws|direct/i.test(modalidadArcaRaw));

  const estadoPagoCalc = esExentoCuota
    ? 'EXENTO ($0)'
    : String(raw.Estado_Pago || raw.estadoPago || raw['Estado Mes'] || raw['Estado Mes Actual'] || 'PENDIENTE').trim();

  const medioPagoMonoNorm = (() => {
    const up = String(
      raw.medioPagoMono ??
        raw.Medio_Pago_Mono ??
        raw.medio_pago_mono ??
        raw['Medio Pago Mono'] ??
        ''
    )
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
    if (up.includes('TARJETA')) return 'DEBITO_AUTOMATICO_TARJETA';
    if (up.includes('DEBITO') || up.includes('CBU') || up.includes('AUTO')) {
      return 'DEBITO_AUTOMATICO_CBU';
    }
    return 'VEP';
  })();

  const estadoPagoUpperCalc = estadoPagoCalc
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const esCuotaPagadaCalc =
    !esExentoCuota &&
    !estadoPagoUpperCalc.includes('NO PAGADO') &&
    !estadoPagoUpperCalc.includes('PENDIENTE') &&
    !estadoPagoUpperCalc.includes('RECHAZ') &&
    (estadoPagoUpperCalc.includes('PAG') ||
      estadoPagoUpperCalc.includes('CONFIRMAD') ||
      estadoPagoUpperCalc.includes('AL DIA'));
  const debitoRechazadoRaw =
    raw.debitoRechazadoMes ?? raw.Debito_Rechazado_Mes ?? raw.debito_rechazado_mes ?? false;
  const debitoRechazadoNorm =
    !esExentoCuota &&
    !esCuotaPagadaCalc &&
    (debitoRechazadoRaw === true ||
      /^(TRUE|SI|1)$/i.test(String(debitoRechazadoRaw || '').trim()) ||
      /RECHAZ/i.test(String(debitoRechazadoRaw || '')) ||
      estadoPagoUpperCalc.includes('DEBITO_RECHAZADO') ||
      estadoPagoUpperCalc.includes('DEBITO RECHAZADO'));

  return {
    Cliente: String(raw.Cliente || raw.nombre || raw['Cliente (Telegram)'] || raw['Nombre'] || `Cliente #${index + 1}`).trim(),
    NombreFantasia: String(raw.NombreFantasia || raw.nombreFantasia || '').trim(),
    CUIT: cleanCUIT(raw.CUIT || raw.cuit || raw['Cuit'] || '') || `S/D-${index + 1}`,
    Chat_ID: String(raw.Chat_ID || raw.PIN || raw.pin || raw['Chat ID'] || raw['Chat ID (Vinculado Directorio)'] || 'S/D').trim(),
    PIN: String(raw.PIN || raw.pin || raw.Chat_ID || raw['Chat ID'] || 'S/D').trim(),
    Localidad: String(raw.Localidad || raw.localidad || 'Salta').trim(),
    Actividad: actividadStr,
    Tipo_Actividad_Monotributo: tipoActividadMonotributo,
    esVentaBienes: esBienes,
    aplicaLimitePrecioUnitario: esBienes,
    Punto_Venta: Math.max(
      1,
      Math.round(
        parseMontoSeguro(
          raw.Punto_Venta ?? raw.puntoVenta ?? raw.Punto_Venta_WS ?? raw.puntoVentaWs,
          1
        )
      )
    ),
    unidadesExplotacion:
      raw.unidadesExplotacion ?? raw.Unidades_Explotacion ?? raw.unidades ?? null,
    Categoria_Actual: cat,
    Importe_Cuota: importeCuotaFinal,
    condicionPrevisionalFiscal,
    aplicaIibbUnificado,
    cuotaDesglose: cuotaDesgloseRaw,
    exencionesActivas,
    esExentoCuota,
    tablaCategoriasDesglose,
    Dia_Vencimiento: diaVenc,
    Fecha_Proximo_Vencimiento: String(raw.Fecha_Proximo_Vencimiento || raw.proximoVencimiento || fechaVencDefault),
    Tope_Categoria_Actual: topeRaw > 0 ? topeRaw : escalaObj.tope,
    Tope_Maximo_Monotributo: parseMontoSeguro(raw.Tope_Maximo_Monotributo, TOPE_CATEGORIA_K_VIGENTE),
    Limite_Compras_Art20_CatK: limiteComprasRaw,
    Total_Ventas_Facturadas: parseMontoSeguro(
      raw.Total_Ventas_Facturadas ?? raw.ventasAcumuladas ?? raw['Ventas Anuales Acumuladas ($)'],
      0
    ),
    Total_Compras_Gastos: parseMontoSeguro(
      raw.Total_Compras_Gastos ?? raw.comprasGastosAcumulados ?? raw['Compras Acumuladas Bot ($)'],
      0
    ),
    Total_Gastos_Personales: parseMontoSeguro(
      raw.Total_Gastos_Personales ?? raw.gastosPersonalesAcumulados ?? raw['Gastos Personales 12m ($)'],
      0
    ),
    Estado: String(
      raw.Estado || raw.estado || raw['Estado Cliente'] || raw['Estado_Cliente'] || ''
    ).trim(),
    Motivo_Estado: String(
      raw.Motivo_Estado ||
        raw.motivoEstado ||
        raw['Motivo Estado'] ||
        raw.motivo ||
        raw.Motivo ||
        ''
    ).trim(),
    Estado_Pago: estadoPagoCalc,
    Medio_Pago_Mono: medioPagoMonoNorm,
    medioPagoMono: medioPagoMonoNorm,
    Debito_Rechazado_Mes: Boolean(debitoRechazadoNorm),
    debitoRechazadoMes: Boolean(debitoRechazadoNorm),
    Honorario_Mensual: parseMontoSeguro(
      raw.Honorario_Mensual ?? raw.honorarioMensual ?? raw['Honorario Mensual ($)'] ?? raw['Honorario Mensual'],
      0
    ),
    honorarioMensual: parseMontoSeguro(
      raw.honorarioMensual ?? raw.Honorario_Mensual ?? raw['Honorario Mensual ($)'] ?? raw['Honorario Mensual'],
      0
    ),
    diaVtoHonorario: Number(raw.diaVtoHonorario ?? raw.Dia_Vto_Honorario ?? 10) || 10,
    periodoActual: String(raw.periodoActual ?? raw.honorariosPeriodoActual ?? '').trim(),
    honorariosPeriodoActual: String(raw.honorariosPeriodoActual ?? raw.periodoActual ?? '').trim(),
    honorariosPeriodosImpagos: Array.isArray(raw.honorariosPeriodosImpagos)
      ? raw.honorariosPeriodosImpagos.map((p) => String(p || '').trim()).filter(Boolean)
      : Array.isArray(raw.honorariosUltimoPago?.periodosImpagos)
        ? raw.honorariosUltimoPago.periodosImpagos.map((p) => String(p || '').trim()).filter(Boolean)
        : [],
    estadoHonorarios: String(
      raw.estadoHonorarios ?? raw.estadoHonorariosMes ?? raw['Estado Honorarios Mes'] ?? 'PENDIENTE'
    ).trim() || 'PENDIENTE',
    honorariosUltimoPago: raw.honorariosUltimoPago || null,
    vepUltimoPago: raw.vepUltimoPago || null,
    constanciaSolicitadaPendiente: Boolean(raw.constanciaSolicitadaPendiente),
    solicitudConstanciaPendiente: raw.solicitudConstanciaPendiente || null,
    vencimientoPlan: String(
      raw.vencimientoPlan ?? raw.Vencimiento_Plan_Portal ?? raw.vencimiento_plan_portal ?? ''
    ).trim(),
    moraInfo:
      raw.moraInfo && typeof raw.moraInfo === 'object'
        ? raw.moraInfo
        : raw.planInfo?.moraInfo && typeof raw.planInfo.moraInfo === 'object'
          ? raw.planInfo.moraInfo
          : null,
    moraEstado:
      String(
        raw.moraEstado ??
          raw.moraInfo?.estado ??
          raw.planEfectivo?.moraEstado ??
          raw.planInfo?.moraEstado ??
          raw.planInfo?.moraInfo?.estado ??
          ''
      )
        .trim()
        .toUpperCase() || 'AL_DIA',
    soloLecturaMora: Boolean(
      raw.soloLecturaMora ||
        raw.moraInfo?.soloLecturaMora ||
        raw.planEfectivo?.soloLecturaMora ||
        raw.planInfo?.soloLecturaMora ||
        raw.planInfo?.moraInfo?.soloLecturaMora
    ),
    planEfectivo: raw.planEfectivo && typeof raw.planEfectivo === 'object' ? raw.planEfectivo : null,
    Modalidad_ARCA: modalidadArcaRaw,
    Modo_Facturacion: modalidadArcaRaw,
    arcaModo,
    plan: extraerCodigoPlanRaw(raw.planInfo, raw),
    planPortal: extraerCodigoPlanRaw(raw.planInfo, raw),
    planInfo: normalizarPlanInfo(raw.planInfo, raw),
    planConfig:
      raw.planConfig && typeof raw.planConfig === 'object'
        ? raw.planConfig
        : raw.planInfo?.planConfig && typeof raw.planInfo.planConfig === 'object'
          ? raw.planInfo.planConfig
          : null,
    planesComparativa: Array.isArray(raw.planesComparativa)
      ? raw.planesComparativa
      : Array.isArray(raw.planInfo?.planesComparativa)
        ? raw.planInfo.planesComparativa
        : null,
    honorarioOrigen:
      String(raw.honorarioOrigen ?? raw.planInfo?.honorarioOrigen ?? 'PLAN_MONO').trim() ||
      'PLAN_MONO',
    honorarioDescripcion: String(
      raw.honorarioDescripcion ?? raw.planInfo?.honorarioDescripcion ?? ''
    ).trim(),
    facturacionAutomatica: esAutomaticoWs,
    Alias: String(
      raw.Alias || raw.alias || raw.Alias_CBU || raw.aliasCbu || raw.Alias_Bancario || raw['Alias / CBU'] || ''
    ).trim(),
    CBU: String(
      raw.CBU || raw.cbu || raw.CVU || raw.cvu || raw.CBU_CVU || raw.cbuCvu || ''
    ).trim(),
    Alias_CBU: String(
      raw.Alias_CBU ||
        raw.aliasCbu ||
        raw['Alias / CBU'] ||
        raw.Alias ||
        raw.alias ||
        raw.CBU ||
        raw.cbu ||
        raw.CVU ||
        raw.cvu ||
        ''
    ).trim(),
    Ultimo_Comprobante_Bot: String(raw.Ultimo_Comprobante_Bot || raw['Diagnóstico Monotributo'] || '🟢 DENTRO DEL LÍMITE').trim(),
    Link_Privado: String(raw.Link_Privado || '').trim(),
    vepDisponible: raw.vepDisponible || null,
    vepSolicitadoPendiente: Boolean(raw.vepSolicitadoPendiente),
    solicitudVepPendiente: raw.solicitudVepPendiente || null,
    constanciaDisponible: raw.constanciaDisponible || null,
    consentimiento: raw.consentimiento || null
  };
};

export function formatearPeriodoMmYyyyAR(rawPeriodo = '', now = new Date()) {
  const s = String(rawPeriodo || '').trim();
  const mMy = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (mMy) return `${mMy[1].padStart(2, '0')}/${mMy[2]}`;
  const mYm = s.match(/^(\d{4})[/-](\d{1,2})(?:[/-]\d{1,2})?/);
  if (mYm) return `${mYm[2].padStart(2, '0')}/${mYm[1]}`;
  const mDmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (mDmy) return `${mDmy[2].padStart(2, '0')}/${mDmy[3]}`;
  const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit'
  }).formatToParts(dt);
  const y = parts.find((p) => p.type === 'year')?.value || String(dt.getUTCFullYear());
  const m = parts.find((p) => p.type === 'month')?.value || String(dt.getUTCMonth() + 1).padStart(2, '0');
  return `${m}/${y}`;
}

export function formatearEtiquetaBadgeCuotaVep(estadoCuotaVisual = {}, periodoMmYyyy = '', now = new Date()) {
  const per = formatearPeriodoMmYyyyAR(periodoMmYyyy, now);
  if (estadoCuotaVisual?.exento) return 'EXENTO ($0)';
  if (estadoCuotaVisual?.debitoRechazado) return `Débito ${per} rechazado · Generá tu VEP`;
  if (estadoCuotaVisual?.esDebitoActivo && !estadoCuotaVisual?.pagado) {
    return String(estadoCuotaVisual?.label || `Débito ${per} activo`);
  }
  if (estadoCuotaVisual?.pagado) return `VEP ${per} pagado`;
  const low = String(estadoCuotaVisual?.label || '').toLowerCase();
  if (low.includes('vencid')) return `VEP ${per} vencido`;
  if (low.includes('verific')) return `VEP ${per} en verificación`;
  return `VEP ${per} pendiente`;
}

export function formatearTituloHonorariosPeriodo(periodoMmYyyy = '', diaVtoHon = 10, now = new Date()) {
  const per = formatearPeriodoMmYyyyAR(periodoMmYyyy, now);
  const [mm] = per.split('/');
  const dia = String(Math.min(28, Math.max(1, Number(diaVtoHon) || 10))).padStart(2, '0');
  return `HONORARIOS DEL ESTUDIO · PERÍODO ${per} (VTO. ${dia}/${mm})`;
}

export function formatearMesesImpagosHonorarios(periodosImpagos = [], periodoActualMmYyyy = '') {
  const list = Array.isArray(periodosImpagos)
    ? periodosImpagos.map((p) => String(p || '').trim()).filter(Boolean)
    : [];
  if (list.length === 0) return '';
  const perAct = String(periodoActualMmYyyy || '').trim();
  const tieneAnteriores = perAct ? list.some((p) => p !== perAct) : list.length > 1;
  if (!tieneAnteriores && list.length <= 1) return '';
  return `Meses impagos: ${list.join(', ')}`;
}

export const CLIENTE_PLANTILLA_NEUTRO = normalizarCliente({
  Cliente: 'Contribuyente',
  CUIT: '00000000000',
  Chat_ID: 'S/D',
  Actividad: 'Servicios',
  Categoria_Actual: 'A',
  Importe_Cuota: 58027.18,
  Dia_Vencimiento: 20,
  Tope_Categoria_Actual: 13431324.65,
  Tope_Maximo_Monotributo: TOPE_CATEGORIA_K_VIGENTE,
  Total_Ventas_Facturadas: 0,
  Total_Compras_Gastos: 0,
  Estado_Pago: 'PENDIENTE'
});

/**
 * CÁLCULOS TRIBUTARIOS UNIFICADOS
 * Conserva intactas las fórmulas fiscales originales:
 * - Ventas evaluadas contra el tope de la categoría actual (con Factor IPC 1.1184) y Cat. K ($141.601.562,06)
 * - Compras/Gastos Art. 20 SIEMPRE evaluados sobre TOPE_CATEGORIA_K_VIGENTE ($126.610.838,75):
 *     * Servicios: 40% ($ 50.644.335,50)
 *     * Venta de Cosas Muebles: 80% ($ 101.288.671,00)
 * - Alerta preventiva Art. 20 al 75% y crítica al 100%
 */
export function calcularEstadoMonotributo(cliente, montoSimuladoVentas = 0, montoSimuladoCompras = 0) {
  const cli = cliente || CLIENTE_PLANTILLA_NEUTRO;
  const ventasBase = parseMontoSeguro(cli?.Total_Ventas_Facturadas);
  const comprasBase = parseMontoSeguro(cli?.Total_Compras_Gastos);
  const gastosPersonalesBase = parseMontoSeguro(cli?.Total_Gastos_Personales);
  const simVentas = parseMontoSeguro(montoSimuladoVentas);
  const simCompras = parseMontoSeguro(montoSimuladoCompras);
  const alertaGastosPersonalesIncE = gastosPersonalesBase > 0 && gastosPersonalesBase > ventasBase;

  const ventasTotales = ventasBase + simVentas;
  const comprasTotales = comprasBase + simCompras;

  const catActualStr = extraerCategoriaMonotributo(cli) || 'A';
  const escalaActualObj = ESCALA_MONOTRIBUTO.find((e) => e.cat === catActualStr) || ESCALA_MONOTRIBUTO[0];
  const topeCat = Math.max(1, parseMontoSeguro(cli?.Tope_Categoria_Actual, escalaActualObj.tope));
  const topeMaxVentasProyectado = TOPE_MAXIMO_ANUAL;

  const porcentaje = Math.round(((ventasTotales / topeCat) * 100) * 10) / 10;
  const porcentajeSobreCatK = Math.round(((ventasTotales / topeMaxVentasProyectado) * 100) * 10) / 10;
  const margenDisponible = Math.max(0, topeCat - ventasTotales);
  const margenHastaCatK = Math.max(0, topeMaxVentasProyectado - ventasTotales);
  const excesoCategoria = Math.max(0, ventasTotales - topeCat);
  const superaMaximoMonotributo =
    ventasTotales > topeMaxVentasProyectado || (catActualStr === 'K' && ventasTotales > topeCat);

  // REGLA ART. 20 LEY DE MONOTRIBUTO (EXACTA):
  // El 40% (Servicios) o 80% (Venta de Cosas Muebles) se calcula SIEMPRE sobre el tope anual de Categoría K
  const textoActividadEvaluada = extraerActividadCliente(cli) || String(cli?.Actividad || '');
  const esServiciosAct = textoActividadEvaluada && /^servicios\b/.test(normalizarTextoSinAcentos(textoActividadEvaluada));
  const esVentaBienes = esServiciosAct
    ? false
    : Boolean(cli?.esVentaBienes) || esActividadVentaCosasMuebles(textoActividadEvaluada);
  const aplicaLimitePrecioUnitario = esVentaBienes;
  const tipoActividadLabel = esVentaBienes ? 'Venta de cosas muebles' : 'Servicios';
  const coefLimiteCompras = esVentaBienes ? 0.8 : 0.4;
  const porcLimiteTexto = esVentaBienes ? '80%' : '40%';
  const limiteComprasArt20CatK = Math.round(TOPE_CATEGORIA_K_VIGENTE * coefLimiteCompras * 100) / 100;

  const porcentajeComprasArt20 =
    limiteComprasArt20CatK > 0
      ? Math.round(((comprasTotales / limiteComprasArt20CatK) * 100) * 10) / 10
      : 0;
  const alertaExclusionGastos = comprasTotales > limiteComprasArt20CatK;
  const alertaPrecaucionGastos =
    !alertaExclusionGastos && comprasTotales / limiteComprasArt20CatK >= UMBRAL_ALERTA_PREVENTIVA_ART20;
  const margenGastosDisponible = Math.max(0, limiteComprasArt20CatK - comprasTotales);
  const excesoGastosArt20 = Math.max(0, comprasTotales - limiteComprasArt20CatK);

  // Perfil previsional / fiscal (Columna V + Columna W) y proyección de cuotas personalizadas A..K
  const condicionPrevisionalFiscal = normalizarCondicionPrevisionalFiscal(
    cli?.condicionPrevisionalFiscal || 'General'
  );
  const aplicaIibbUnificado = normalizarAplicaIibbUnificado(
    cli?.aplicaIibbUnificado || 'SI'
  );
  const tablaCategoriasDesglose = Array.isArray(cli?.tablaCategoriasDesglose)
    ? cli.tablaCategoriasDesglose
    : null;
  const perfilOpts = {
    actividad: textoActividadEvaluada || tipoActividadLabel,
    esVentaBienes,
    condicionPrevisionalFiscal,
    aplicaIibbUnificado,
    tablaCategoriasDesglose
  };

  const perfilActual = calcularCuotaPersonalizada(catActualStr, perfilOpts);
  const reconciliadaEstado = reconciliarCuotaYDesglose({
    cuotaDesgloseRaw: cli?.cuotaDesglose,
    importeCuotaRaw: cli?.Importe_Cuota,
    aplicaIibbUnificado,
    calcPerfil: perfilActual
  });
  const cuotaActualDesglose = reconciliadaEstado.cuotaDesglose;
  const exencionesActivas = Array.isArray(cli?.exencionesActivas)
    ? cli.exencionesActivas
    : perfilActual.exencionesActivas;
  const esExentoCuota = reconciliadaEstado.esExentoCuota;

  // Categoría sugerida según Ventas + nueva cuota mensual personalizada (Col V + Col W)
  const escalaSugeridaVentas = ESCALA_MONOTRIBUTO.find((e) => ventasTotales <= e.tope);
  const categoriaProyectadaVentas = escalaSugeridaVentas ? escalaSugeridaVentas.cat : 'EXCLUSIÓN (Régimen General)';
  const cuotaActual = esExentoCuota ? 0 : reconciliadaEstado.importeCuotaFinal;
  const perfilProyectado = escalaSugeridaVentas
    ? calcularCuotaPersonalizada(escalaSugeridaVentas.cat, perfilOpts)
    : null;
  const cuotaProyectada = perfilProyectado ? perfilProyectado.cuotaDesglose.total : null;
  const cuotaProyectadaDesglose = perfilProyectado ? perfilProyectado.cuotaDesglose : null;
  const diferenciaCuota = cuotaProyectada !== null ? Math.round((cuotaProyectada - cuotaActual) * 100) / 100 : null;

  const proyeccionCategorias = ESCALA_MONOTRIBUTO.map((e) => {
    const pCat = calcularCuotaPersonalizada(e.cat, perfilOpts);
    return {
      cat: e.cat,
      tope: e.tope,
      topeVigente: e.topeVigente,
      cuotaPersonalizada: pCat.cuotaDesglose.total,
      cuotaLlena: esVentaBienes ? e.cuotaBienes : e.cuotaServicios,
      desglose: pCat.cuotaDesglose,
      esActual: e.cat === catActualStr,
      esProyectada: escalaSugeridaVentas?.cat === e.cat
    };
  });

  const estadoComprasArt20 = alertaExclusionGastos
    ? 'EXCLUSIÓN ART. 20 (Supera Cat. K)'
    : alertaPrecaucionGastos
      ? 'ALERTA PREVENTIVA (≥ 75%)'
      : 'DENTRO DEL LÍMITE LEGAL';

  const categoriaProyectada =
    alertaExclusionGastos || !escalaSugeridaVentas ? 'EXCLUSIÓN (Régimen General)' : escalaSugeridaVentas.cat;

  const idxActual = ESCALA_MONOTRIBUTO.findIndex((e) => e.cat === catActualStr);
  const catSiguiente =
    idxActual >= 0 && idxActual < ESCALA_MONOTRIBUTO.length - 1
      ? ESCALA_MONOTRIBUTO[idxActual + 1].cat
      : 'K (Tope Máximo)';

  let estado = 'VERDE';
  let tituloEstado = 'DENTRO DEL LÍMITE';
  let mensajeSemaforo = `Dentro de los parámetros de la Categoría ${catActualStr}. Margen de facturación: ${formatARS(margenDisponible)} | Margen compras Art. 20 (${porcLimiteTexto} s/ Cat. K): ${formatARS(margenGastosDisponible)}.`;
  let colorHex = '#16a34a';
  let bgBadge = 'bg-emerald-100 text-emerald-900 border-emerald-300';
  let bgBanner = 'bg-emerald-50 border-emerald-500 text-emerald-950';

  const superaTopeIngresosOCompras = ventasTotales > topeCat || alertaExclusionGastos;
  const enZonaPrecaucion = ventasTotales / topeCat >= 0.8 || alertaPrecaucionGastos;

  if (superaTopeIngresosOCompras) {
    estado = 'ROJO';
    colorHex = '#dc2626';
    bgBadge = 'bg-red-100 text-red-900 border-red-300';
    bgBanner = 'bg-red-50 border-red-600 text-red-950';

    if (alertaExclusionGastos) {
      tituloEstado = 'EXCLUSIÓN ART. 20 (COMPRAS)';
      mensajeSemaforo = `Las compras y gastos (${formatARS(comprasTotales)}) superan en ${formatARS(excesoGastosArt20)} el límite legal del ${porcLimiteTexto} sobre la Categoría K (${formatARS(limiteComprasArt20CatK)}). Riesgo de exclusión por Art. 20.`;
    } else if (superaMaximoMonotributo) {
      tituloEstado = 'EXCLUSIÓN (SUPERA CAT. K)';
      mensajeSemaforo = `ALERTA CRÍTICA: El monto acumulado de ventas (${formatARS(ventasTotales)}) supera el tope máximo de la Categoría K (${formatARS(topeMaxVentasProyectado)}).`;
    } else {
      tituloEstado = 'SUPERA TOPE — RECATEGORIZAR';
      mensajeSemaforo = `Límite de facturación de Categoría ${catActualStr} superado en ${formatARS(excesoCategoria)}. Corresponde recategorizar a Categoría ${categoriaProyectadaVentas}.`;
    }
  } else if (enZonaPrecaucion) {
    estado = 'AMARILLO';
    tituloEstado = 'ALERTA PREVENTIVA';
    mensajeSemaforo = `Atención preventiva: te estás acercando al límite permitido (Ventas Cat. ${catActualStr}: ${porcentaje.toFixed(1)}% | Compras Art. 20 s/ Cat. K: ${porcentajeComprasArt20.toFixed(1)}%). Se sugiere proyectar pase a Categoría ${catSiguiente}.`;
    colorHex = '#d97706';
    bgBadge = 'bg-amber-100 text-amber-900 border-amber-300';
    bgBanner = 'bg-amber-50 border-amber-500 text-amber-950';
  }

  let recomendaciones = [];
  if (estado === 'VERDE') {
    recomendaciones = [
      `Facturación saludable: tenés un margen disponible de ${formatARS(margenDisponible)} antes del tope proyectado de Categoría ${catActualStr}.`,
      `Compras controladas (Art. 20): para ${textoActividadEvaluada || tipoActividadLabel} tu límite anual es el ${porcLimiteTexto} del tope de Categoría K (${formatARS(limiteComprasArt20CatK)}). Llevás ${porcentajeComprasArt20.toFixed(1)}% utilizado y te quedan ${formatARS(margenGastosDisponible)}.`
    ];
  } else if (estado === 'AMARILLO') {
    recomendaciones = [
      `Zona de precaución: te quedan ${formatARS(margenDisponible)} de margen de ventas en Categoría ${catActualStr} y ${formatARS(margenGastosDisponible)} de margen de compras Art. 20 (${porcLimiteTexto} s/ Cat. K).`,
      `Proyectá con el estudio el posible pase a Categoría ${catSiguiente} en la próxima recategorización semestral.`
    ];
  } else {
    recomendaciones = [
      `Parámetro superado. Corresponde recategorizar o revisar el encuadre impositivo hacia ${categoriaProyectada}.`,
      `Contactá a GR Estudio Impositivo Digital para auditar tus comprobantes cargados en la app.`
    ];
  }

  if (alertaExclusionGastos) {
    recomendaciones.unshift(
      `ALERTA CRÍTICA ART. 20: Tus compras registradas + simuladas (${formatARS(comprasTotales)}) superan en ${formatARS(excesoGastosArt20)} el límite del ${porcLimiteTexto} sobre la Categoría K (${formatARS(limiteComprasArt20CatK)}).`
    );
  } else if (alertaPrecaucionGastos) {
    recomendaciones.unshift(
      `ALERTA PREVENTIVA ART. 20 (≥75%): Alcanzaste el ${porcentajeComprasArt20.toFixed(1)}% de tu tope anual de compras sobre Categoría K (${formatARS(limiteComprasArt20CatK)}).`
    );
  }

  return {
    ventasBase,
    comprasBase,
    gastosPersonalesBase,
    alertaGastosPersonalesIncE,
    simVentas,
    simCompras,
    ventasTotales,
    comprasTotales,
    topeCat,
    topeMaxVentasProyectado,
    topeMax: TOPE_CATEGORIA_K_VIGENTE,
    porcentaje,
    porcentajeSobreCatK,
    margenDisponible,
    margenHastaCatK,
    excesoCategoria,
    superaMaximoMonotributo,
    categoriaProyectada,
    categoriaProyectadaVentas,
    cuotaActual,
    cuotaActualDesglose,
    cuotaProyectada,
    cuotaProyectadaDesglose,
    diferenciaCuota,
    condicionPrevisionalFiscal,
    aplicaIibbUnificado,
    exencionesActivas,
    esExentoCuota,
    aplicaLimitePrecioUnitario,
    proyeccionCategorias,
    estadoComprasArt20,
    estado,
    tituloEstado,
    mensajeSemaforo,
    colorHex,
    bgBadge,
    bgBanner,
    esVentaBienes,
    tipoActividadLabel,
    porcLimiteTexto,
    porcentajeComprasArt20,
    limiteComprasArt20CatK,
    alertaExclusionGastos,
    alertaPrecaucionGastos,
    margenGastosDisponible,
    excesoGastosArt20,
    recomendaciones
  };
}
