/**
 * Cliente unificado Fase 3 hacia `/api/portal/core/*` en `CentroControlGR` (Supabase SSOT):
 * - Pedidos de Facturación y stream de PDF real (`/pedidos`, `/pedidos/[id]/pdf`)
 * - Comprobantes y Gastos + cupo OCR real (`/gastos`, `/gastos/[id]`)
 * - Caja Rápida persistente (`/caja`, `/caja/[id]`)
 *
 * Nunca accede directo a Supabase ni expone service role keys.
 */

import { CORE_API_URL, DEFAULT_CORE_API_URL } from '../config.js';
import { formatArMonthLabel, toArDateIso, toArMmYyyy, toArTimeHm } from './arTime.js';
import { aplicarEstadoCoreAPortalData } from './coreEstadoMerge.js';
import {
  cleanCUIT,
  normalizarCliente
} from './fiscalCalculations.js';
import {
  ESTADOS_FISCALES,
  SUBTIPOS_AJUSTE_EFECTIVO,
  TIPOS_MOVIMIENTO_CUADERNO
} from './cuadernoVentas.js';

function buildCoreAuthHeaders({ cuit, pin, token = '', contentType = false }) {
  const cuitClean = cleanCUIT(cuit);
  const headers = {
    Accept: 'application/json',
    'X-Portal-Cuit': cuitClean
  };
  if (contentType) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${String(token).trim()}`;
  else if (pin) headers['X-Portal-Pin'] = String(pin).trim();
  return headers;
}

function resolveBaseUrl(coreApiUrl) {
  return String(coreApiUrl || CORE_API_URL || DEFAULT_CORE_API_URL)
    .trim()
    .replace(/\/+$/, '');
}

async function coreJsonRequest({
  path,
  method = 'GET',
  cuit,
  pin,
  token = '',
  body = null,
  coreApiUrl,
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  timeoutMs = 12000
}) {
  if (!fetchImpl) return { ok: false, skipped: true, status: 0, error: 'fetch no disponible' };
  const cuitClean = cleanCUIT(cuit);
  const base = resolveBaseUrl(coreApiUrl);
  if (!base || cuitClean.length !== 11 || (!pin && !token)) {
    return { ok: false, skipped: true, status: 0, error: 'Credenciales incompletas' };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers: buildCoreAuthHeaders({ cuit: cuitClean, pin, token, contentType: body !== null }),
      cache: 'no-store',
      ...(body !== null ? { body: JSON.stringify(body) } : {}),
      ...(controller ? { signal: controller.signal } : {})
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.ok !== true) {
      return {
        ok: false,
        status: res.status,
        errorCode: json?.errorCode || json?.code || 'CORE_ERROR',
        error: json?.error || json?.message || `HTTP ${res.status}`,
        data: json
      };
    }
    return { ok: true, status: res.status, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      error: err?.message || 'Error de red consultando GR Estudio Core'
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ============================================================================
// PEDIDOS DE FACTURACIÓN Y PDF REAL
// ============================================================================

export async function fetchPedidosCore({
  cuit,
  pin,
  token = '',
  estado = 'TODOS',
  rango = 'TODOS',
  coreApiUrl,
  fetchImpl
} = {}) {
  const qs = new URLSearchParams();
  if (estado && estado !== 'TODOS') qs.set('estado', estado);
  if (rango && rango !== 'TODOS') qs.set('rango', rango);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await coreJsonRequest({
    path: `/api/portal/core/pedidos${suffix}`,
    method: 'GET',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl
  });
  if (res.ok && !Array.isArray(res.data?.pedidos)) {
    return { ok: false, status: res.status, errorCode: 'CORE_INVALID_CONTRACT', error: 'Contrato inválido' };
  }
  return res;
}

export async function crearPedidoCore({
  cuit,
  pin,
  token = '',
  payload,
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/pedidos',
    method: 'POST',
    cuit,
    pin,
    token,
    body: payload || {},
    coreApiUrl,
    fetchImpl
  });
}

export async function fetchPdfRealPedidoCore({
  pedidoId,
  cuit,
  pin,
  token = '',
  download = false,
  fallbackFilename = '',
  coreApiUrl,
  fetchImpl = typeof fetch === 'function' ? fetch : null
} = {}) {
  if (!fetchImpl || !pedidoId) {
    return { ok: false, status: 400, error: 'Falta pedidoId o fetch.' };
  }
  const base = resolveBaseUrl(coreApiUrl);
  const qs = download ? '?download=1' : '';
  try {
    const res = await fetchImpl(
      `${base}/api/portal/core/pedidos/${encodeURIComponent(String(pedidoId))}/pdf${qs}`,
      {
        method: 'GET',
        headers: buildCoreAuthHeaders({ cuit, pin, token }),
        cache: 'no-store'
      }
    );
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      return {
        ok: false,
        status: res.status,
        errorCode: json?.errorCode || 'PDF_ERROR',
        error: json?.error || `No se pudo descargar el PDF real (HTTP ${res.status}).`
      };
    }
    const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('pdf') && !contentType.includes('octet-stream')) {
      return {
        ok: false,
        status: 502,
        errorCode: 'INVALID_PDF_CONTENT_TYPE',
        error: `El servidor no devolvió un archivo PDF válido (${contentType}).`
      };
    }
    const rawBlob = await res.blob();
    const blob =
      rawBlob && typeof Blob !== 'undefined' && rawBlob instanceof Blob
        ? rawBlob.type === 'application/pdf'
          ? rawBlob
          : new Blob([rawBlob], { type: 'application/pdf' })
        : rawBlob;
    const disp = res.headers?.get?.('content-disposition') || '';
    const mName = disp.match(/filename="?([^";]+)"?/i);
    const filename =
      (mName && mName[1]) ||
      fallbackFilename ||
      `Comprobante_${String(pedidoId).slice(0, 8)}.pdf`;
    return { ok: true, status: 200, blob, filename };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      error: err?.message || 'Error de red descargando PDF real.'
    };
  }
}

export function mapearPedidoCoreAVentaPwa(p = {}) {
  const esNc = String(p.tipo_comprobante || '').toUpperCase() === 'NC_C';
  const estCore = String(p.estado || 'PENDIENTE').toUpperCase();
  const estadoVisible =
    estCore === 'PENDIENTE'
      ? 'Solicitada'
      : estCore === 'EMITIDA'
        ? esNc
          ? 'NC Emitida'
          : 'Emitida'
        : estCore === 'ANULADA'
          ? 'Anulada'
          : 'Cancelada / Rechazada';

  const pdfDriveId = String(p.pdf_drive_id || '').trim();
  const pdfUrlReal =
    String(p.pdf_url_real || '').trim() ||
    (pdfDriveId ? `https://drive.google.com/file/d/${pdfDriveId}/view?usp=sharing` : '');
  const tienePdfReal = Boolean(p.tiene_pdf_real || pdfDriveId || pdfUrlReal);
  const numeroFormateado =
    p.numero_formateado ||
    (p.pto_vta && p.nro_comprobante
      ? `${String(p.pto_vta).padStart(5, '0')}-${String(p.nro_comprobante).padStart(8, '0')}`
      : '');

  return {
    id: p.id,
    corePedidoId: p.id,
    pedidoCoreId: p.id,
    origen: p.origen || 'MANUAL_PLAN_B',
    esManualPlanB: (p.origen || 'MANUAL_PLAN_B') === 'MANUAL_PLAN_B',
    esPendienteEstudio: estCore === 'PENDIENTE',
    unidadId: p.unidad_id || '',
    tipoUnidad: p.tipo_unidad || '',
    unidadExplotacion: p.unidad_nombre || '',
    fecha: p.fecha || '',
    periodo: p.periodo || String(p.fecha || '').slice(0, 7),
    tipoComprobante: esNc ? 'Nota de Crédito C' : 'Factura C',
    cbteTipo: esNc ? 13 : 11,
    numeroComprobante: numeroFormateado,
    puntoVenta: p.pto_vta || null,
    ptoVta: p.pto_vta || null,
    cbteNro: p.nro_comprobante || null,
    nroComprobante: p.nro_comprobante || null,
    cae: p.cae || '',
    caeVto: p.cae_vto || '',
    vtoCae: p.cae_vto || '',
    receptorNombre: p.receptor_nombre || 'Consumidor Final',
    receptorDocumento: p.receptor_doc || '',
    condicionIva: p.receptor_condicion_iva || 'Consumidor Final',
    descripcion: p.concepto || '',
    importe: Number(p.importe || 0),
    medioCobro: p.medio_cobro || '',
    facturaAsociada: p.factura_asociada || '',
    estado: estadoVisible,
    estadoCore: estCore,
    pdfDriveId,
    pdfUrl: pdfUrlReal,
    pdfUrlReal,
    pdfProxyPath: p.pdf_proxy_path || (tienePdfReal && p.id ? `/api/portal/core/pedidos/${p.id}/pdf` : ''),
    tienePdfReal,
    mpPaymentId: p.mp_payment_id || '',
    motivoRechazo: p.motivo_rechazo || '',
    motivoObservacion: p.motivo_rechazo || '',
    observacion: p.motivo_rechazo || ''
  };
}

/**
 * Clasifica de forma canónica los 4 estados de un pedido de facturación en la UI
 * (`PENDIENTE`, `EMITIDA`, `RECHAZADA`, `ANULADA`).
 */
export function resolverEstadoCanonicPedidoUi(item = {}, estadoAnul = null) {
  const estCoreRaw = String(item?.estadoCore || '').trim().toUpperCase();
  const estTexto = String(item?.estado || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (estCoreRaw === 'RECHAZADA' || estTexto.includes('rechaz') || estTexto.includes('cancelad')) {
    return {
      estadoCore: 'RECHAZADA',
      label: 'Cancelada / Rechazada',
      motivo: String(item?.motivoRechazo || item?.motivo_rechazo || item?.observacion || item?.motivoObservacion || '').trim(),
      permitePdf: false,
      tono: 'red'
    };
  }
  if (estCoreRaw === 'ANULADA' || estadoAnul?.anulada || estTexto.includes('anulad')) {
    return {
      estadoCore: 'ANULADA',
      label: estadoAnul?.ncNumero ? `Anulada · NC C ${estadoAnul.ncNumero}` : 'Anulada',
      motivo: String(item?.motivoRechazo || item?.motivo_rechazo || item?.observacion || '').trim(),
      permitePdf: Boolean(item?.cae || item?.tienePdfReal || item?.pdfDriveId),
      tono: 'slate'
    };
  }
  if (estCoreRaw === 'EMITIDA' || estTexto.includes('emitida') || Boolean(item?.cae)) {
    return {
      estadoCore: 'EMITIDA',
      label: 'Emitida con CAE',
      motivo: '',
      permitePdf: true,
      tono: 'emerald'
    };
  }
  return {
    estadoCore: 'PENDIENTE',
    label: 'Solicitada',
    motivo: '',
    permitePdf: false,
    tono: 'amber'
  };
}

export function aplicarPedidosCoreAPortalData(portalData, pedidosCoreList = []) {
  if (!portalData || typeof portalData !== 'object' || !Array.isArray(pedidosCoreList)) {
    return portalData;
  }
  const ventasMapeadas = pedidosCoreList.map(mapearPedidoCoreAVentaPwa);
  return {
    ...portalData,
    ventas: ventasMapeadas,
    pedidosCoreSource: 'gr-estudio-core'
  };
}

// ============================================================================
// COMPROBANTES Y GASTOS + CUPO OCR REAL
// ============================================================================

export async function fetchGastosCore({
  cuit,
  pin,
  token = '',
  periodo = '',
  coreApiUrl,
  fetchImpl
} = {}) {
  const qs = periodo ? `?periodo=${encodeURIComponent(periodo)}` : '';
  const res = await coreJsonRequest({
    path: `/api/portal/core/gastos${qs}`,
    method: 'GET',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl
  });
  if (res.ok && !Array.isArray(res.data?.gastos)) {
    return { ok: false, status: res.status, errorCode: 'CORE_INVALID_CONTRACT', error: 'Contrato inválido' };
  }
  return res;
}

export async function crearGastoCore({
  cuit,
  pin,
  token = '',
  payload,
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/gastos',
    method: 'POST',
    cuit,
    pin,
    token,
    body: payload || {},
    coreApiUrl,
    fetchImpl
  });
}

export async function anularGastoCore({
  gastoId,
  cuit,
  pin,
  token = '',
  motivo = 'Anulado desde la app',
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: `/api/portal/core/gastos/${encodeURIComponent(String(gastoId))}`,
    method: 'DELETE',
    cuit,
    pin,
    token,
    body: { motivo },
    coreApiUrl,
    fetchImpl
  });
}

export function mapearGastoCoreAPwa(g = {}) {
  const imp = String(g.imputacion || 'GASTO_NEGOCIO').toUpperCase();
  const clasificacion =
    imp === 'MERCADERIA'
      ? 'Compra / Proveedor'
      : imp === 'PERSONAL'
        ? 'Gasto personal'
        : imp === 'BIEN_USO'
          ? 'Bien de uso'
          : 'Gasto operativo';

  return {
    id: g.id,
    gastoCoreId: g.id,
    origen: g.origen || 'OCR',
    fecha: g.fecha || '',
    periodo: g.periodo || String(g.fecha || '').slice(0, 7),
    tipoComprobante:
      g.origen === 'HONORARIO_AUTO'
        ? 'Honorarios Profesionales'
        : g.categoria || 'Comprobante',
    numeroComprobante: g.numero_comprobante || '',
    proveedor: g.proveedor || 'Sin especificar',
    categoria: g.categoria || clasificacion,
    categoriaGasto: g.origen === 'HONORARIO_AUTO' ? 'Honorarios Profesionales' : clasificacion,
    clasificacion,
    imputacion: imp,
    importe: Number(g.importe || 0),
    total: Number(g.importe || 0),
    consumeCuotaOcr: Boolean(g.consume_cuota_ocr),
    estado: String(g.estado || 'ACTIVO').toUpperCase() === 'ANULADO' ? 'Anulado' : 'Registrado',
    driveFileId: g.drive_file_id || '',
    pdfUrl: g.pdf_url || '',
    observacion: g.anulado_motivo || ''
  };
}

export function aplicarGastosCoreAPortalData(portalData, gastosResponseData) {
  if (
    !portalData ||
    typeof portalData !== 'object' ||
    !gastosResponseData ||
    !Array.isArray(gastosResponseData.gastos)
  ) {
    return portalData;
  }

  const activos = gastosResponseData.gastos
    .filter((g) => String(g.estado || 'ACTIVO').toUpperCase() === 'ACTIVO')
    .map(mapearGastoCoreAPwa);

  const cupo = gastosResponseData.cupo_ocr || null;
  const prevPlanInfo = portalData.planInfo || portalData.cliente?.planInfo || {};
  const maxGastos = cupo
    ? cupo.ilimitado
      ? null
      : Number(cupo.max_gastos_ocr ?? 0)
    : prevPlanInfo.limites?.maxGastosMes;

  const nextPlanInfo = cupo
    ? {
        ...prevPlanInfo,
        limites: {
          ...(prevPlanInfo.limites || {}),
          maxGastosMes: maxGastos
        },
        usoMes: {
          ...(prevPlanInfo.usoMes || {}),
          gastosMes: Number(cupo.usados_mes ?? 0)
        }
      }
    : prevPlanInfo;

  return {
    ...portalData,
    comprasGastos: activos,
    gastosCoreTotales: gastosResponseData.totales || null,
    gastosCoreCupoOcr: cupo,
    planInfo: nextPlanInfo,
    cliente: portalData.cliente
      ? { ...portalData.cliente, planInfo: nextPlanInfo }
      : portalData.cliente
  };
}

// ============================================================================
// CAJA RÁPIDA PERSISTENTE (caja_movimientos)
// ============================================================================

export async function fetchCajaCore({
  cuit,
  pin,
  token = '',
  desde = '',
  hasta = '',
  coreApiUrl,
  fetchImpl
} = {}) {
  const qs = new URLSearchParams();
  if (desde) qs.set('desde', desde);
  if (hasta) qs.set('hasta', hasta);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await coreJsonRequest({
    path: `/api/portal/core/caja${suffix}`,
    method: 'GET',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl
  });
  if (res.ok && !Array.isArray(res.data?.movimientos)) {
    return { ok: false, status: res.status, errorCode: 'CORE_INVALID_CONTRACT', error: 'Contrato inválido' };
  }
  return res;
}

export async function crearCajaMovimientoCore({
  cuit,
  pin,
  token = '',
  payload,
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/caja',
    method: 'POST',
    cuit,
    pin,
    token,
    body: payload || {},
    coreApiUrl,
    fetchImpl
  });
}

export async function actualizarCajaMovimientoCore({
  movId,
  cuit,
  pin,
  token = '',
  patch,
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: `/api/portal/core/caja/${encodeURIComponent(String(movId))}`,
    method: 'PATCH',
    cuit,
    pin,
    token,
    body: patch || {},
    coreApiUrl,
    fetchImpl
  });
}

function mapearMedioCoreACuaderno(medioRaw) {
  const m = String(medioRaw || '').toUpperCase();
  if (m === 'TRANSFERENCIA_QR') return 'Transferencia / QR';
  if (m === 'TARJETA') return 'Tarjeta';
  if (m === 'FIADO') return 'A cobrar / Fiado';
  return 'Efectivo';
}

export function mapearMedioCuadernoACore(medioRaw) {
  const s = String(medioRaw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s.includes('FIADO') || s.includes('COBRAR')) return 'FIADO';
  if (s.includes('TARJETA')) return 'TARJETA';
  if (s.includes('TRANSF') || s.includes('QR') || s.includes('DIGITAL') || s.includes('MP')) {
    return 'TRANSFERENCIA_QR';
  }
  return 'EFECTIVO';
}

/**
 * Convierte `caja_movimientos` de Postgres al formato exacto esperado por `CajaRapidaPanel`
 * y `calcularResumenFinancieroInicio` (garantizando cuadre exacto sin doble conteo).
 */
export function mapearCajaCoreAMovimientosCuaderno(movimientosCore = []) {
  if (!Array.isArray(movimientosCore)) return [];
  return movimientosCore
    .filter((m) => m && m.anulado !== true)
    .map((m) => {
      const tipoCore = String(m.tipo || 'VENTA').toUpperCase();
      const esAjuste = tipoCore === 'INGRESO_CAMBIO' || tipoCore === 'RETIRO_EFECTIVO';
      // Sprint 1 P0-08: Convertir siempre TIMESTAMPTZ UTC a hora Argentina (UTC-3)
      const fechaIso = m.fecha_hora ? toArDateIso(m.fecha_hora) : '';
      const horaTxt = m.fecha_hora ? toArTimeHm(m.fecha_hora) : '00:00';
      const estCore = String(m.estado_facturacion || 'SIN_FACTURAR').toUpperCase();

      let estadoFiscal = ESTADOS_FISCALES.ANOTADO_CUADERNO;
      if (esAjuste) {
        estadoFiscal = ESTADOS_FISCALES.AJUSTE_EFECTIVO;
      } else if (estCore === 'FACTURADA') {
        estadoFiscal = ESTADOS_FISCALES.FACTURADO_ARCA;
      } else if (estCore === 'PEDIDA') {
        estadoFiscal = ESTADOS_FISCALES.FACTURA_PEDIDA;
      } else if (String(m.medio_cobro || '').toUpperCase() === 'FIADO') {
        estadoFiscal = ESTADOS_FISCALES.FIADO_PENDIENTE;
      }

      return {
        id: m.id,
        coreId: m.id,
        coreCajaId: m.id,
        pedidoId: m.pedido_id || null,
        unidadId: m.unidad_id || '',
        fecha: fechaIso,
        hora: horaTxt,
        creadoEn: m.fecha_hora || '',
        tipoMovimiento: esAjuste
          ? TIPOS_MOVIMIENTO_CUADERNO.AJUSTE_EFECTIVO
          : TIPOS_MOVIMIENTO_CUADERNO.VENTA,
        subtipoAjuste:
          tipoCore === 'INGRESO_CAMBIO'
            ? SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO
            : tipoCore === 'RETIRO_EFECTIVO'
              ? SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA
              : null,
        descripcion: m.descripcion || '',
        detalle: m.descripcion || '',
        importe: Number(m.importe || 0),
        medioCobro: mapearMedioCoreACuaderno(m.medio_cobro),
        estadoFiscal,
        estadoFacturacionCore: estCore,
        cierreId: m.cierre_id || null,
        observacion: m.observacion || ''
      };
    });
}

// ============================================================================
// UNIDADES DE EXPLOTACIÓN (1u / 2u / 3u — COMERCIO | SERVICIOS | ALQUILER)
// ============================================================================

export async function fetchUnidadesCore({
  cuit,
  pin,
  token = '',
  coreApiUrl,
  fetchImpl
} = {}) {
  const res = await coreJsonRequest({
    path: '/api/portal/core/unidades',
    method: 'GET',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl
  });
  if (res.ok && !Array.isArray(res.data?.unidades)) {
    return { ok: false, status: res.status, errorCode: 'CORE_INVALID_CONTRACT', error: 'Contrato inválido' };
  }
  return res;
}

export async function crearUnidadCore({
  cuit,
  pin,
  token = '',
  payload,
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/unidades',
    method: 'POST',
    cuit,
    pin,
    token,
    body: payload || {},
    coreApiUrl,
    fetchImpl
  });
}

export async function actualizarUnidadCore({
  cuit,
  pin,
  token = '',
  payload,
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/unidades',
    method: 'PATCH',
    cuit,
    pin,
    token,
    body: payload || {},
    coreApiUrl,
    fetchImpl
  });
}

export async function eliminarUnidadCore({
  unidadId,
  cuit,
  pin,
  token = '',
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: `/api/portal/core/unidades?id=${encodeURIComponent(String(unidadId || ''))}`,
    method: 'DELETE',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl
  });
}

export function mapearUnidadesCoreAPwa(unidadesCore = []) {
  if (!Array.isArray(unidadesCore)) return [];
  return unidadesCore
    .filter((u) => u && u.activa !== false)
    .map((u, idx) => {
      const rubroRaw = String(u.tipo || 'SERVICIOS').trim().toUpperCase();
      const rubroCore =
        rubroRaw === 'COMERCIO'
          ? 'COMERCIO'
          : rubroRaw === 'ALQUILER' || rubroRaw === 'ALQUILERES'
            ? 'ALQUILER'
            : 'SERVICIOS';
      const esAlquiler = rubroCore === 'ALQUILER';
      return {
        id: String(u.id || `U-${idx + 1}`),
        coreUnidadId: u.id || null,
        nombreComercial: String(u.nombre || `Unidad ${idx + 1}`).trim(),
        tipo: rubroCore,
        rubroCore,
        puntoVentaArca: Math.max(1, Number(u.punto_venta_arca || 1)),
        esPrincipal: Boolean(u.es_principal),
        superficieM2: esAlquiler ? 0 : Number(u.superficie_m2 || 0),
        energiaKwh: esAlquiler ? 0 : Number(u.energia_kwh || 0),
        alquilerAnual: esAlquiler ? 0 : Number(u.alquiler_anual || 0),
        locadorExclusivoReli: esAlquiler ? Boolean(u.locador_exclusivo_reli) : false
      };
    });
}

// ============================================================================
// DOCUMENTOS VIGENTES, VEP, F.184, F.152/CUR Y ALERTAS DFE (gr-estudio-core)
// ============================================================================

export async function fetchDocumentosCore({
  cuit,
  pin,
  token = '',
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/documentos',
    method: 'GET',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl
  });
}

export async function solicitarDocumentoCore({
  cuit,
  pin,
  token = '',
  payload,
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/documentos/solicitar',
    method: 'POST',
    cuit,
    pin,
    token,
    body: payload || {},
    coreApiUrl,
    fetchImpl
  });
}

export async function fetchArchivoDocumentoCore({
  docId,
  cuit,
  pin,
  token = '',
  download = false,
  fallbackFilename = '',
  coreApiUrl,
  fetchImpl = typeof fetch === 'function' ? fetch : null
} = {}) {
  if (!fetchImpl || !docId) {
    return { ok: false, status: 400, error: 'Falta docId o fetch.' };
  }
  const base = resolveBaseUrl(coreApiUrl);
  const qs = download ? '?download=1' : '';
  try {
    const res = await fetchImpl(
      `${base}/api/portal/core/documentos/${encodeURIComponent(String(docId))}/archivo${qs}`,
      {
        method: 'GET',
        headers: buildCoreAuthHeaders({ cuit, pin, token }),
        cache: 'no-store'
      }
    );
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      return {
        ok: false,
        status: res.status,
        errorCode: json?.errorCode || 'DOC_DOWNLOAD_ERROR',
        error: json?.error || `No se pudo descargar el documento real (HTTP ${res.status}).`
      };
    }
    const contentType = String(res.headers?.get?.('content-type') || 'application/pdf').toLowerCase();
    const rawBlob = await res.blob();
    const blob =
      rawBlob && typeof Blob !== 'undefined' && rawBlob instanceof Blob
        ? rawBlob.type
          ? rawBlob
          : new Blob([rawBlob], { type: contentType })
        : rawBlob;
    const disp = res.headers?.get?.('content-disposition') || '';
    const mName = disp.match(/filename="?([^";]+)"?/i);
    const filename =
      (mName && mName[1]) ||
      fallbackFilename ||
      `Documento_${String(docId).slice(0, 8)}.pdf`;
    return { ok: true, status: 200, blob, filename, contentType };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      error: err?.message || 'Error de red descargando archivo desde Drive.'
    };
  }
}

function isoDateToArDdMmYyyy(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = toArDateIso(s);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

export function aplicarDocumentosCoreAPortalData(portalData, docsData) {
  if (!portalData || typeof portalData !== 'object' || !docsData || docsData.ok !== true) {
    return portalData;
  }

  const constanciasBloqueadas = Boolean(docsData.bloqueos?.constancias);
  const dfeBloqueado = Boolean(docsData.bloqueos?.alertas_dfe);

  const mapDocVigente = (raw, extra = {}) => {
    if (!raw || typeof raw !== 'object') return null;
    const proxyOrDrive = String(raw.archivo_proxy_path || raw.drive_url || '').trim();
    const esVigente =
      typeof raw.vigente === 'boolean'
        ? raw.vigente
        : String(raw.estado || '').toUpperCase() === 'VIGENTE' && Boolean(proxyOrDrive);
    const fechaAr = isoDateToArDdMmYyyy(raw.fecha_emision);
    const vigenciaAr = isoDateToArDdMmYyyy(raw.fecha_vigencia);
    return {
      ...raw,
      id: raw.id || '',
      docId: raw.id || '',
      vigente: esVigente,
      vencida: Boolean(raw.vencida),
      disponible: Boolean(proxyOrDrive),
      url: proxyOrDrive,
      urlPdf: proxyOrDrive,
      downloadUrl: proxyOrDrive,
      urlDescarga: proxyOrDrive,
      fechaEmision: fechaAr,
      fechaActualizacion: fechaAr,
      fechaVigencia: vigenciaAr,
      solicitudPendiente: String(raw.estado || '').toUpperCase() === 'SOLICITADO',
      ...extra
    };
  };

  const constanciaNorm = constanciasBloqueadas
    ? null
    : mapDocVigente(docsData.constancia_inscripcion);
  const f184Norm = constanciasBloqueadas
    ? null
    : mapDocVigente(docsData.f184, { motivo: docsData.f184?.motivo || '' });
  const f152Norm = constanciasBloqueadas
    ? null
    : mapDocVigente(docsData.f152, {
        tipoCredencial:
          String(docsData.f152?.tipo_credencial || 'F152').toUpperCase() === 'F1520'
            ? 'F1520'
            : 'F152',
        cur: String(docsData.f152?.cur || '').replace(/\D/g, '')
      });

  const nextDocsVigentes = {
    constanciaInscripcion: constanciaNorm,
    f184: f184Norm,
    f152: f152Norm,
    constanciasBloqueadas
  };

  // Normalizar VEP actual y distinguirlo en 3 estados claros: SIN_VEP | VEP_DISPONIBLE | PAGADO
  const vepRaw = docsData.vep_actual || null;
  const vepProxyOrUrl = vepRaw ? String(vepRaw.archivo_proxy_path || vepRaw.pdf_url || '').trim() : '';
  const vepEstadoCore = String(vepRaw?.estado || '').toUpperCase();
  const vepEstadoVisual =
    vepEstadoCore === 'PAGADO'
      ? 'PAGADO'
      : vepProxyOrUrl
        ? 'VEP_DISPONIBLE'
        : 'SIN_VEP';

  const vepDisponibleNorm =
    vepRaw && vepProxyOrUrl
      ? {
          id: vepRaw.id || '',
          docId: vepRaw.doc_id || (vepRaw.id ? `vep:${vepRaw.id}` : ''),
          periodo: vepRaw.periodo_mm_yyyy || toArMmYyyy(vepRaw.periodo),
          periodoYm: vepRaw.periodo || '',
          periodoLabel: vepRaw.periodo_label || formatArMonthLabel(vepRaw.periodo),
          importe: Number(vepRaw.importe || 0),
          estado: vepEstadoCore || 'PENDIENTE',
          estadoVisual: vepEstadoVisual,
          impuesto: 'Monotributo',
          urlPdf: vepProxyOrUrl,
          urlVista: vepProxyOrUrl,
          downloadUrl: vepProxyOrUrl,
          urlDescarga: vepProxyOrUrl
        }
      : null;

  const historialVepNorm = Array.isArray(docsData.historial_vep)
    ? docsData.historial_vep.map((h) => {
        const hVepUrl = String(h.archivo_proxy_path || h.pdf_url || '').trim();
        const hPagoUrl = String(h.comprobante_pago_proxy_path || h.comprobante_pago_url || '').trim();
        const hEstado = String(h.estado || 'PENDIENTE').toUpperCase();
        const hVisual =
          hEstado === 'PAGADO' ? 'PAGADO' : hVepUrl ? 'VEP_DISPONIBLE' : 'SIN_VEP';
        const perMmYyyy = h.periodo_mm_yyyy || toArMmYyyy(h.periodo);
        return {
          id: h.id || h.periodo,
          periodo: perMmYyyy,
          periodoYm: h.periodo || '',
          periodoLabel: h.periodo_label || formatArMonthLabel(h.periodo),
          importe: Number(h.importe || 0),
          estado: hEstado,
          estadoPago: hEstado === 'PAGADO' ? 'PAGADO' : 'PENDIENTE',
          estadoVisual: hVisual,
          estadoLabel:
            hVisual === 'PAGADO'
              ? 'Pagado'
              : hVisual === 'VEP_DISPONIBLE'
                ? 'VEP listo para pagar'
                : 'Sin VEP',
          vep: hVepUrl
            ? {
                docId: h.doc_id || (h.id ? `vep:${h.id}` : ''),
                url: hVepUrl,
                urlPdf: hVepUrl,
                downloadUrl: hVepUrl
              }
            : null,
          comprobantePago: hPagoUrl
            ? {
                docId: h.id ? `vep-pago:${h.id}` : '',
                url: hPagoUrl,
                urlPdf: hPagoUrl,
                downloadUrl: hPagoUrl,
                medioPago: String(h.metadata?.medio_pago || 'VEP')
              }
            : null
        };
      })
    : portalData.historialVep || [];

  const ultPagoRaw = docsData.ultima_constancia_pago || null;
  const ultPagoUrl = ultPagoRaw
    ? String(ultPagoRaw.archivo_proxy_path || ultPagoRaw.drive_url || '').trim()
    : '';
  const ultimaConstanciaPagoNorm =
    ultPagoRaw && ultPagoUrl
      ? {
          id: ultPagoRaw.id || '',
          docId: ultPagoRaw.id || '',
          periodo: ultPagoRaw.periodo_mm_yyyy || toArMmYyyy(ultPagoRaw.periodo),
          periodoYm: ultPagoRaw.periodo || '',
          url: ultPagoUrl,
          urlPdf: ultPagoUrl,
          downloadUrl: ultPagoUrl
        }
      : null;

  const alertasNorm = dfeBloqueado
    ? []
    : Array.isArray(docsData.alertas_dfe)
      ? docsData.alertas_dfe.map((a) => ({
          id: a.id || `dfe-${Date.now()}`,
          titulo: a.asunto || a.titulo || 'Notificación ARCA / DFE',
          origen: a.organismo || a.origen || 'ARCA / DFE',
          fecha: a.fecha_notificacion
            ? toArDateIso(a.fecha_notificacion)
            : a.created_at
              ? toArDateIso(a.created_at)
              : '',
          detalle: a.detalle || '',
          prioridad: a.prioridad || 'MEDIA',
          leida: Boolean(a.leida)
        }))
      : portalData.alertasArca || [];

  const solicitudesNorm = Array.isArray(docsData.solicitudes)
    ? docsData.solicitudes.map((d) => {
        const docUrl = String(d.archivo_proxy_path || d.drive_url || '').trim();
        const estUp = String(d.estado || '').toUpperCase();
        return {
          id: d.id || '',
          docId: d.id || '',
          tipo: d.tipo,
          tipoTramite: d.metadata?.tipo_tramite_solicitado || d.tipo,
          periodo: d.periodo_mm_yyyy || (d.periodo ? toArMmYyyy(d.periodo) : ''),
          fecha: d.fecha_emision || (d.solicitado_at ? toArDateIso(d.solicitado_at) : ''),
          fechaEmision: isoDateToArDdMmYyyy(d.fecha_emision),
          estado: estUp === 'VIGENTE' ? 'Enviado' : estUp === 'SOLICITADO' ? 'Solicitado' : d.estado,
          pdfUrl: docUrl,
          urlVista: docUrl,
          urlDescarga: docUrl,
          observacion: d.observacion || ''
        };
      })
    : portalData.solicitudesTramites || [];

  const nextCliente = portalData.cliente
    ? {
        ...portalData.cliente,
        Estado_Pago: vepEstadoCore === 'PAGADO' ? 'PAGADO' : 'PENDIENTE',
        Estado_VEP_Mes: vepEstadoCore || portalData.cliente.Estado_VEP_Mes || 'PENDIENTE',
        vepEstadoVisual,
        vepDisponible: vepDisponibleNorm,
        VEP_Actual_Link: vepProxyOrUrl,
        VEP_Actual_Doc_Id: vepRaw?.doc_id || '',
        constanciaDisponible: constanciaNorm,
        ...(constanciaNorm
          ? {
              Constancia: constanciaNorm.urlPdf || portalData.cliente.Constancia,
              Constancia_Doc_Id: constanciaNorm.id || ''
            }
          : {})
      }
    : portalData.cliente;

  return {
    ...portalData,
    cliente: nextCliente,
    documentosCore: docsData,
    documentosVigentes: nextDocsVigentes,
    historialVep: historialVepNorm,
    ultimaConstanciaPago: ultimaConstanciaPagoNorm,
    alertasArca: alertasNorm,
    solicitudesTramites: solicitudesNorm
  };
}

// ============================================================================
// BOOTSTRAP UNIFICADO Y CONSENTIMIENTO LEGAL (FIN DE DEPENDENCIA GAS EN LOGIN)
// ============================================================================

export async function fetchBootstrapCore({
  cuit,
  pin,
  token = '',
  coreApiUrl,
  fetchImpl,
  timeoutMs = 14000
} = {}) {
  const res = await coreJsonRequest({
    path: '/api/portal/core/bootstrap',
    method: 'GET',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl,
    timeoutMs
  });
  if (
    res.ok &&
    (!res.data ||
      typeof res.data !== 'object' ||
      !res.data.estado ||
      res.data.estado.ok !== true)
  ) {
    return {
      ok: false,
      status: res.status,
      errorCode: 'CORE_INVALID_CONTRACT',
      error: 'Contrato inválido en /api/portal/core/bootstrap'
    };
  }
  return res;
}

export async function fetchConsentimientoCore({
  cuit,
  pin,
  token = '',
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/consentimiento',
    method: 'GET',
    cuit,
    pin,
    token,
    coreApiUrl,
    fetchImpl
  });
}

export async function registrarConsentimientoCoreApi({
  cuit,
  pin,
  token = '',
  payload = {},
  coreApiUrl,
  fetchImpl
} = {}) {
  return coreJsonRequest({
    path: '/api/portal/core/consentimiento',
    method: 'POST',
    cuit,
    pin,
    token,
    body: payload,
    coreApiUrl,
    fetchImpl
  });
}

/**
 * Construye el objeto completo `portalData` exclusivamente a partir de
 * `GET /api/portal/core/bootstrap` (GR Estudio Core / Supabase PostgreSQL),
 * sin realizar ninguna llamada a Google Apps Script.
 */
export function construirPortalDataDesdeBootstrapCore(bootstrapData = null) {
  if (!bootstrapData || bootstrapData.ok !== true || !bootstrapData.estado) {
    return null;
  }

  const estado = bootstrapData.estado;
  const cliEstado = estado.cliente || {};
  const perfil = bootstrapData.cliente_perfil || {};
  const unidadesList = Array.isArray(bootstrapData.unidades) ? bootstrapData.unidades : [];
  const unidadPrincipal =
    unidadesList.find((u) => u && u.es_principal) || unidadesList[0] || null;
  const actividadDerivada =
    String(perfil.actividad_principal || '').trim() ||
    (unidadPrincipal?.tipo === 'COMERCIO'
      ? 'Comercio / Venta de Bienes'
      : unidadPrincipal?.tipo === 'ALQUILER'
        ? 'Servicios - Locación Inmuebles'
        : 'Servicios');

  const clienteBase = normalizarCliente({
    CUIT: cliEstado.cuit || perfil.cuit || '',
    Cliente: cliEstado.razon_social || perfil.razon_social || 'Contribuyente',
    Categoria_Actual: cliEstado.categoria_monotributo || perfil.categoria_monotributo || 'A',
    Actividad: actividadDerivada,
    aplicaIibbUnificado: perfil.es_monotributo_unificado_salta ? 'SI' : 'NO',
    Dia_Vencimiento: 20,
    Total_Ventas_Facturadas: 0,
    Total_Compras_Gastos: 0,
    Total_Gastos_Personales: 0,
    Estado_Pago: 'PENDIENTE',
    planesComparativa: Array.isArray(bootstrapData.planes_comparativa)
      ? bootstrapData.planes_comparativa
      : null
  });

  const consentRaw = bootstrapData.consentimiento || null;
  const consentimiento =
    consentRaw && typeof consentRaw === 'object'
      ? {
          requerido: consentRaw.requerido !== false && !consentRaw.aceptado,
          aceptado: Boolean(consentRaw.aceptado),
          estado: String(consentRaw.estado || (consentRaw.aceptado ? 'ACEPTADO' : 'PENDIENTE')),
          versionVigente: String(consentRaw.versionVigente || 'v2.1'),
          versionAceptada: consentRaw.versionAceptada || null,
          fechaAceptacion: consentRaw.fechaAceptacion || null,
          fechaRevocacion: consentRaw.fechaRevocacion || null,
          pdfUrl: consentRaw.pdfUrl || null
        }
      : {
          requerido: true,
          aceptado: false,
          estado: 'PENDIENTE',
          versionVigente: 'v2.1',
          versionAceptada: null,
          fechaAceptacion: null,
          fechaRevocacion: null,
          pdfUrl: null
        };

  let portalData = {
    coreSource: 'gr-estudio-core',
    bootstrapCore: true,
    _pendienteValidacionCore: false,
    cliente: clienteBase,
    planInfo: null,
    planConfig: null,
    planEfectivo: null,
    planesComparativa: Array.isArray(bootstrapData.planes_comparativa)
      ? bootstrapData.planes_comparativa
      : null,
    consentimiento,
    resumen12Meses: {
      ventasAcumuladas: 0,
      comprasGastosAcumulados: 0,
      ultimaActualizacion: toArTimeHm(bootstrapData.fetched_at || new Date().toISOString())
    },
    ventas: [],
    comprasGastos: [],
    alertasArca: [],
    solicitudesTramites: [],
    documentosVigentes: null,
    historialVep: [],
    ultimaConstanciaPago: null,
    novedades: Array.isArray(bootstrapData.novedades) ? bootstrapData.novedades : []
  };

  portalData = aplicarEstadoCoreAPortalData(portalData, estado);

  if (Array.isArray(bootstrapData.pedidos)) {
    portalData = aplicarPedidosCoreAPortalData(portalData, bootstrapData.pedidos);
  }
  if (Array.isArray(bootstrapData.gastos)) {
    portalData = aplicarGastosCoreAPortalData(portalData, {
      gastos: bootstrapData.gastos,
      totales: bootstrapData.gastos_totales || null,
      cupo_ocr: bootstrapData.cupo_ocr || null
    });
  }
  if (Array.isArray(bootstrapData.caja)) {
    portalData = {
      ...portalData,
      cajaCoreMovimientos: mapearCajaCoreAMovimientosCuaderno(bootstrapData.caja),
      cajaCoreResumen: bootstrapData.caja_resumen || null
    };
  }
  if (Array.isArray(bootstrapData.unidades)) {
    const unidadesMapped = mapearUnidadesCoreAPwa(bootstrapData.unidades);
    const uMeta = bootstrapData.unidades_meta || {};
    portalData = {
      ...portalData,
      unidadesCore: unidadesMapped,
      unidadesCoreMeta: {
        usadas: uMeta.usadas ?? unidadesMapped.length,
        maxUnidades: uMeta.max_unidades ?? Number(cliEstado.max_unidades || 0),
        puedeAgregar: Boolean(uMeta.puede_agregar),
        planSugerido: uMeta.plan_sugerido ?? null
      },
      cliente: portalData.cliente
        ? {
            ...portalData.cliente,
            unidadesExplotacion: unidadesMapped
          }
        : portalData.cliente
    };
  }
  if (bootstrapData.documentos && typeof bootstrapData.documentos === 'object') {
    portalData = aplicarDocumentosCoreAPortalData(portalData, bootstrapData.documentos);
  }

  portalData._pendienteValidacionCore = false;
  return portalData;
}
