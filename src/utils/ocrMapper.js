/**
 * ============================================================================
 * MAPEO Y NORMALIZACIÓN DE RESPUESTA OCR (analyzeReceipt)
 * ============================================================================
 * Tolera variantes de nombres de campos devueltos por IA / Apps Script y
 * normaliza fechas (YYYY-MM-DD), N° de comprobante (0000-00000000), importes,
 * clasificación y datos fiscales detallados.
 */

import {
  limpiarFechasLargasEnTexto,
  normalizarTextoSinAcentos,
  parseMontoSeguro
} from './fiscalCalculations.js';

export const DEFAULT_JURISDICCION_IIBB = '917 - Salta';

export const ENTIDADES_EXTRACTO_RAPIDAS = [
  'Mercado Pago',
  'Banco Macro',
  'Banco Nación',
  'Otro'
];

export function obtenerOpcionesMesExtracto(fechaReferencia = new Date()) {
  const base = fechaReferencia instanceof Date && !Number.isNaN(fechaReferencia.getTime())
    ? fechaReferencia
    : new Date();
  const anioActual = base.getFullYear();
  const mesIdxActual = base.getMonth(); // 0..11

  const construir = (offsetMes, etiquetaCorta) => {
    const d = new Date(anioActual, mesIdxActual + offsetMes, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const periodo = `${y}-${m}`;
    let nombreMes = `${m}/${y}`;
    try {
      const raw = new Intl.DateTimeFormat('es-AR', {
        month: 'long',
        year: 'numeric'
      }).format(d);
      if (raw) nombreMes = raw.charAt(0).toUpperCase() + raw.slice(1);
    } catch {
      // Fallback
    }
    return {
      periodo,
      label: nombreMes,
      etiquetaCorta,
      fechaReferenciaISO: `${periodo}-01`
    };
  };

  return [
    construir(-1, 'Mes anterior'),
    construir(0, 'Mes actual')
  ];
}

export function esResumenBancarioOMercadoPago(gasto = {}) {
  if (!gasto || typeof gasto !== 'object') return false;
  if (String(gasto.tipoOperacion || '').trim().toUpperCase() === 'CONCILIACION') return true;
  const texto = normalizarTextoSinAcentos(
    [gasto.clasificacion, gasto.categoriaGasto, gasto.tipoComprobante]
      .filter(Boolean)
      .join(' ')
  );
  return (
    texto.includes('resumen bancario') ||
    texto.includes('mercado pago') ||
    texto.includes('extracto bancario')
  );
}

export const CLASIFICACIONES_COMPROBANTE = [
  'Compra / Proveedor',
  'Gasto operativo',
  'Resumen Bancario / Mercado Pago',
  'Pago VEP / Monotributo',
  'Pago Honorarios',
  'Ticket / Otro'
];

export const CLASIFICACIONES_GASTOS_COMUNES = [
  'Compra / Proveedor',
  'Gasto operativo',
  'Resumen Bancario / Mercado Pago',
  'Ticket / Otro'
];

export function obtenerEtiquetaVisibleClasificacion(item = '') {
  if (item === 'Compra / Proveedor') return 'Compra de mercadería';
  if (item === 'Gasto operativo') return 'Gastos del negocio';
  return String(item || '');
}

export function obtenerClasificacionGastoPorUnidad(unidadActiva = null, cliente = null) {
  const tipoUnidad = String(unidadActiva?.tipo || '').trim().toUpperCase();
  if (tipoUnidad === 'COMERCIO') return 'Compra / Proveedor';
  if (tipoUnidad === 'SERVICIOS') return 'Gasto operativo';
  return cliente?.esVentaBienes ? 'Compra / Proveedor' : 'Gasto operativo';
}

export function normalizarClasificacionOcr(valor, contexto = {}) {
  const combinado = [
    valor,
    contexto.categoria,
    contexto.tipoComprobante,
    contexto.tipoOperacion,
    contexto.proveedor,
    contexto.observacion
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!combinado.trim()) return '';

  if (valor) {
    const exacta = CLASIFICACIONES_COMPROBANTE.find(
      (c) => c.toLowerCase() === String(valor).trim().toLowerCase()
    );
    if (exacta) return exacta;
  }

  if (/\bvep\b|monotributo|volante electr[oó]nico/i.test(combinado)) {
    return 'Pago VEP / Monotributo';
  }
  if (/conciliaci[oó]n|extracto|resumen\s+bancar|mercado\s*pago|resumen\s+de\s+cuenta/i.test(combinado)) {
    return 'Resumen Bancario / Mercado Pago';
  }
  if (/honorario/i.test(combinado)) {
    return 'Pago Honorarios';
  }
  if (/ticket|consumo|recibo/i.test(String(valor || contexto.tipoComprobante || '').toLowerCase())) {
    return 'Ticket / Otro';
  }
  if (/compra|proveedor|mercader/i.test(String(valor || contexto.tipoOperacion || '').toLowerCase())) {
    return 'Compra / Proveedor';
  }
  if (/gasto|servicio|internet|luz|gas|agua|telefon|alquiler/i.test(combinado)) {
    return 'Gasto operativo';
  }
  return valor ? 'Ticket / Otro' : '';
}

/**
 * Normaliza fechas provenientes de OCR a formato YYYY-MM-DD (apto para <input type="date">).
 */
export function normalizarFechaOcr(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  const str = limpiarFechasLargasEnTexto(String(raw)).trim();
  if (!str) return '';

  // YYYY-MM-DD o YYYY/MM/DD (con o sin hora ISO)
  const mIso = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (mIso) {
    const y = mIso[1];
    const m = mIso[2].padStart(2, '0');
    const d = mIso[3].padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  // DD/MM/YYYY o DD-MM-YYYY
  const mAr = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (mAr) {
    const d = mAr[1].padStart(2, '0');
    const m = mAr[2].padStart(2, '0');
    const y = mAr[3];
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  // DD/MM/YY o DD-MM-YY
  const mAr2 = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/);
  if (mAr2) {
    const d = mAr2[1].padStart(2, '0');
    const m = mAr2[2].padStart(2, '0');
    const y = Number(mAr2[3]) >= 70 ? `19${mAr2[3]}` : `20${mAr2[3]}`;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  // YYYYMMDD compacto
  const mCompact = str.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (mCompact) {
    const [, y, m, d] = mCompact;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  return '';
}

function padPuntoVenta(pvRaw) {
  const dig = String(pvRaw ?? '').replace(/\D/g, '');
  if (!dig) return '';
  return dig.length > 4 ? dig.slice(-5).padStart(5, '0') : dig.padStart(4, '0');
}

function padNumeroComp(numRaw) {
  const dig = String(numRaw ?? '').replace(/\D/g, '');
  if (!dig) return '';
  return dig.length > 8 ? dig.slice(-8) : dig.padStart(8, '0');
}

/**
 * Formatea el número de comprobante (ej. 0000-00000000 si vienen separados puntoVenta + numero).
 */
export function formatearNumeroComprobanteOcr(datos = {}) {
  const pvSeparado =
    datos.puntoVenta ?? datos.punto_venta ?? datos.ptoVta ?? datos.pto_vta ?? datos.pv;
  const numSeparado =
    datos.numero ?? datos.nro ?? datos.cbteNro ?? datos.nroCbte ?? datos.numeroSolo;

  if (
    pvSeparado !== undefined &&
    pvSeparado !== null &&
    String(pvSeparado).trim() !== '' &&
    numSeparado !== undefined &&
    numSeparado !== null &&
    String(numSeparado).trim() !== ''
  ) {
    const pv = padPuntoVenta(pvSeparado);
    const num = padNumeroComp(numSeparado);
    if (pv && num) return `${pv}-${num}`;
  }

  const directo = String(
    datos.numeroComprobante ??
      datos.numero_comprobante ??
      datos.comprobante ??
      datos.nroComprobante ??
      datos.nro_comprobante ??
      datos.nroComp ??
      ''
  ).trim();

  if (!directo) return '';

  const mGuion = directo.match(/^(\d{1,5})\s*[-/]\s*(\d{1,8})$/);
  if (mGuion) {
    return `${padPuntoVenta(mGuion[1])}-${padNumeroComp(mGuion[2])}`;
  }

  return directo;
}

function valorNumericoTexto(candidatos = []) {
  for (const cand of candidatos) {
    if (cand === undefined || cand === null) continue;
    const str = String(cand).trim();
    if (!str) continue;
    const num = parseMontoSeguro(cand, NaN);
    if (!Number.isNaN(num)) {
      return String(num);
    }
  }
  return '';
}

function primerTexto(candidatos = []) {
  for (const cand of candidatos) {
    if (cand === undefined || cand === null) continue;
    const str = String(cand).trim();
    if (str) return str;
  }
  return '';
}

function normalizarRetencionesDetectadasOcr(raw = null) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const importe = parseMontoSeguro(
      item.importe ?? item.monto ?? item.valor ?? item.importeRetencion,
      0
    );
    if (!(importe > 0)) continue;
    const tipo =
      primerTexto([item.tipo, item.regimen, item.impuesto, item.categoria, item.concepto]) ||
      'SIRCREB';
    const jurisdiccion =
      primerTexto([
        item.jurisdiccion,
        item.jurisdiccionIIBB,
        item.provincia,
        DEFAULT_JURISDICCION_IIBB
      ]) || DEFAULT_JURISDICCION_IIBB;
    const fecha = normalizarFechaOcr(item.fecha ?? item.fechaRetencion ?? item.fechaMovimiento);
    const descripcion = primerTexto([item.descripcion, item.detalle, item.concepto, tipo]);
    items.push({
      tipo,
      jurisdiccion,
      fecha,
      importe: Math.round(importe * 100) / 100,
      descripcion
    });
  }
  return items;
}

/**
 * Extrae y normaliza la respuesta de analyzeReceipt tolerando variantes de nombres de campos.
 */
export function normalizarRespuestaOcr(respuesta = null) {
  if (!respuesta || typeof respuesta !== 'object') return null;

  const anidado =
    (respuesta.datos && typeof respuesta.datos === 'object' && respuesta.datos) ||
    (respuesta.comprobante && typeof respuesta.comprobante === 'object' && respuesta.comprobante) ||
    (respuesta.resultado && typeof respuesta.resultado === 'object' && respuesta.resultado) ||
    (respuesta.data && typeof respuesta.data === 'object' && respuesta.data) ||
    null;

  // Fusiona raíz + bloque anidado (datos/comprobante/resultado/data) para tolerar cualquier formato
  const datos = anidado ? { ...respuesta, ...anidado } : respuesta;

  if (!datos || typeof datos !== 'object') return null;

  const tipoOperacion = primerTexto([datos.tipoOperacion, datos.tipo_operacion]);
  const tipoComprobante = primerTexto([
    datos.tipoComprobante,
    datos.tipo_comprobante,
    datos.tipoComp,
    datos.tipo_comp
  ]);
  const proveedor = primerTexto([
    datos.proveedor,
    datos.emisor,
    datos.razonSocial,
    datos.razon_social,
    datos.nombreEmisor,
    datos.entidad,
    datos.comercio
  ]);
  const observacion = primerTexto([
    datos.observacion,
    datos.observaciones,
    datos.descripcion,
    datos.detalle,
    datos.concepto
  ]);
  const fecha = normalizarFechaOcr(
    datos.fecha ??
      datos.fechaEmision ??
      datos.fecha_emision ??
      datos.fechaComprobante ??
      datos.fechaComp
  );
  const importe = valorNumericoTexto([
    datos.importe,
    datos.total,
    datos.monto,
    datos.importeTotal,
    datos.importe_total,
    datos.montoTotal,
    datos.totalComprobante
  ]);
  const numeroComprobante = formatearNumeroComprobanteOcr(datos);
  const cuitEmisor = primerTexto([
    datos.cuitEmisor,
    datos.cuit_emisor,
    datos.cuit,
    datos.cuitProveedor,
    datos.emisorCuit
  ]);
  const cae = primerTexto([datos.cae, datos.CAE, datos.codigoAutorizacion]);
  const netoGravado = valorNumericoTexto([
    datos.netoGravado,
    datos.neto_gravado,
    datos.neto,
    datos.subtotal
  ]);
  const iva21 = valorNumericoTexto([
    datos.iva21,
    datos.iva_21,
    datos.iva,
    datos.importeIva,
    datos.totalIva
  ]);
  const iva105 = valorNumericoTexto([datos.iva105, datos.iva_105, datos.iva10_5]);
  const percepcionIIBB = valorNumericoTexto([
    datos.percepcionIIBB,
    datos.percepcion_iibb,
    datos.percepcionIibb,
    datos.percIIBB,
    datos.perc_iibb,
    datos.percepcionesIIBB,
    datos.iibbPercepcion,
    respuesta.percepcionIIBB,
    respuesta.percepcion_iibb
  ]);
  const percepcionIVA = valorNumericoTexto([
    datos.percepcionIVA,
    datos.percepcion_iva,
    datos.percepcionIva,
    datos.percIVA,
    datos.perc_iva,
    datos.percepcionesIVA,
    datos.ivaPercepcion,
    respuesta.percepcionIVA,
    respuesta.percepcion_iva
  ]);
  const jurisdiccionIIBB = primerTexto([
    datos.jurisdiccionIIBB,
    datos.jurisdiccion_iibb,
    datos.jurisdiccionIibb,
    datos.jurisdiccion,
    respuesta.jurisdiccionIIBB,
    respuesta.jurisdiccion_iibb
  ]);
  const retencionesDetectadas = normalizarRetencionesDetectadasOcr(
    datos.retencionesDetectadas ??
      datos.retenciones_detectadas ??
      datos.retenciones ??
      datos.retencionesSircreb ??
      datos.sircreb ??
      datos.sircupa ??
      respuesta.retencionesDetectadas ??
      respuesta.retenciones_detectadas
  );
  const totalRetencionesDetectadas =
    Math.round(retencionesDetectadas.reduce((acc, r) => acc + (Number(r.importe) || 0), 0) * 100) /
    100;
  const otrosTributos = valorNumericoTexto([
    datos.otrosTributos,
    datos.otros_tributos,
    datos.percepciones,
    datos.impuestosInternos
  ]);

  const clasificacion = normalizarClasificacionOcr(
    primerTexto([datos.clasificacion, datos.categoria]),
    { tipoComprobante, tipoOperacion, proveedor, observacion }
  );

  const esConciliacion =
    String(tipoOperacion).toUpperCase() === 'CONCILIACION' ||
    clasificacion === 'Resumen Bancario / Mercado Pago';

  const cantidadMovimientos =
    datos.cantidadMovimientos ?? datos.movimientosDetectados ?? datos.movimientos ?? null;
  const periodo = primerTexto([datos.periodo]);

  const tienePercepcionesORetenciones = Boolean(
    (percepcionIIBB && Number(percepcionIIBB) > 0) ||
      (percepcionIVA && Number(percepcionIVA) > 0) ||
      (retencionesDetectadas.length > 0 && totalRetencionesDetectadas > 0)
  );

  const tieneDatosFiscales = Boolean(
    tipoComprobante ||
      (tipoOperacion && !esConciliacion) ||
      cuitEmisor ||
      cae ||
      (netoGravado && Number(netoGravado) > 0) ||
      (iva21 && Number(iva21) > 0) ||
      (iva105 && Number(iva105) > 0) ||
      (otrosTributos && Number(otrosTributos) > 0) ||
      tienePercepcionesORetenciones
  );

  const tieneAlgunDato = Boolean(
    esConciliacion ||
      clasificacion ||
      fecha ||
      (importe && Number(importe) > 0) ||
      proveedor ||
      numeroComprobante ||
      observacion ||
      tieneDatosFiscales
  );

  if (!tieneAlgunDato) return null;

  return {
    esConciliacion,
    clasificacion,
    tipoComprobante,
    tipoOperacion: esConciliacion ? 'CONCILIACION' : tipoOperacion,
    fecha,
    importe,
    proveedor,
    numeroComprobante,
    cuitEmisor,
    cae,
    netoGravado,
    iva21,
    iva105,
    otrosTributos,
    percepcionIIBB,
    percepcionIVA,
    jurisdiccionIIBB,
    retencionesDetectadas,
    totalRetencionesDetectadas,
    tienePercepcionesORetenciones,
    observacion,
    periodo,
    cantidadMovimientos,
    tieneDatosFiscales
  };
}
