/**
 * Helpers puros para la integración Mercado Pago OAuth en Caja Rápida.
 * - Siempre utiliza transaction_amount / montoFacturable (BRUTO) para facturación ARCA.
 * - Excluye por defecto cobros provenientes de Mercado Libre para prevenir doble facturación.
 * - Deduplica por mpPaymentId al pasar a Caja Rápida sin tocar cuadernoVentas.js.
 */

import { cleanCUIT, getHoyISO, parseMontoSeguro } from './fiscalCalculations.js';
import { leerMetaFacturaLocal } from './marcaDiseno.js';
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
  const hace4Horas = new Date(ahora.getTime() - 240 * 60 * 1000).toISOString();
  const hoyIso = ahora.toISOString().slice(0, 10);
  const vtoCaeIso = new Date(ahora.getTime() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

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
    },
    {
      id: 'demo-mp-1003',
      dateCreated: hace4Horas,
      dateApproved: hace4Horas,
      status: 'approved',
      montoFacturable: 29500,
      montoNetoAcreditado: 29264,
      comisionesMp: 236,
      moneda: 'ARS',
      descripcion: 'Servicio técnico — QR',
      metodoLegible: 'QR',
      paymentTypeId: 'account_money',
      paymentMethodId: 'account_money',
      pointOfInteractionType: 'INSTORE',
      origenMercadoLibre: false,
      etiquetaOrigen: '',
      excluirPorDefectoFacturacion: false,
      estado: 'FACTURADO',
      cae: '76251224001842',
      cbteNro: '00002-00000018',
      requestId: 'DEMO-REQ-1003',
      invoice: {
        cbteTipo: 11,
        tipoComprobante: 'Factura C',
        ptoVta: 2,
        cbteNro: '00002-00000018',
        cae: '76251224001842',
        caeVto: vtoCaeIso,
        fecha: hoyIso,
        importe: 29500,
        receptorNombre: 'Consumidor Final',
        receptorDocumento: '',
        docTipo: 99,
        docNro: 0,
        condicionIvaReceptorId: 5,
        condicionIvaDescripcion: 'Consumidor Final',
        concepto: 'Servicios',
        conceptoCodigo: 2,
        condicionVenta: 'Transferencia / Mercado Pago',
        descripcion: 'Servicio técnico — QR',
        unidadId: 'U-1',
        unidadExplotacion: 'Servicios / Taller',
        tipoUnidad: 'SERVICIOS',
        requestId: 'DEMO-REQ-1003',
        esPendienteEstudio: false
      },
      creditNote: null,
      previousInvoices: []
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
    motivoDescarte: raw?.motivoDescarte ? String(raw.motivoDescarte) : '',
    invoice: raw?.invoice && typeof raw.invoice === 'object' ? raw.invoice : null,
    creditNote: raw?.creditNote && typeof raw.creditNote === 'object' ? raw.creditNote : null,
    previousInvoices: Array.isArray(raw?.previousInvoices) ? raw.previousInvoices : []
  };
}

function parsearPtoVtaDesdeNumero(nro = '') {
  const m = String(nro || '').trim().match(/^(\d{1,5})-(\d{1,8})$/);
  return m ? Number(m[1]) || 0 : 0;
}

/**
 * Resuelve los metadatos completos de la Factura C (y eventual Nota de Crédito C)
 * vinculada a un cobro de Mercado Pago:
 * 1) Prioriza cobro.invoice (persistido en Redis / Demo).
 * 2) Hace fallback al historial de ventas del cliente (por CAE o PV+número) y meta local.
 * 3) Calcula disponibilidad segura de cada acción del menú contextual.
 */
export function resolverFacturaDeCobroMp(cobroRaw = null, ventas = [], cuit = '') {
  const cobro = normalizarCobroMpFrontend(cobroRaw || {});
  const inv = cobro.invoice || null;
  const caeRef = String(inv?.cae || cobro.cae || '').trim();
  const nroRef = String(inv?.cbteNro || cobro.cbteNro || '').trim();
  const pvRef = Number(inv?.ptoVta) || parsearPtoVtaDesdeNumero(nroRef);

  const listaVentas = Array.isArray(ventas) ? ventas : [];
  const matchVenta =
    listaVentas.find((v) => {
      if (!v || typeof v !== 'object') return false;
      if (caeRef && String(v.cae || '').trim() === caeRef) return true;
      const vNro = String(v.numeroComprobante || '').trim();
      if (nroRef && nroRef !== 'Solicitada' && vNro === nroRef) return true;
      if (pvRef > 0 && nroRef && Number(v.puntoVenta) === pvRef && vNro.endsWith(nroRef.split('-').pop())) {
        return true;
      }
      return false;
    }) || null;

  const metaLocal =
    cuit && (caeRef || nroRef)
      ? leerMetaFacturaLocal(cuit, {
          cae: caeRef,
          numeroComprobante: nroRef,
          id: matchVenta?.id
        })
      : null;

  const esSolicitadaSinEmitir =
    !caeRef &&
    !matchVenta?.cae &&
    (inv?.esPendienteEstudio === true ||
      /^solicitada|pendiente/i.test(nroRef) ||
      (!nroRef && !matchVenta));

  const nroFinal = String(inv?.cbteNro || matchVenta?.numeroComprobante || cobro.cbteNro || '').trim();
  const caeFinal = String(inv?.cae || matchVenta?.cae || metaLocal?.cae || cobro.cae || '').trim();
  const pvFinal =
    Number(inv?.ptoVta || matchVenta?.puntoVenta) || parsearPtoVtaDesdeNumero(nroFinal) || 1;
  const fechaFinal = String(
    inv?.fecha || matchVenta?.fecha || cobro.dateApproved?.slice(0, 10) || getHoyISO()
  ).trim();
  const importeFinal =
    Number(inv?.importe) || Number(matchVenta?.importe) || Number(cobro.montoFacturable) || 0;

  const factura =
    inv || matchVenta || caeFinal || (nroFinal && nroFinal !== 'Solicitada')
      ? {
          id: inv?.ventaId || matchVenta?.id || `MP-FAC-${cobro.id}`,
          tipoComprobante: inv?.tipoComprobante || matchVenta?.tipoComprobante || 'Factura C',
          cbteTipo: Number(inv?.cbteTipo || matchVenta?.cbteTipo || metaLocal?.cbteTipo || 11),
          puntoVenta: pvFinal,
          ptoVta: pvFinal,
          numeroComprobante: nroFinal || 'Solicitada',
          cbteNro: nroFinal || 'Solicitada',
          cae: caeFinal,
          vtoCae: String(inv?.caeVto || matchVenta?.vtoCae || metaLocal?.vtoCae || '').trim(),
          caeVto: String(inv?.caeVto || matchVenta?.vtoCae || metaLocal?.vtoCae || '').trim(),
          fecha: fechaFinal,
          importe: importeFinal,
          receptorNombre: String(
            inv?.receptorNombre || matchVenta?.receptorNombre || metaLocal?.receptorNombre || 'Consumidor Final'
          ).trim(),
          receptorDocumento: String(
            inv?.receptorDocumento || matchVenta?.receptorDocumento || metaLocal?.receptorDocumento || ''
          ).trim(),
          receptorDomicilio: String(
            inv?.receptorDomicilio || matchVenta?.receptorDomicilio || metaLocal?.receptorDomicilio || ''
          ).trim(),
          docTipo: Number(inv?.docTipo ?? matchVenta?.docTipo ?? metaLocal?.docTipo ?? 99),
          docNro: Number(inv?.docNro ?? matchVenta?.docNro ?? metaLocal?.docNro ?? 0),
          condicionIvaReceptorId:
            inv?.condicionIvaReceptorId ??
            matchVenta?.condicionIvaReceptorId ??
            metaLocal?.condicionIvaReceptorId ??
            5,
          condicionIvaDescripcion: String(
            inv?.condicionIvaDescripcion ||
              matchVenta?.condicionIva ||
              metaLocal?.condicionIvaDescripcion ||
              'Consumidor Final'
          ).trim(),
          concepto: String(inv?.concepto || matchVenta?.concepto || metaLocal?.concepto || 'Servicios').trim(),
          conceptoCodigo: Number(inv?.conceptoCodigo || matchVenta?.conceptoCodigo || metaLocal?.conceptoCodigo || 2),
          condicionVenta: String(
            inv?.condicionVenta || matchVenta?.condicionVenta || metaLocal?.condicionVenta || 'Transferencia / Mercado Pago'
          ).trim(),
          descripcion: String(inv?.descripcion || matchVenta?.descripcion || cobro.descripcion || '').trim(),
          unidadId: String(inv?.unidadId || '').trim(),
          unidadExplotacion: String(inv?.unidadExplotacion || matchVenta?.unidadExplotacion || '').trim(),
          tipoUnidad: String(inv?.tipoUnidad || matchVenta?.tipoUnidad || '').trim(),
          _mpPaymentId: cobro.id
        }
      : null;

  const notaCredito = cobro.creditNote || null;
  const yaAnulada = notaCredito?.estado === 'EMITIDA';
  const anulacionPedida = notaCredito?.estado === 'PEDIDA';
  const tieneDatosMinimosFactura = Boolean(
    factura && !esSolicitadaSinEmitir && nroFinal && nroFinal !== 'Solicitada' && pvFinal > 0
  );
  const tieneCaeEmitido = Boolean(factura && caeFinal);

  let motivoNoAnular = '';
  if (yaAnulada) {
    motivoNoAnular = `Ya anulada (NC C ${notaCredito.cbteNro || 'Emitida'})`;
  } else if (anulacionPedida) {
    motivoNoAnular = 'Anulación ya solicitada al estudio';
  } else if (esSolicitadaSinEmitir) {
    motivoNoAnular = 'Factura pendiente de emisión en ARCA';
  } else if (!tieneDatosMinimosFactura) {
    motivoNoAnular = 'Faltan PV o número en el historial';
  }

  const prevList = Array.isArray(cobro.previousInvoices) ? cobro.previousInvoices : [];
  const ultimaAnulacionPrevia = prevList.length > 0 ? prevList[prevList.length - 1] : null;

  return {
    factura,
    notaCredito,
    esSolicitadaSinEmitir,
    yaAnulada,
    anulacionPedida,
    puedeVer: Boolean(factura),
    puedeDescargarPdf: Boolean(tieneDatosMinimosFactura && (tieneCaeEmitido || matchVenta)),
    puedeCompartir: Boolean(factura),
    puedeAnular: Boolean(tieneDatosMinimosFactura && !yaAnulada && !anulacionPedida),
    motivoNoAnular,
    puedeDevolverAPendientes: Boolean(cobro.estado === 'FACTURADO' && yaAnulada),
    previousInvoices: prevList,
    ultimaAnulacionPrevia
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
