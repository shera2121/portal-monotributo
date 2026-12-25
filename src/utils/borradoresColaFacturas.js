/**
 * Utilidades para:
 *  1) Duplicar / Clonar Factura C en 1 toque (actualizando fechas y limpiando vínculos/estados previos).
 *  2) Generación de clientRequestId (UUID v4) para idempotencia anti-duplicados.
 *  3) Clasificación de fallos de infraestructura ARCA (timeout/red/5xx -> EN_COLA_ARCA).
 *  4) Almacenamiento aislado de borradores y cola ARCA en Modo Demo (sessionStorage).
 */

import {
  DEMO_FACTURAS_DRAFTS_KEY,
  DEMO_FACTURAS_QUEUE_KEY,
  DEMO_RESERVED_CREDENTIALS
} from '../lib/demoMockData.ts';
import { getHoyISO, getRangoMesActual } from './fiscalCalculations.js';

export const MSG_EN_COLA_ARCA =
  'ARCA no respondió en este momento. Guardamos tu factura en cola y la emitiremos automáticamente apenas vuelva el servicio.';

export function generarClientRequestId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback abajo
  }
  const rnd = () => Math.random().toString(16).slice(2, 10);
  return `req-${Date.now().toString(16)}-${rnd()}-${rnd()}`;
}

export function normalizarConceptoFactura(conceptoRaw = '') {
  const txt = String(conceptoRaw || '').toLowerCase();
  if (txt.includes('producto') && txt.includes('servicio')) return 'Productos y Servicios';
  if (txt.includes('producto') || txt.includes('mercader')) return 'Productos';
  return 'Servicios';
}

/**
 * Construye el prefill para clonar una Factura C existente:
 * - Preserva receptor (condición IVA, tipo/número doc, nombre, domicilio), concepto,
 *   descripción, ítems, importe y condición de venta.
 * - Actualiza fecha a HOY y, si incluye Servicios, período (Desde, Hasta, Vto. pago) al mes actual.
 * - Limpia explícitamente mpPaymentId, movimientos vinculados, presupuesto origen, CAE y número.
 */
export function construirPrefillDesdeFacturaDuplicada(
  venta = {},
  { hoyIso = getHoyISO(), rangoMes = getRangoMesActual() } = {}
) {
  const conceptoNorm = normalizarConceptoFactura(venta.concepto || venta.conceptoCodigo);
  const incluyeServicios = conceptoNorm !== 'Productos';
  const nroOrig = String(venta.numeroComprobante || venta.cbteNro || '').trim();
  const docLimpio = String(
    venta.receptorDocumento || (venta.docNro > 0 ? venta.docNro : '') || ''
  ).replace(/\D/g, '');

  const itemsCopia = Array.isArray(venta.items)
    ? venta.items
        .filter((it) => it && String(it.descripcion || '').trim())
        .map((it) => ({
          descripcion: String(it.descripcion).trim(),
          cantidad: Number(it.cantidad) || 1,
          precioUnitario: Number(it.precioUnitario) || 0
        }))
    : [];

  return {
    origenTipo: 'DUPLICADA',
    facturaDuplicadaNumero: nroOrig || 'anterior',
    tipoComprobante: 'Factura C',
    concepto: conceptoNorm,
    fecha: hoyIso,
    fechaDesde: incluyeServicios ? rangoMes.inicio : '',
    fechaHasta: incluyeServicios ? rangoMes.fin : '',
    fechaVtoPago: incluyeServicios ? rangoMes.fin : '',
    receptorTipo:
      docLimpio.length === 11
        ? 'CUIT / DNI específico'
        : venta.receptorTipo || 'Consumidor Final',
    receptorDocumento: docLimpio,
    receptorNombre: String(venta.receptorNombre || '').trim(),
    receptorDomicilio: String(venta.receptorDomicilio || '').trim(),
    condicionIvaReceptorId: venta.condicionIvaReceptorId || null,
    condicionIvaDescripcion: String(
      venta.condicionIvaDescripcion || venta.condicionIvaTexto || venta.condicionIva || ''
    ).trim(),
    docTipo: Number(venta.docTipo) || (docLimpio.length === 11 ? 80 : docLimpio.length >= 7 ? 96 : 99),
    docNro: Number(venta.docNro) || (docLimpio ? Number(docLimpio) : 0),
    condicionVenta: venta.condicionVenta || 'Transferencia / Mercado Pago',
    medioCobro: '',
    descripcion: String(venta.descripcion || '').trim(),
    importe: Number(venta.importe) || 0,
    items: itemsCopia,
    // Limpieza estricta de vínculos y estados previos (factura independiente)
    mpPaymentId: '',
    mpPaymentIds: [],
    movimientosCajaOrigenIds: [],
    movimientosIds: [],
    presupuestoOrigenId: '',
    presupuestoOrigenNumero: '',
    borradorId: '',
    clientRequestId: '',
    cae: '',
    numeroComprobante: ''
  };
}

/**
 * Distingue si un error al emitir corresponde a infraestructura/caída/timeout de ARCA
 * (debe encolarse en EN_COLA_ARCA) o a un error de negocio/validación/usuario.
 */
export function esFalloInfraestructuraArca(err) {
  if (!err) return false;
  const code = String(err.errorCode || err.codigo || err.code || '').toUpperCase();
  const status = Number(err.httpStatus || err.status || 0);
  const msg = String(err.message || err.mensaje || err).toLowerCase();

  // Exclusiones explícitas de negocio / autorización / usuario
  if (
    code === 'LIMITE_PLAN_ALCANZADO' ||
    code === 'VALIDATION_ERROR' ||
    code === 'BUSINESS_ERROR' ||
    /biometr|huella|cancelad[oa]\s+por|cuit\s+inv[aá]lid|dni\s+inv[aá]lid|monto.*0|importe.*0|fecha.*fuera|rg\s*5616|condicionivareceptor|docnro|l[ií]mite\s+mensual/.test(
      msg
    )
  ) {
    return false;
  }

  if (status === 408 || status === 429 || status >= 500) return true;
  if (code === 'WSAA_TA_YA_VIGENTE' || code === 'NETWORK_ERROR' || code === 'TIMEOUT') return true;

  return /timeout|timed out|abort|failed to fetch|fetch failed|network|econnrefused|econnreset|enotfound|bad gateway|gateway timeout|service unavailable|wsfe|wsaa|ta v[aá]lido|arca no respondi|mantenimiento|http\s*5\d\d|sin conexi[oó]n|no respondió/.test(
    msg
  );
}

/* ========================================================================== */
/* PERSISTENCIA MODO DEMO EN sessionStorage (aislada y se limpia al salir)    */
/* ========================================================================== */

function getSafeSessionStorage() {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Entorno Node sin window
  }
  return null;
}

export function leerBorradoresDemo() {
  const st = getSafeSessionStorage();
  if (!st) return [];
  try {
    const raw = st.getItem(DEMO_FACTURAS_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function guardarBorradoresDemo(lista = []) {
  const st = getSafeSessionStorage();
  if (!st) return;
  try {
    st.setItem(DEMO_FACTURAS_DRAFTS_KEY, JSON.stringify(lista));
  } catch {
    // Ignorar cuota
  }
}

export function crearItemColaDemoSimulado({ cuit = DEMO_RESERVED_CREDENTIALS.cuit } = {}) {
  const rango = getRangoMesActual();
  const hoy = getHoyISO();
  const nowIso = new Date().toISOString();
  return {
    clientRequestId: 'demo-cola-arca-0001',
    cuit,
    status: 'EN_COLA_ARCA',
    attempts: 2,
    maxAttempts: 20,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastAttemptAt: nowIso,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    lastError: 'Timeout esperando respuesta de ARCA WSFE (simulación Demo).',
    hadAmbiguousTimeout: true,
    payload: {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      puntoVenta: 2,
      concepto: 'Servicios',
      conceptoCodigo: 2,
      fecha: hoy,
      fechaDesde: rango.inicio,
      fechaHasta: rango.fin,
      fechaVtoPago: rango.fin,
      receptorTipo: 'Consumidor Final',
      receptorDocumento: '',
      receptorNombre: 'Cliente Demo en Cola',
      condicionIvaReceptorId: 5,
      condicionIvaDescripcion: 'Consumidor Final',
      condicionVenta: 'Transferencia / Mercado Pago',
      descripcion: 'Abono mensual diseño web (en cola por caída de ARCA)',
      importe: 85000
    },
    result: null
  };
}

export function leerColaArcaDemo() {
  const st = getSafeSessionStorage();
  if (!st) return [];
  try {
    const raw = st.getItem(DEMO_FACTURAS_QUEUE_KEY);
    if (raw === null) {
      const seed = [crearItemColaDemoSimulado()];
      st.setItem(DEMO_FACTURAS_QUEUE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function guardarColaArcaDemo(lista = []) {
  const st = getSafeSessionStorage();
  if (!st) return;
  try {
    st.setItem(DEMO_FACTURAS_QUEUE_KEY, JSON.stringify(lista));
  } catch {
    // Ignorar cuota
  }
}

export function formatearHoraCortaAR(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(d);
  } catch {
    return '';
  }
}
