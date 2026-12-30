import { DEMO_ARCA_HIST_KEY, DEMO_RESERVED_CREDENTIALS } from '../lib/demoMockData.ts';
import { cleanCUIT, parseMontoSeguro } from './fiscalCalculations.js';

const NOTA_CREDITO_CODES = new Set([3, 8, 13, 53, 203, 208, 213]);
const DEMO_ARCA_META_SUFFIX = '_meta';

function getSafeSessionStorage() {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Entorno sin sessionStorage (Node / tests)
  }
  return null;
}

function round2(n) {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function toIsoDateOnly(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizarFechaIsoArca(raw) {
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefix) return isoPrefix[1];
  return '';
}

function getArgentinaIsoDateArca(d) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Salta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {
    // fallback UTC-3
  }
  return new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function getVentana12MesesArca(fechaRef = new Date()) {
  const ref = fechaRef instanceof Date ? fechaRef : new Date(fechaRef);
  const hastaIso = getArgentinaIsoDateArca(ref);
  const [y, m, day] = hastaIso.split('-').map((n) => Number.parseInt(n, 10));
  const hasta = new Date(Date.UTC(y, m - 1, day));
  const desde = new Date(hasta.getTime());
  desde.setUTCFullYear(desde.getUTCFullYear() - 1);
  desde.setUTCDate(desde.getUTCDate() + 1);
  return {
    periodoDesde: toIsoDateOnly(desde),
    periodoHasta: hastaIso
  };
}

export function esDentroUltimos12Meses(fechaRaw, fechaRef = new Date()) {
  const iso = normalizarFechaIsoArca(fechaRaw);
  if (!iso) return false;
  const { periodoDesde, periodoHasta } = getVentana12MesesArca(fechaRef);
  return iso >= periodoDesde && iso <= periodoHasta;
}

export function esNotaCreditoTipo(comprobante) {
  if (!comprobante || typeof comprobante !== 'object') return false;
  const code = Number(comprobante.cbteTipo ?? comprobante.tipoCodigo);
  if (Number.isFinite(code) && NOTA_CREDITO_CODES.has(code)) return true;
  const txt = `${comprobante.tipoComprobante || ''} ${comprobante.tipoDescripcion || ''}`.toLowerCase();
  return txt.includes('crédito') || txt.includes('credito') || /\bnc\s*c\b/.test(txt);
}

export function resolverCbteTipoVenta(venta) {
  const explicit = Number(venta?.cbteTipo);
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  const rawTxt = String(venta?.tipoComprobante || venta?.tipoDescripcion || '').trim();
  const numPrefix = rawTxt.match(/^\s*(\d{1,3})(?:\s*[-–/:]\s*|\s*$)/);
  if (numPrefix) {
    const parsedCode = Number.parseInt(numPrefix[1], 10);
    if (Number.isInteger(parsedCode) && parsedCode > 0) return parsedCode;
  }
  const txt = `${venta?.tipoComprobante || ''} ${venta?.tipoDescripcion || ''}`.toLowerCase();
  if (txt.includes('crédito') || txt.includes('credito') || /\bnc\s*c\b/.test(txt)) return 13;
  if (txt.includes('débito') || txt.includes('debito') || /\bnd\s*c\b/.test(txt)) return 12;
  if (txt.includes('recibo') && /\bc\b/.test(txt)) return 15;
  return 11;
}

export function parsearPtoVtaYNroVenta(venta) {
  const rawNro = String(venta?.numeroFormateado || venta?.numeroComprobante || venta?.cbteNro || '').trim();
  const match = rawNro.match(/(\d{1,5})\s*[-/]\s*(\d{1,8})/);
  if (match) {
    return {
      ptoVta: Number.parseInt(match[1], 10) || 0,
      cbteNro: Number.parseInt(match[2], 10) || 0
    };
  }
  const ptoVta = Number.parseInt(String(venta?.ptoVta ?? venta?.puntoVenta ?? 0).replace(/\D/g, ''), 10) || 0;
  const cbteNro = Number.parseInt(String(venta?.cbteNro ?? rawNro).replace(/\D/g, ''), 10) || 0;
  return { ptoVta, cbteNro };
}

export function formatNumeroArca(ptoVta, cbteNro) {
  const pv = Math.max(0, Math.floor(Number(ptoVta) || 0));
  const nro = Math.max(0, Math.floor(Number(cbteNro) || 0));
  return `${String(pv).padStart(5, '0')}-${String(nro).padStart(8, '0')}`;
}

export function construirClaveCanonicaVenta(cuit, venta) {
  const cleanCuit = cleanCUIT(cuit || venta?.cuit || '');
  const { ptoVta, cbteNro } = parsearPtoVtaYNroVenta(venta);
  if (!cleanCuit || cbteNro <= 0) return '';
  const cbteTipo = resolverCbteTipoVenta(venta);
  return `${cleanCuit}|${cbteTipo}|${ptoVta}|${cbteNro}`;
}

export function badgeOrigenArca(origen) {
  if (origen === 'WSFE_SYNC') return 'ARCA (WSFE)';
  if (origen === 'ARCA_CSV') return 'ARCA (CSV)';
  return '';
}

export function normalizarComprobanteArcaParaApp(item) {
  if (!item || typeof item !== 'object') return null;
  const cbteTipo = Number(item.cbteTipo) || 11;
  const ptoVta = Number(item.ptoVta) || 0;
  const cbteNro = Number(item.cbteNro) || 0;
  const numeroFormateado = item.numeroFormateado || formatNumeroArca(ptoVta, cbteNro);
  const fecha = normalizarFechaIsoArca(item.fechaEmision || item.fecha);
  const monto = round2(Math.abs(Number(item.importePesos ?? item.importeTotal ?? item.importe ?? 0)));
  const origen = item.origen || 'ARCA_CSV';
  const esImportadoArca = origen !== 'APP_PORTAL';
  const tipoComprobante =
    cbteTipo === 13 || esNotaCreditoTipo(item)
      ? 'Nota de Crédito C'
      : cbteTipo === 12
        ? 'Nota de Débito C'
        : cbteTipo === 15
          ? 'Recibo C'
          : 'Factura C';
  const concepto =
    item.conceptoCodigo === 1
      ? 'Productos'
      : item.conceptoCodigo === 3
        ? 'Productos y Servicios'
        : 'Servicios';
  const docNro = String(item.receptorDocNro ?? item.receptorDocumento ?? '').replace(/\D/g, '');
  const docTipo = Number(item.receptorDocTipo) || (docNro.length === 11 ? 80 : docNro.length >= 7 ? 96 : 99);
  const receptorNombre = String(item.receptorNombre || '').trim() || (docTipo === 99 ? 'Consumidor Final' : `Doc. ${docNro}`);

  return {
    id: `arca_${item.claveCanonica || `${item.cuit || ''}|${cbteTipo}|${ptoVta}|${cbteNro}`}`,
    claveCanonica: item.claveCanonica || `${cleanCUIT(item.cuit || '')}|${cbteTipo}|${ptoVta}|${cbteNro}`,
    cbteTipo,
    ptoVta,
    cbteNro,
    puntoVenta: ptoVta,
    numeroComprobante: numeroFormateado,
    numeroFormateado,
    tipoComprobante,
    fecha,
    periodo: fecha ? fecha.slice(0, 7) : '',
    concepto,
    conceptoCodigo: item.conceptoCodigo || 2,
    descripcion:
      item.descripcion ||
      (esImportadoArca
        ? `Comprobante importado desde ${badgeOrigenArca(origen) || 'ARCA'}`
        : ''),
    receptorTipo: docTipo === 99 ? 'Consumidor Final' : docTipo === 80 ? 'CUIT' : 'DNI',
    receptorDocumento: docNro,
    receptorTipoDoc: docTipo,
    docTipo,
    docNro: docTipo === 99 ? 0 : Number(docNro || 0),
    receptorNombre,
    condicionIva: item.condicionIva || (docTipo === 99 ? 'Consumidor Final' : ''),
    importe: monto,
    total: monto,
    moneda: item.moneda || 'PES',
    cotizacion: Number(item.cotizacion) > 0 ? Number(item.cotizacion) : 1,
    cae: String(item.cae || '').trim(),
    caeVto: normalizarFechaIsoArca(item.caeVto),
    vtoCae: normalizarFechaIsoArca(item.caeVto),
    estado: item.estado || 'Emitida',
    origenArca: origen,
    esImportadoArca,
    badgeOrigen: badgeOrigenArca(origen),
    importadoEn: item.importadoEn || '',
    archivoUrl: item.pdfUrl || ''
  };
}

/**
 * Fusiona `ventasApp` (fuente primaria rica) con `historialImportado` (WSFE_SYNC / ARCA_CSV).
 * Deduplica por clave canónica:
 * - Si el comprobante ya existe en `ventasApp`, NUNCA sobrescribe sus metadatos ricos
 *   (solo completa `cae` / `caeVto` si estaban vacíos).
 * - Ordena por fecha descendente.
 */
export function fusionarVentasConHistorialArca(ventasApp = [], historialImportado = [], cuit = '') {
  const appList = Array.isArray(ventasApp) ? ventasApp : [];
  const histList = Array.isArray(historialImportado) ? historialImportado : [];
  if (histList.length === 0) return appList;

  const result = [];
  const indexByKey = new Map();
  const indexByCae = new Map();

  for (const v of appList) {
    if (!v || typeof v !== 'object') continue;
    const copy = { ...v };
    const clave = construirClaveCanonicaVenta(cuit, copy);
    const idx = result.length;
    result.push(copy);
    if (clave) {
      copy.claveCanonica = copy.claveCanonica || clave;
      indexByKey.set(clave, idx);
    }
    const cae14 = String(copy.cae || '').replace(/\D/g, '');
    if (cae14.length === 14) {
      indexByCae.set(cae14, idx);
    }
  }

  for (const raw of histList) {
    const norm = normalizarComprobanteArcaParaApp(raw);
    if (!norm) continue;
    const clave = norm.claveCanonica || construirClaveCanonicaVenta(cuit, norm);
    const cae14 = String(norm.cae || '').replace(/\D/g, '');

    const existingIdx =
      (clave && indexByKey.has(clave) ? indexByKey.get(clave) : undefined) ??
      (cae14.length === 14 && indexByCae.has(cae14) ? indexByCae.get(cae14) : undefined);

    if (existingIdx !== undefined) {
      const existing = result[existingIdx];
      // Solo completar CAE / Vto CAE si faltaban en el registro rico de la app
      if (!existing.cae && norm.cae) {
        existing.cae = norm.cae;
        if (cae14.length === 14) indexByCae.set(cae14, existingIdx);
      }
      if (!existing.vtoCae && norm.vtoCae) {
        existing.vtoCae = norm.vtoCae;
        existing.caeVto = norm.caeVto;
      }
      continue;
    }

    const idx = result.length;
    result.push(norm);
    if (clave) indexByKey.set(clave, idx);
    if (cae14.length === 14) indexByCae.set(cae14, idx);
  }

  return result.sort((a, b) => {
    const fa = normalizarFechaIsoArca(a.fecha || a.fechaEmision || '');
    const fb = normalizarFechaIsoArca(b.fecha || b.fechaEmision || '');
    if (fb !== fa) return fb.localeCompare(fa);
    const pa = parsearPtoVtaYNroVenta(a);
    const pb = parsearPtoVtaYNroVenta(b);
    if (pb.ptoVta !== pa.ptoVta) return pb.ptoVta - pa.ptoVta;
    return pb.cbteNro - pa.cbteNro;
  });
}

/**
 * Calcula el total neto de los últimos 12 meses sobre ventas unificadas (calendario Salta UTC-3).
 * Regla contable exacta sin doble resta:
 * - Toda Factura C / ND C / Recibo C emitida suma (+X).
 * - Toda Nota de Crédito C emitida (con CAE o estado Emitida) resta (-X).
 * - Una Factura marcada como "Anulada" solo se excluye si NO existe una NC C emitida asociada a ella
 *   (si existe la NC C emitida, FC suma +X y NC resta -X -> neto exacto 0, evitando doble resta).
 */
export function calcularResumen12MesesUnificado(ventasUnificadas = [], fechaRef = new Date()) {
  const { periodoDesde, periodoHasta } = getVentana12MesesArca(fechaRef);
  const lista = Array.isArray(ventasUnificadas) ? ventasUnificadas : [];

  const normNro = (raw) => {
    const m = String(raw || '').match(/(\d{1,5})\s*[-/]\s*(\d{1,8})/);
    if (!m) return '';
    return `${m[1].padStart(5, '0')}-${m[2].padStart(8, '0')}`;
  };

  // Pre-escanear facturas que tienen una Nota de Crédito C emitida asociada
  const facturasConNcEmitidaSet = new Set();
  for (const v of lista) {
    if (!v || typeof v !== 'object' || !esNotaCreditoTipo(v)) continue;
    const estLow = String(v.estado || '').toLowerCase();
    const tieneCae = Boolean(String(v.cae || '').trim()) || estLow.includes('emitida');
    if (
      !tieneCae &&
      (estLow.includes('pendiente') ||
        estLow.includes('solicitad') ||
        estLow.includes('rechaz') ||
        estLow.includes('cancelad'))
    ) {
      continue;
    }
    const refFmt = normNro(`${v.facturaAsociada || ''} ${v.observacion || ''} ${v.descripcion || ''}`);
    if (refFmt) facturasConNcEmitidaSet.add(refFmt);
  }

  let total12Meses = 0;
  let cantidadComprobantes = 0;
  const porMesMap = new Map();

  for (const v of lista) {
    if (!v || typeof v !== 'object') continue;
    const estLow = String(v.estado || '').toLowerCase();
    if (estLow.includes('duplicado') || estLow.includes('rechaz')) {
      continue;
    }
    const fecha = normalizarFechaIsoArca(v.fecha || v.fechaEmision || '');
    if (!fecha || fecha < periodoDesde || fecha > periodoHasta) continue;

    const esNc = esNotaCreditoTipo(v);
    if (esNc) {
      const tieneCae = Boolean(String(v.cae || '').trim()) || estLow.includes('emitida');
      if (
        !tieneCae &&
        (estLow.includes('pendiente') || estLow.includes('solicitad') || estLow.includes('cancelad'))
      ) {
        continue;
      }
    } else if (estLow.includes('anulad')) {
      // Excluir factura marcada como "Anulada" SOLO si NO existe NC C emitida asociada
      const nroFac = normNro(v.numeroComprobante || v.numeroFormateado);
      if (!nroFac || !facturasConNcEmitidaSet.has(nroFac)) {
        continue;
      }
    }

    const imp = Math.abs(parseMontoSeguro(v.importe ?? v.importePesos ?? v.total, 0));
    const signed = esNc ? -imp : imp;
    total12Meses = round2(total12Meses + signed);
    cantidadComprobantes++;

    const periodo = fecha.slice(0, 7);
    const prev = porMesMap.get(periodo) || { total: 0, cantidad: 0 };
    porMesMap.set(periodo, {
      total: round2(prev.total + signed),
      cantidad: prev.cantidad + 1
    });
  }

  const porMes = [...porMesMap.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([periodo, val]) => ({ periodo, total: val.total, cantidad: val.cantidad }));

  return {
    total12Meses: round2(Math.max(0, total12Meses)),
    porMes,
    cantidadComprobantes,
    periodoDesde,
    periodoHasta
  };
}

// ---------------------------------------------------------------------------
// Simulación 100% aislada en sessionStorage para Modo Demo (0 HTTP fetches)
// ---------------------------------------------------------------------------

export function leerHistorialArcaDemo() {
  const st = getSafeSessionStorage();
  if (!st) return { comprobantes: [], meta: null };
  try {
    const raw = st.getItem(DEMO_ARCA_HIST_KEY);
    const rawMeta = st.getItem(`${DEMO_ARCA_HIST_KEY}${DEMO_ARCA_META_SUFFIX}`);
    const comprobantes = raw ? JSON.parse(raw) : [];
    const meta = rawMeta ? JSON.parse(rawMeta) : null;
    return {
      comprobantes: Array.isArray(comprobantes) ? comprobantes : [],
      meta: meta && typeof meta === 'object' ? meta : null
    };
  } catch {
    return { comprobantes: [], meta: null };
  }
}

export function guardarHistorialArcaDemo(comprobantes, meta = null) {
  const st = getSafeSessionStorage();
  if (!st) return;
  try {
    st.setItem(DEMO_ARCA_HIST_KEY, JSON.stringify(Array.isArray(comprobantes) ? comprobantes : []));
    if (meta) {
      st.setItem(`${DEMO_ARCA_HIST_KEY}${DEMO_ARCA_META_SUFFIX}`, JSON.stringify(meta));
    }
  } catch {
    // Ignorar límite de cuota
  }
}

export function limpiarHistorialArcaDemo() {
  const st = getSafeSessionStorage();
  if (!st) return;
  try {
    st.removeItem(DEMO_ARCA_HIST_KEY);
    st.removeItem(`${DEMO_ARCA_HIST_KEY}${DEMO_ARCA_META_SUFFIX}`);
  } catch {
    // Ignorar
  }
}

function restarMesesIso(fechaBase, meses) {
  const d = new Date(Date.UTC(fechaBase.getUTCFullYear(), fechaBase.getUTCMonth(), Math.min(20, fechaBase.getUTCDate())));
  d.setUTCMonth(d.getUTCMonth() - meses);
  return toIsoDateOnly(d);
}

/**
 * Simula importación WSFE o CSV en Modo Demo con 0 llamadas de red.
 * Incluye 3 Facturas C + 1 Nota de Crédito C + 1 duplicado intencional para demostrar deduplicación.
 */
export function simularImportacionArcaDemo({
  modo = 'WSFE_SYNC',
  ventasApp = [],
  cuit = DEMO_RESERVED_CREDENTIALS.cuit,
  fechaRef = new Date()
} = {}) {
  const cleanCuit = cleanCUIT(cuit) || DEMO_RESERVED_CREDENTIALS.cuit;
  const { comprobantes: existentes } = leerHistorialArcaDemo();
  const { periodoDesde, periodoHasta } = getVentana12MesesArca(fechaRef);
  const nowIso = fechaRef.toISOString();

  const pv = modo === 'ARCA_CSV' ? 1 : 2;
  const f1 = restarMesesIso(fechaRef, 2);
  const f2 = restarMesesIso(fechaRef, 4);
  const f3 = restarMesesIso(fechaRef, 6);
  const f4 = restarMesesIso(fechaRef, 5);

  const muestra = [
    {
      claveCanonica: `${cleanCuit}|11|${pv}|101`,
      cuit: cleanCuit,
      cbteTipo: 11,
      tipoDescripcion: 'Factura C',
      ptoVta: pv,
      cbteNro: 101,
      numeroFormateado: formatNumeroArca(pv, 101),
      fechaEmision: f1,
      receptorDocTipo: 80,
      receptorDocNro: '30712345678',
      receptorNombre: 'Distribuidora del Valle SRL',
      importeTotal: 320000,
      moneda: 'PES',
      cotizacion: 1,
      importePesos: 320000,
      cae: `75${pv}00000000101`,
      caeVto: f1,
      conceptoCodigo: 2,
      origen: modo,
      importadoEn: nowIso
    },
    {
      claveCanonica: `${cleanCuit}|11|${pv}|102`,
      cuit: cleanCuit,
      cbteTipo: 11,
      tipoDescripcion: 'Factura C',
      ptoVta: pv,
      cbteNro: 102,
      numeroFormateado: formatNumeroArca(pv, 102),
      fechaEmision: f2,
      receptorDocTipo: 96,
      receptorDocNro: '28456789',
      receptorNombre: 'Lucía Fernández',
      importeTotal: 180000,
      moneda: 'PES',
      cotizacion: 1,
      importePesos: 180000,
      cae: `75${pv}00000000102`,
      caeVto: f2,
      conceptoCodigo: 2,
      origen: modo,
      importadoEn: nowIso
    },
    {
      claveCanonica: `${cleanCuit}|11|${pv}|103`,
      cuit: cleanCuit,
      cbteTipo: 11,
      tipoDescripcion: 'Factura C',
      ptoVta: pv,
      cbteNro: 103,
      numeroFormateado: formatNumeroArca(pv, 103),
      fechaEmision: f3,
      receptorDocTipo: 99,
      receptorDocNro: '0',
      receptorNombre: 'Consumidor Final',
      importeTotal: 150000,
      moneda: 'PES',
      cotizacion: 1,
      importePesos: 150000,
      cae: `75${pv}00000000103`,
      caeVto: f3,
      conceptoCodigo: 1,
      origen: modo,
      importadoEn: nowIso
    },
    {
      claveCanonica: `${cleanCuit}|13|${pv}|1`,
      cuit: cleanCuit,
      cbteTipo: 13,
      tipoDescripcion: 'Nota de Crédito C',
      ptoVta: pv,
      cbteNro: 1,
      numeroFormateado: formatNumeroArca(pv, 1),
      fechaEmision: f4,
      receptorDocTipo: 80,
      receptorDocNro: '30712345678',
      receptorNombre: 'Distribuidora del Valle SRL',
      importeTotal: 50000,
      moneda: 'PES',
      cotizacion: 1,
      importePesos: 50000,
      cae: `75${pv}00000000901`,
      caeVto: f4,
      conceptoCodigo: 2,
      origen: modo,
      importadoEn: nowIso
    },
    // Duplicado intencional del comprobante 101 para demostrar deduplicación
    {
      claveCanonica: `${cleanCuit}|11|${pv}|101`,
      cuit: cleanCuit,
      cbteTipo: 11,
      tipoDescripcion: 'Factura C',
      ptoVta: pv,
      cbteNro: 101,
      numeroFormateado: formatNumeroArca(pv, 101),
      fechaEmision: f1,
      receptorDocTipo: 80,
      receptorDocNro: '30712345678',
      receptorNombre: 'Distribuidora del Valle SRL',
      importeTotal: 320000,
      moneda: 'PES',
      cotizacion: 1,
      importePesos: 320000,
      cae: `75${pv}00000000101`,
      caeVto: f1,
      conceptoCodigo: 2,
      origen: modo,
      importadoEn: nowIso
    }
  ];

  const existingKeys = new Set(existentes.map((c) => c.claveCanonica));
  for (const v of Array.isArray(ventasApp) ? ventasApp : []) {
    const k = construirClaveCanonicaVenta(cleanCuit, v);
    if (k) existingKeys.add(k);
  }

  const next = [...existentes];
  let nuevosAgregados = 0;
  let duplicadosOmitidos = 0;

  for (const item of muestra) {
    if (existingKeys.has(item.claveCanonica)) {
      duplicadosOmitidos++;
      continue;
    }
    existingKeys.add(item.claveCanonica);
    next.push(item);
    nuevosAgregados++;
  }

  const resumen = {
    totalLeidos: muestra.length,
    nuevosAgregados,
    duplicadosOmitidos,
    fueraDeVentana: 0,
    periodoDesde,
    periodoHasta
  };
  const meta = {
    ultimaImportacionEn: nowIso,
    ultimoOrigen: modo,
    ultimoResumen: resumen
  };
  guardarHistorialArcaDemo(next, meta);

  const ventasUnificadas = fusionarVentasConHistorialArca(ventasApp, next, cleanCuit);
  const resumen12Meses = calcularResumen12MesesUnificado(ventasUnificadas, fechaRef);

  return {
    ok: true,
    demo: true,
    done: true,
    ptoVta: pv,
    nextCursor: null,
    comprobantes: next,
    resumen,
    resumen12Meses,
    ultimaImportacion: meta
  };
}
