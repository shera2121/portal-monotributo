/**
 * Helpers puros para la integración Mercado Pago OAuth en Caja Rápida.
 * - Siempre utiliza transaction_amount / montoFacturable (BRUTO) para facturación ARCA.
 * - Excluye por defecto cobros provenientes de Mercado Libre para prevenir doble facturación.
 * - Deduplica por mpPaymentId al pasar a Caja Rápida sin tocar cuadernoVentas.js.
 */

import { cleanCUIT, parseMontoSeguro } from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

function leerJsonSessionSeguro(clave, fallback = null) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return fallback;
    const raw = window.sessionStorage.getItem(clave);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function guardarJsonSessionSeguro(clave, objeto) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(clave, JSON.stringify(objeto));
  } catch {
    // ignorar en modo privado estricto
  }
}

export const MP_ML_WARNING_LABEL = 'Venta Mercado Libre (verificar Facturador ML)';
export const MP_DEMO_STATE_KEY = 'gr_portal_demo_mp_v1';
const MP_MOV_LINK_PREFIX = 'gr_mp_mov_links_v1_';

/**
 * Genera 2 cobros realistas para Modo Demo (1 QR local + 1 Mercado Libre).
 */
export function crearCobrosDemoMercadoPago(fechaRef = new Date()) {
  const ahora = fechaRef instanceof Date ? fechaRef : new Date();
  const hace25Min = new Date(ahora.getTime() - 25 * 60 * 1000).toISOString();
  const hace2Horas = new Date(ahora.getTime() - 120 * 60 * 1000).toISOString();

  return [
    {
      id: 'demo-mp-1001',
      dateCreated: hace25Min,
      dateApproved: hace25Min,
      status: 'approved',
      montoFacturable: 18500,
      montoNetoAcreditado: 18352,
      comisionesMp: 148,
      moneda: 'ARS',
      descripcion: 'Venta mostrador QR',
      metodoLegible: 'QR',
      paymentTypeId: 'account_money',
      paymentMethodId: 'account_money',
      pointOfInteractionType: 'INSTORE',
      origenMercadoLibre: false,
      etiquetaOrigen: '',
      excluirPorDefectoFacturacion: false,
      estado: 'PENDIENTE'
    },
    {
      id: 'demo-mp-1002',
      dateCreated: hace2Horas,
      dateApproved: hace2Horas,
      status: 'approved',
      montoFacturable: 42000,
      montoNetoAcreditado: 36540,
      comisionesMp: 5460,
      moneda: 'ARS',
      descripcion: 'Pedido ML #200000981234',
      metodoLegible: 'Mercado Libre',
      paymentTypeId: 'credit_card',
      paymentMethodId: 'visa',
      pointOfInteractionType: 'MARKETPLACE',
      origenMercadoLibre: true,
      etiquetaOrigen: MP_ML_WARNING_LABEL,
      excluirPorDefectoFacturacion: true,
      estado: 'PENDIENTE'
    }
  ];
}

/**
 * Normaliza un cobro recibido desde el backend o demo garantizando regla bruto vs neto.
 */
export function normalizarCobroMpFrontend(raw = {}) {
  const id = String(raw?.id ?? '').trim();
  const bruto =
    raw?.montoFacturable !== undefined
      ? parseMontoSeguro(raw.montoFacturable, 0)
      : parseMontoSeguro(raw?.transaction_amount, 0);
  const montoFacturable = Math.round(bruto * 100) / 100;

  const netoRaw =
    raw?.montoNetoAcreditado !== undefined
      ? raw.montoNetoAcreditado
      : raw?.transaction_details?.net_received_amount;
  const montoNetoAcreditado =
    netoRaw !== undefined && netoRaw !== null
      ? Math.round(parseMontoSeguro(netoRaw, montoFacturable) * 100) / 100
      : montoFacturable;

  const comisionesMp =
    raw?.comisionesMp !== undefined
      ? Math.max(0, Math.round(parseMontoSeguro(raw.comisionesMp, 0) * 100) / 100)
      : Math.max(0, Math.round((montoFacturable - montoNetoAcreditado) * 100) / 100);

  const origenMercadoLibre = Boolean(
    raw?.origenMercadoLibre === true ||
      String(raw?.order?.type || '').toLowerCase() === 'mercadolibre' ||
      String(raw?.point_of_interaction?.type || raw?.pointOfInteractionType || '').toLowerCase() ===
        'marketplace' ||
      (raw?.marketplace_owner !== null &&
        raw?.marketplace_owner !== undefined &&
        String(raw.marketplace_owner).trim() !== '' &&
        String(raw.marketplace_owner).trim() !== '0')
  );

  const estadoUp = String(raw?.estado || raw?.state || 'PENDIENTE').trim().toUpperCase();
  const estado =
    estadoUp === 'FACTURADO' || estadoUp === 'DESCARTADO' ? estadoUp : 'PENDIENTE';

  return {
    id,
    dateCreated: String(raw?.dateCreated || raw?.date_created || ''),
    dateApproved: String(raw?.dateApproved || raw?.date_approved || raw?.dateCreated || ''),
    status: String(raw?.status || 'approved'),
    montoFacturable,
    montoNetoAcreditado,
    comisionesMp,
    moneda: String(raw?.moneda || raw?.currency_id || 'ARS'),
    descripcion:
      String(raw?.descripcion || raw?.description || '').trim() ||
      (origenMercadoLibre ? 'Venta Mercado Libre' : 'Cobro Mercado Pago'),
    metodoLegible:
      String(raw?.metodoLegible || '').trim() ||
      (origenMercadoLibre ? 'Mercado Libre' : 'Mercado Pago'),
    origenMercadoLibre,
    etiquetaOrigen: origenMercadoLibre
      ? String(raw?.etiquetaOrigen || MP_ML_WARNING_LABEL)
      : '',
    excluirPorDefectoFacturacion: origenMercadoLibre,
    estado,
    cae: raw?.cae ? String(raw.cae) : '',
    cbteNro: raw?.cbteNro ? String(raw.cbteNro) : '',
    requestId: raw?.requestId ? String(raw.requestId) : '',
    motivoDescarte: raw?.motivoDescarte ? String(raw.motivoDescarte) : ''
  };
}

/**
 * Devuelve únicamente cobros pendientes directos (excluye Mercado Libre por defecto).
 */
export function filtrarCobrosMpSeleccionablesRapido(cobros = []) {
  return (Array.isArray(cobros) ? cobros : [])
    .map(normalizarCobroMpFrontend)
    .filter((c) => c.id && c.estado === 'PENDIENTE' && !c.origenMercadoLibre);
}

/**
 * Construye el mapa de vínculos movimientoId -> mpPaymentId sin alterar cuadernoVentas.js.
 */
function leerMapaVinculosMp(cuitRaw = '', { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${MP_MOV_LINK_PREFIX}${cuit}`;
  const data = isDemo ? leerJsonSessionSeguro(clave, {}) : leerJsonSeguro(clave, {});
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

export function vincularMovimientoCuadernoAMp(
  cuitRaw = '',
  movimientoId = '',
  mpPaymentId = '',
  { isDemo = false } = {}
) {
  const movId = String(movimientoId || '').trim();
  const payId = String(mpPaymentId || '').trim();
  if (!movId || !payId) return false;
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${MP_MOV_LINK_PREFIX}${cuit}`;
  const actual = leerMapaVinculosMp(cuitRaw, { isDemo });
  const siguiente = { ...actual, [movId]: payId };
  if (isDemo) {
    guardarJsonSessionSeguro(clave, siguiente);
  } else {
    guardarJsonSeguro(clave, siguiente);
  }
  return true;
}

export function obtenerMpPaymentIdDeMovimiento(
  cuitRaw = '',
  mov = null,
  { isDemo = false } = {}
) {
  if (!mov || typeof mov !== 'object') return '';
  if (mov.mpPaymentId) return String(mov.mpPaymentId).trim();
  const mapa = leerMapaVinculosMp(cuitRaw, { isDemo });
  const porId = mov.id ? String(mapa[mov.id] || '').trim() : '';
  if (porId) return porId;
  const matchTag = String(mov.detalle || '').match(/\[MP#([A-Za-z0-9_-]+)\]/i);
  return matchTag ? matchTag[1] : '';
}

/**
 * Impide duplicar el mismo mpPaymentId al pasar cobros de Mercado Pago a Caja Rápida.
 */
export function yaExisteCobroMpEnMovimientos(
  movimientos = [],
  mpPaymentId = '',
  { cuit = '', isDemo = false } = {}
) {
  const target = String(mpPaymentId || '').trim();
  if (!target) return false;
  const mapa = cuit ? leerMapaVinculosMp(cuit, { isDemo }) : {};
  return (Array.isArray(movimientos) ? movimientos : []).some((m) => {
    if (!m || typeof m !== 'object') return false;
    if (String(m.mpPaymentId || '').trim() === target) return true;
    if (m.id && String(mapa[m.id] || '').trim() === target) return true;
    const matchTag = String(m.detalle || '').match(/\[MP#([A-Za-z0-9_-]+)\]/i);
    if (matchTag && matchTag[1] === target) return true;
    return false;
  });
}

/**
 * Construye el prefill de Factura C desde un cobro MP usando SIEMPRE el monto BRUTO.
 */
export function construirPrefillFacturaDesdeCobroMp(cobroRaw) {
  const cobro = normalizarCobroMpFrontend(cobroRaw);
  const detalleBase = cobro.descripcion || `Cobro Mercado Pago (${cobro.metodoLegible})`;
  return {
    importe: cobro.montoFacturable,
    descripcion: detalleBase,
    condicionVenta: 'Transferencia / Mercado Pago',
    medioCobro: 'Transferencia / QR',
    mpPaymentId: cobro.id,
    mpPaymentIds: cobro.id ? [cobro.id] : [],
    items: [
      {
        descripcion: detalleBase,
        cantidad: 1,
        precioUnitario: cobro.montoFacturable
      }
    ],
    movimientosIds: []
  };
}

/**
 * Construye el payload para anotar un cobro MP en Caja Rápida usando el monto BRUTO.
 */
export function construirMovimientoCuadernoDesdeCobroMp(cobroRaw, unidadActiva = null) {
  const cobro = normalizarCobroMpFrontend(cobroRaw);
  const desc = cobro.descripcion || `Cobro ${cobro.metodoLegible}`;
  const sufijoTag = cobro.id ? ` [MP#${cobro.id}]` : '';
  return {
    importe: cobro.montoFacturable,
    medioCobro: 'Transferencia / QR',
    detalle: `${desc}${sufijoTag}`,
    mpPaymentId: cobro.id,
    origenMp: true,
    unidadId: unidadActiva?.id || 'U-1',
    unidadExplotacion: unidadActiva?.nombreComercial || 'Local / Comercio',
    tipoUnidad: unidadActiva?.tipo || 'COMERCIO',
    puntoVentaArca: unidadActiva?.puntoVentaArca || 1
  };
}

export function formatearFechaHoraMp(isoStr = '') {
  if (!isoStr) return '';
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return String(isoStr).slice(0, 16);
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(dt);
  } catch {
    return String(isoStr).slice(0, 16);
  }
}
