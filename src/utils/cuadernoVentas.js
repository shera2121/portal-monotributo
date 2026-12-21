import { TOPE_CONSUMIDOR_FINAL } from '../config.js';
import { cleanCUIT, formatFechaAR, getHoyISO, parseMontoSeguro } from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

export function obtenerFechaLocalISO(fechaRef = new Date()) {
  const d =
    fechaRef instanceof Date && !Number.isNaN(fechaRef.getTime()) ? fechaRef : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const FILTROS_AGRUPACION_DIA = {
  TODAS: 'TODAS',
  EFECTIVO: 'EFECTIVO',
  DIGITAL: 'DIGITAL'
};

export const MEDIOS_COBRO_CUADERNO = [
  'Efectivo',
  'Transferencia / QR',
  'Tarjeta',
  'A cobrar / Fiado'
];

export const MEDIOS_COBRO_EFECTIVOS = ['Efectivo', 'Transferencia / QR', 'Tarjeta'];

export const TIPOS_MOVIMIENTO_CUADERNO = {
  VENTA: 'VENTA',
  AJUSTE_EFECTIVO: 'AJUSTE_EFECTIVO'
};

export const SUBTIPOS_AJUSTE_EFECTIVO = {
  INGRESO_CAMBIO: 'INGRESO_CAMBIO',
  RETIRO_CAJA: 'RETIRO_CAJA'
};

export const ESTADOS_FISCALES = {
  ANOTADO_CUADERNO: 'ANOTADO_CUADERNO',
  FACTURA_PEDIDA: 'FACTURA_PEDIDA',
  FACTURADO_ARCA: 'FACTURADO_ARCA',
  ANULACION_PEDIDA: 'ANULACION_PEDIDA',
  ANULADA_NC: 'ANULADA_NC',
  FIADO_PENDIENTE: 'FIADO_PENDIENTE',
  AJUSTE_EFECTIVO: 'AJUSTE_EFECTIVO'
};

export const MENSAJE_BLOQUEO_FACTURADO_ARCA =
  'Ya facturado en ARCA (para anular, emití Nota de Crédito C).';

export const MENSAJE_BLOQUEO_FACTURA_PEDIDA =
  'Esta venta ya tiene una factura pedida al estudio. Esperá a que se emita para evitar duplicados.';

export function esAjusteEfectivo(mov) {
  if (!mov || typeof mov !== 'object') return false;
  return (
    mov.tipoMovimiento === TIPOS_MOVIMIENTO_CUADERNO.AJUSTE_EFECTIVO ||
    mov.estadoFiscal === ESTADOS_FISCALES.AJUSTE_EFECTIVO ||
    mov.subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO ||
    mov.subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA
  );
}

const STORAGE_PREFIX = 'gr_cuaderno_ventas_v1_';
export const CIERRES_CAJA_STORAGE_PREFIX = 'gr_cierres_caja_v1_';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function normalizarNombreUnidad(txt = '') {
  return String(txt || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function formatearHoraHHMM(fechaRef = new Date()) {
  const d =
    fechaRef instanceof Date && !Number.isNaN(fechaRef.getTime()) ? fechaRef : new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function perteneceAUnidad(mov, unidadIdFiltro = '', unidadNombreFiltro = '') {
  if (!mov || typeof mov !== 'object') return false;
  const filtroId = String(unidadIdFiltro || '').trim();
  if (!filtroId) return true;
  const movId = String(mov.unidadId || '').trim();
  if (movId) return movId === filtroId;
  const nombreFiltroNorm = normalizarNombreUnidad(unidadNombreFiltro);
  const movNombreNorm = normalizarNombreUnidad(mov.unidadExplotacion);
  if (nombreFiltroNorm && movNombreNorm) {
    return movNombreNorm === nombreFiltroNorm;
  }
  return filtroId === 'U-1';
}

function claveCierresCaja(cuitRaw) {
  return `${CIERRES_CAJA_STORAGE_PREFIX}${cleanCUIT(cuitRaw) || 'anon'}`;
}

function leerJsonSessionSeguro(clave, fallback = null) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(clave);
      return raw ? JSON.parse(raw) : fallback;
    }
  } catch {
    // Ignorar en entorno sin sessionStorage
  }
  return fallback;
}

function guardarJsonSessionSeguro(clave, valor) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(clave, JSON.stringify(valor));
    }
  } catch {
    // Ignorar
  }
}

export function esCobroDigital(medioCobro = '') {
  const m = String(medioCobro || '').toLowerCase();
  return (
    m.includes('transferencia') ||
    m.includes('qr') ||
    m.includes('tarjeta') ||
    m.includes('debito') ||
    m.includes('débito') ||
    m.includes('credito') ||
    m.includes('crédito') ||
    m.includes('mp') ||
    m.includes('mercado')
  );
}

export function esCobroTarjeta(medioCobro = '') {
  const m = String(medioCobro || '').toLowerCase();
  return (
    m.includes('tarjeta') ||
    m.includes('debito') ||
    m.includes('débito') ||
    m.includes('credito') ||
    m.includes('crédito')
  );
}

export function mapearMedioCobroACondicionVenta(medioCobro = '') {
  const m = String(medioCobro || '').toLowerCase();
  if (m.includes('efectivo') || m === 'contado') return 'Contado';
  if (m.includes('tarjeta')) return 'Tarjeta de Débito';
  if (m.includes('fiado') || m.includes('cobrar')) return 'Cuenta Corriente';
  return 'Transferencia / Mercado Pago';
}

export function crearMovimientosDemoIniciales(fechaRef = new Date()) {
  const hoy = obtenerFechaLocalISO(fechaRef);
  return [
    {
      id: 'CUAD-DEMO-1',
      fecha: hoy,
      hora: '09:40',
      importe: 38500,
      detalle: 'Venta mostrador — repuestos y accesorios',
      medioCobro: 'Transferencia / QR',
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
      facturado: false,
      unidadId: 'U-2',
      unidadExplotacion: 'Local / Comercio',
      tipoUnidad: 'COMERCIO',
      puntoVentaArca: 3,
      clienteNombre: '',
      numeroComprobante: '',
      cae: '',
      vtoCae: '',
      fechaCobro: hoy,
      cerradoEnCaja: false,
      creadoEn: `${hoy}T09:40:00`
    },
    {
      id: 'CUAD-DEMO-2',
      fecha: hoy,
      hora: '10:15',
      importe: 14200,
      detalle: 'Insumos varios',
      medioCobro: 'Efectivo',
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
      facturado: false,
      unidadId: 'U-2',
      unidadExplotacion: 'Local / Comercio',
      tipoUnidad: 'COMERCIO',
      puntoVentaArca: 3,
      clienteNombre: '',
      numeroComprobante: '',
      cae: '',
      vtoCae: '',
      fechaCobro: hoy,
      cerradoEnCaja: false,
      creadoEn: `${hoy}T10:15:00`
    },
    {
      id: 'CUAD-DEMO-3',
      fecha: hoy,
      hora: '11:05',
      importe: 26800,
      detalle: 'Venta con tarjeta débito',
      medioCobro: 'Tarjeta',
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
      facturado: false,
      unidadId: 'U-2',
      unidadExplotacion: 'Local / Comercio',
      tipoUnidad: 'COMERCIO',
      puntoVentaArca: 3,
      clienteNombre: '',
      numeroComprobante: '',
      cae: '',
      vtoCae: '',
      fechaCobro: hoy,
      cerradoEnCaja: false,
      creadoEn: `${hoy}T11:05:00`
    },
    {
      id: 'CUAD-DEMO-4',
      fecha: hoy,
      hora: '11:30',
      importe: 45000,
      detalle: 'Seña pedido mostrador (Juan Pérez)',
      medioCobro: 'A cobrar / Fiado',
      estadoFiscal: ESTADOS_FISCALES.FIADO_PENDIENTE,
      facturado: false,
      unidadId: 'U-2',
      unidadExplotacion: 'Local / Comercio',
      tipoUnidad: 'COMERCIO',
      puntoVentaArca: 3,
      clienteNombre: 'Juan Pérez',
      numeroComprobante: '',
      cae: '',
      vtoCae: '',
      fechaCobro: '',
      cerradoEnCaja: false,
      creadoEn: `${hoy}T11:30:00`
    }
  ];
}

export function leerMovimientosCuaderno(
  cuitRaw = '',
  { isDemo = false, fechaRef = new Date() } = {}
) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${STORAGE_PREFIX}${cuit}`;
  const stored = isDemo ? leerJsonSessionSeguro(clave, null) : leerJsonSeguro(clave, null);
  const hoy = obtenerFechaLocalISO(fechaRef);
  if (Array.isArray(stored)) {
    if (isDemo) {
      let huboCambioFecha = false;
      const sincronizados = stored.map((m) => {
        if (m && typeof m === 'object' && String(m.id || '').startsWith('CUAD-DEMO-') && m.fecha !== hoy) {
          huboCambioFecha = true;
          const esFiado = m.estadoFiscal === ESTADOS_FISCALES.FIADO_PENDIENTE;
          return {
            ...m,
            fecha: hoy,
            fechaCobro: esFiado ? '' : hoy,
            creadoEn: `${hoy}T${m.hora || '09:00'}:00`
          };
        }
        return m;
      });
      if (huboCambioFecha) {
        guardarJsonSessionSeguro(clave, sincronizados);
      }
      return sincronizados;
    }
    return stored;
  }
  if (isDemo) {
    const semilla = crearMovimientosDemoIniciales(fechaRef);
    guardarJsonSessionSeguro(clave, semilla);
    return semilla;
  }
  return [];
}

export function resetearMovimientosCuadernoDemo(cuitRaw = '', fechaRef = new Date()) {
  const semilla = crearMovimientosDemoIniciales(fechaRef);
  return guardarMovimientosCuaderno(cuitRaw, semilla, { isDemo: true });
}

export function guardarMovimientosCuaderno(cuitRaw = '', lista = [], { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${STORAGE_PREFIX}${cuit}`;
  const segura = Array.isArray(lista) ? lista : [];
  if (isDemo) {
    guardarJsonSessionSeguro(clave, segura);
  } else {
    guardarJsonSeguro(clave, segura);
  }
  return segura;
}

export function agregarMovimientoCuaderno(cuitRaw, data = {}, { isDemo = false } = {}) {
  const ahora = new Date();
  const hoy = String(data.fecha || getHoyISO()).trim();
  const hora =
    String(data.hora || '').trim() ||
    ahora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const importe = Math.round(parseMontoSeguro(data.importe, 0) * 100) / 100;
  const medioCobro = MEDIOS_COBRO_CUADERNO.includes(data.medioCobro)
    ? data.medioCobro
    : 'Efectivo';
  const esFiado = medioCobro === 'A cobrar / Fiado';

  const nuevo = {
    id: data.id || `CUAD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fecha: hoy,
    hora,
    importe,
    detalle: String(data.detalle || '').trim() || (esFiado ? 'Venta fiada' : 'Venta de mostrador'),
    medioCobro,
    tipoMovimiento: TIPOS_MOVIMIENTO_CUADERNO.VENTA,
    subtipoAjuste: '',
    estadoFiscal: esFiado
      ? ESTADOS_FISCALES.FIADO_PENDIENTE
      : data.estadoFiscal || ESTADOS_FISCALES.ANOTADO_CUADERNO,
    unidadId: String(data.unidadId || 'U-1'),
    unidadExplotacion: String(data.unidadExplotacion || 'Local / Comercio'),
    tipoUnidad: String(data.tipoUnidad || 'COMERCIO').toUpperCase() === 'SERVICIOS' ? 'SERVICIOS' : 'COMERCIO',
    puntoVentaArca: Math.max(1, Number(data.puntoVentaArca) || 1),
    clienteNombre: String(data.clienteNombre || '').trim(),
    receptorDocumento: String(data.receptorDocumento || '').replace(/\D/g, ''),
    receptorDomicilio: String(data.receptorDomicilio || '').trim(),
    condicionIvaReceptorId: Number(data.condicionIvaReceptorId) || null,
    condicionIvaDescripcion: String(data.condicionIvaDescripcion || '').trim(),
    presupuestoOrigenId: String(data.presupuestoOrigenId || '').trim(),
    presupuestoOrigenNumero: String(data.presupuestoOrigenNumero || '').trim(),
    esSena: Boolean(data.esSena),
    solicitudRef: String(data.solicitudRef || '').trim(),
    numeroComprobante: String(data.numeroComprobante || '').trim(),
    cae: String(data.cae || '').trim(),
    vtoCae: String(data.vtoCae || '').trim(),
    fechaCobro: esFiado ? '' : hoy,
    cerradoEnCaja: false,
    creadoEn: ahora.toISOString()
  };

  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const actualizados = [nuevo, ...existentes];
  guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  return { nuevo, movimientos: actualizados };
}

/**
 * Registra un ingreso de cambio/saldo inicial (+) o retiro de efectivo (-).
 * Modifica únicamente Efectivo en Caja, sin computar en Vendido Hoy ni en topes de Monotributo.
 */
export function agregarAjusteEfectivoCuaderno(cuitRaw, data = {}, { isDemo = false } = {}) {
  const ahora = new Date();
  const hoy = String(data.fecha || getHoyISO()).trim();
  const hora =
    String(data.hora || '').trim() ||
    ahora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const subtipoAjuste =
    String(data.subtipoAjuste || '').toUpperCase() === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA
      ? SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA
      : SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO;
  const esRetiro = subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA;
  const importe = Math.round(Math.abs(parseMontoSeguro(data.importe, 0)) * 100) / 100;

  const nuevo = {
    id: data.id || `AJU-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fecha: hoy,
    hora,
    importe,
    detalle:
      String(data.detalle || '').trim() ||
      (esRetiro ? 'Retiro de efectivo de caja' : 'Ingreso de cambio / Saldo inicial'),
    medioCobro: esRetiro ? 'Retiro de efectivo (-)' : 'Ingreso de cambio (+)',
    tipoMovimiento: TIPOS_MOVIMIENTO_CUADERNO.AJUSTE_EFECTIVO,
    subtipoAjuste,
    estadoFiscal: ESTADOS_FISCALES.AJUSTE_EFECTIVO,
    unidadId: String(data.unidadId || 'U-1'),
    unidadExplotacion: String(data.unidadExplotacion || 'Local / Comercio'),
    tipoUnidad: String(data.tipoUnidad || 'COMERCIO').toUpperCase() === 'SERVICIOS' ? 'SERVICIOS' : 'COMERCIO',
    puntoVentaArca: Math.max(1, Number(data.puntoVentaArca) || 1),
    clienteNombre: '',
    numeroComprobante: '',
    cae: '',
    vtoCae: '',
    fechaCobro: hoy,
    cerradoEnCaja: false,
    creadoEn: ahora.toISOString()
  };

  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const actualizados = [nuevo, ...existentes];
  guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  return { nuevo, movimientos: actualizados };
}

/**
 * Edita un movimiento de Caja Rápida siempre que no esté FACTURADO_ARCA.
 */
export function editarMovimientoCuaderno(cuitRaw, movimientoId, cambios = {}, { isDemo = false } = {}) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const objetivo = existentes.find((m) => m.id === movimientoId);
  if (!objetivo) {
    return { ok: false, error: 'Movimiento no encontrado.', movimientos: existentes };
  }
  if (objetivo.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA || objetivo.estadoFiscal === ESTADOS_FISCALES.ANULACION_PEDIDA || objetivo.estadoFiscal === ESTADOS_FISCALES.ANULADA_NC) {
    return {
      ok: false,
      bloqueadoArca: true,
      error: MENSAJE_BLOQUEO_FACTURADO_ARCA,
      movimientos: existentes
    };
  }
  if (objetivo.estadoFiscal === ESTADOS_FISCALES.FACTURA_PEDIDA) {
    return {
      ok: false,
      bloqueadoFacturaPedida: true,
      error: MENSAJE_BLOQUEO_FACTURA_PEDIDA,
      movimientos: existentes
    };
  }

  let actualizado = null;
  const nuevos = existentes.map((m) => {
    if (m.id !== movimientoId) return m;
    const impEdit =
      cambios.importe !== undefined
        ? Math.round(Math.abs(parseMontoSeguro(cambios.importe, m.importe)) * 100) / 100
        : m.importe;
    const detEdit =
      cambios.detalle !== undefined ? String(cambios.detalle || '').trim() : m.detalle;

    if (esAjusteEfectivo(m)) {
      const subNuevo =
        cambios.subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA ||
        cambios.subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO
          ? cambios.subtipoAjuste
          : m.subtipoAjuste;
      const esRet = subNuevo === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA;
      actualizado = {
        ...m,
        importe: impEdit,
        detalle:
          detEdit || (esRet ? 'Retiro de efectivo de caja' : 'Ingreso de cambio / Saldo inicial'),
        subtipoAjuste: subNuevo,
        medioCobro: esRet ? 'Retiro de efectivo (-)' : 'Ingreso de cambio (+)'
      };
      return actualizado;
    }

    const medioNuevo =
      cambios.medioCobro && MEDIOS_COBRO_CUADERNO.includes(cambios.medioCobro)
        ? cambios.medioCobro
        : m.medioCobro;
    const esFiado = medioNuevo === 'A cobrar / Fiado';
    actualizado = {
      ...m,
      importe: impEdit,
      detalle: detEdit || (esFiado ? 'Venta fiada' : 'Venta de mostrador'),
      medioCobro: medioNuevo,
      estadoFiscal: esFiado ? ESTADOS_FISCALES.FIADO_PENDIENTE : ESTADOS_FISCALES.ANOTADO_CUADERNO,
      clienteNombre:
        cambios.clienteNombre !== undefined
          ? String(cambios.clienteNombre || '').trim()
          : m.clienteNombre || '',
      fechaCobro: esFiado ? '' : m.fechaCobro || m.fecha
    };
    return actualizado;
  });

  guardarMovimientosCuaderno(cuitRaw, nuevos, { isDemo });
  return { ok: true, movimiento: actualizado, movimientos: nuevos };
}

/**
 * Elimina un movimiento de Caja Rápida siempre que no esté FACTURADO_ARCA.
 */
export function eliminarMovimientoCuaderno(cuitRaw, movimientoId, { isDemo = false } = {}) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const objetivo = existentes.find((m) => m.id === movimientoId);
  if (!objetivo) {
    return { ok: false, error: 'Movimiento no encontrado.', movimientos: existentes };
  }
  if (objetivo.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA || objetivo.estadoFiscal === ESTADOS_FISCALES.ANULACION_PEDIDA || objetivo.estadoFiscal === ESTADOS_FISCALES.ANULADA_NC) {
    return {
      ok: false,
      bloqueadoArca: true,
      error: MENSAJE_BLOQUEO_FACTURADO_ARCA,
      movimientos: existentes
    };
  }
  if (objetivo.estadoFiscal === ESTADOS_FISCALES.FACTURA_PEDIDA) {
    return {
      ok: false,
      bloqueadoFacturaPedida: true,
      error: MENSAJE_BLOQUEO_FACTURA_PEDIDA,
      movimientos: existentes
    };
  }

  const restantes = existentes.filter((m) => m.id !== movimientoId);
  guardarMovimientosCuaderno(cuitRaw, restantes, { isDemo });
  return { ok: true, eliminado: objetivo, movimientos: restantes };
}

export function cobrarFiadoCuaderno(
  cuitRaw,
  movimientoId,
  medioCobroReal = 'Efectivo',
  { isDemo = false } = {}
) {
  const hoy = getHoyISO();
  const medioFinal = MEDIOS_COBRO_EFECTIVOS.includes(medioCobroReal)
    ? medioCobroReal
    : 'Efectivo';
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  let actualizado = null;

  const nuevos = existentes.map((m) => {
    if (m.id !== movimientoId) return m;
    actualizado = {
      ...m,
      medioCobro: medioFinal,
      estadoFiscal:
        m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA
          ? ESTADOS_FISCALES.FACTURADO_ARCA
          : ESTADOS_FISCALES.ANOTADO_CUADERNO,
      fecha: hoy,
      fechaCobro: hoy,
      cerradoEnCaja: false
    };
    return actualizado;
  });

  guardarMovimientosCuaderno(cuitRaw, nuevos, { isDemo });
  return { movimiento: actualizado, movimientos: nuevos };
}

export function marcarMovimientosFacturados(
  cuitRaw,
  ids = [],
  { numeroComprobante = '', cae = '', vtoCae = '' } = {},
  { isDemo = false } = {}
) {
  const idSet = new Set(Array.isArray(ids) ? ids : []);
  if (idSet.size === 0) return leerMovimientosCuaderno(cuitRaw, { isDemo });

  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const actualizados = existentes.map((m) => {
    if (!idSet.has(m.id)) return m;
    const nroFinal = String(numeroComprobante || m.numeroFactura || m.numeroComprobante || '').trim();
    return {
      ...m,
      facturado: true,
      facturaPedida: false,
      estadoFiscal: ESTADOS_FISCALES.FACTURADO_ARCA,
      numeroComprobante: nroFinal,
      numeroFactura: nroFinal,
      cae: String(cae || m.cae || '').trim(),
      vtoCae: String(vtoCae || m.vtoCae || '').trim()
    };
  });

  guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  return actualizados;
}

/**
 * Marca movimientos como FACTURA_PEDIDA (cola manual del estudio en proceso) para impedir duplicados
 * sin marcarlos aún como FACTURADO_ARCA hasta que exista CAE emitido.
 */
export function marcarMovimientosFacturaPedida(
  cuitRaw,
  ids = [],
  { solicitudRef = '', presupuestoOrigenId = '' } = {},
  { isDemo = false } = {}
) {
  const idSet = new Set(Array.isArray(ids) ? ids : []);
  if (idSet.size === 0) return leerMovimientosCuaderno(cuitRaw, { isDemo });

  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const actualizados = existentes.map((m) => {
    if (!idSet.has(m.id)) return m;
    if (m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA) return m;
    return {
      ...m,
      facturado: false,
      facturaPedida: true,
      estadoFiscal: ESTADOS_FISCALES.FACTURA_PEDIDA,
      solicitudRef: String(solicitudRef || m.solicitudRef || '').trim(),
      presupuestoOrigenId: String(presupuestoOrigenId || m.presupuestoOrigenId || '').trim()
    };
  });

  guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  return actualizados;
}

/**
 * Destraba un movimiento que quedó en FACTURA_PEDIDA (ej. si el pedido manual se canceló
 * o rechazó sin emitirse en ARCA). Nunca destraba un movimiento ya FACTURADO_ARCA con CAE.
 */
export function liberarMovimientoFacturaPedida(
  cuitRaw,
  movimientoId,
  { isDemo = false } = {}
) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const objetivo = existentes.find((m) => m.id === movimientoId);
  if (!objetivo) {
    return { ok: false, error: 'Movimiento no encontrado.', movimientos: existentes };
  }
  if (objetivo.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA || String(objetivo.cae || '').trim()) {
    return {
      ok: false,
      bloqueadoArca: true,
      error: MENSAJE_BLOQUEO_FACTURADO_ARCA,
      movimientos: existentes
    };
  }
  if (objetivo.estadoFiscal !== ESTADOS_FISCALES.FACTURA_PEDIDA) {
    return { ok: true, movimiento: objetivo, movimientos: existentes };
  }

  let actualizado = null;
  const nuevos = existentes.map((m) => {
    if (m.id !== movimientoId) return m;
    actualizado = {
      ...m,
      facturado: false,
      facturaPedida: false,
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
      solicitudRef: ''
    };
    return actualizado;
  });
  guardarMovimientosCuaderno(cuitRaw, nuevos, { isDemo });
  return { ok: true, movimiento: actualizado, movimientos: nuevos };
}

function coincideMovimientoConFacturaRef(m, numeroComprobante = '', cae = '') {
  const nroBuscado = String(numeroComprobante || '').trim().replace(/\s+/g, '');
  const caeBuscado = String(cae || '').trim();
  const nroMov = String(m?.numeroComprobante || m?.numeroFactura || '').trim().replace(/\s+/g, '');
  const caeMov = String(m?.cae || '').trim();
  if (caeBuscado && caeMov && caeBuscado === caeMov) return true;
  if (nroBuscado && nroMov && nroBuscado === nroMov) return true;
  return false;
}

export function marcarMovimientosAnulacionPedida(
  cuitRaw,
  { numeroComprobante = '', cae = '', requestId = '' } = {},
  { isDemo = false } = {}
) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  let cambios = 0;
  const nuevos = existentes.map((m) => {
    if (!coincideMovimientoConFacturaRef(m, numeroComprobante, cae)) return m;
    if (m.estadoFiscal === ESTADOS_FISCALES.ANULADA_NC) return m;
    cambios += 1;
    return {
      ...m,
      estadoFiscal: ESTADOS_FISCALES.ANULACION_PEDIDA,
      anulacionRequestId: String(requestId || '')
    };
  });
  if (cambios > 0) guardarMovimientosCuaderno(cuitRaw, nuevos, { isDemo });
  return { movimientos: nuevos, cambios };
}

export function marcarMovimientosAnuladosPorNc(
  cuitRaw,
  { numeroComprobante = '', cae = '', ncNumero = '', ncCae = '' } = {},
  { isDemo = false } = {}
) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  let cambios = 0;
  const nuevos = existentes.map((m) => {
    if (!coincideMovimientoConFacturaRef(m, numeroComprobante, cae)) return m;
    cambios += 1;
    return {
      ...m,
      estadoFiscal: ESTADOS_FISCALES.ANULADA_NC,
      ncNumero: String(ncNumero || ''),
      ncCae: String(ncCae || ''),
      anulacionRequestId: ''
    };
  });
  if (cambios > 0) guardarMovimientosCuaderno(cuitRaw, nuevos, { isDemo });
  return { movimientos: nuevos, cambios };
}

export function liberarMovimientosAnulacionPedida(
  cuitRaw,
  { numeroComprobante = '', cae = '' } = {},
  { isDemo = false } = {}
) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  let cambios = 0;
  const nuevos = existentes.map((m) => {
    if (!coincideMovimientoConFacturaRef(m, numeroComprobante, cae)) return m;
    if (m.estadoFiscal !== ESTADOS_FISCALES.ANULACION_PEDIDA) return m;
    cambios += 1;
    return {
      ...m,
      estadoFiscal: ESTADOS_FISCALES.FACTURADO_ARCA,
      anulacionRequestId: ''
    };
  });
  if (cambios > 0) guardarMovimientosCuaderno(cuitRaw, nuevos, { isDemo });
  return { movimientos: nuevos, cambios };
}

/**
 * Reconcilia movimientos en FACTURA_PEDIDA, FACTURADO_ARCA o ANULACION_PEDIDA contra el backend:
 * - Si aparece la factura Emitida (con CAE), promueve a FACTURADO_ARCA.
 * - Si aparece el pedido Cancelado / Rechazado / Anulado sin CAE, destraba a ANOTADO_CUADERNO.
 * - Si una factura emitida fue Anulada por Nota de Crédito C, actualiza a ANULADA_NC.
 */
export function reconciliarMovimientosConVentasArca(
  cuitRaw,
  ventas = [],
  { isDemo = false } = {}
) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const listaVentas = Array.isArray(ventas) ? ventas.filter((v) => v && typeof v === 'object') : [];
  const emitidas = listaVentas.filter(
    (v) => String(v.cae || '').trim() || /emitida|autorizada/i.test(String(v.estado || ''))
  );
  const canceladasSinCae = listaVentas.filter(
    (v) =>
      !String(v.cae || '').trim() &&
      /cancelad|rechazad|anulad/i.test(String(v.estado || ''))
  );
  const facturasAnuladasConNc = listaVentas.filter(
    (v) => /anulad/i.test(String(v.estado || '')) && String(v.numeroComprobante || '').trim()
  );
  const ncsEmitidas = listaVentas.filter(
    (v) =>
      (Number(v.cbteTipo) === 13 || /nota\s+de\s+cr[eé]dito/i.test(String(v.tipoComprobante || ''))) &&
      (String(v.cae || '').trim() || /emitida/i.test(String(v.estado || '')))
  );
  if (
    existentes.length === 0 ||
    (emitidas.length === 0 &&
      canceladasSinCae.length === 0 &&
      facturasAnuladasConNc.length === 0 &&
      ncsEmitidas.length === 0)
  ) {
    return { movimientos: existentes, cambios: 0 };
  }

  const coincideMovimientoVenta = (m, v) => {
    const movImpCents = Math.round(parseMontoSeguro(m.importe, 0) * 100);
    const movNom = String(m.clienteNombre || '').trim().toLowerCase();
    const movSolRef = String(m.solicitudRef || '').trim().toUpperCase();
    const agrupadosRaw = String(v.movimientosAgrupados || '');
    if (m.id && agrupadosRaw.includes(m.id)) return true;
    const obs = String(v.observacion || v.motivoObservacion || v.descripcion || '').toUpperCase();
    if (movSolRef && obs.includes(movSolRef)) return true;
    if (
      m.presupuestoOrigenNumero &&
      obs.includes(String(m.presupuestoOrigenNumero).toUpperCase())
    ) {
      return true;
    }
    const vImpCents = Math.round(parseMontoSeguro(v.importe, 0) * 100);
    if (movImpCents <= 0 || vImpCents !== movImpCents) return false;
    const vFecha = String(v.fecha || '').slice(0, 10);
    if (m.fecha && vFecha && vFecha < m.fecha) return false;
    if (movNom) {
      const vNom = String(v.receptorNombre || '').trim().toLowerCase();
      return Boolean(vNom && (vNom.includes(movNom) || movNom.includes(vNom)));
    }
    return true;
  };

  let cambios = 0;
  const actualizados = existentes.map((m) => {
    if (!m) return m;

    if (
      m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA ||
      m.estadoFiscal === ESTADOS_FISCALES.ANULACION_PEDIDA
    ) {
      const nroMov = String(m.numeroComprobante || m.numeroFactura || '').trim();
      const ncMatch = nroMov
        ? ncsEmitidas.find((nc) => {
            const ref = `${nc.facturaAsociada || ''} ${nc.descripcion || ''} ${nc.observacion || ''}`;
            return ref.includes(nroMov);
          })
        : null;
      const facAnulada = nroMov
        ? facturasAnuladasConNc.find((v) => String(v.numeroComprobante || '').trim() === nroMov)
        : null;
      if (ncMatch || facAnulada) {
        cambios += 1;
        return {
          ...m,
          estadoFiscal: ESTADOS_FISCALES.ANULADA_NC,
          ncNumero: String(ncMatch?.numeroComprobante || facAnulada?.ncNumero || m.ncNumero || ''),
          ncCae: String(ncMatch?.cae || m.ncCae || ''),
          anulacionRequestId: ''
        };
      }
      return m;
    }

    if (m.estadoFiscal !== ESTADOS_FISCALES.FACTURA_PEDIDA) return m;

    const match = emitidas.find((v) => coincideMovimientoVenta(m, v));
    if (match) {
      cambios += 1;
      const nroFinal = String(match.numeroComprobante || m.numeroComprobante || '').trim();
      return {
        ...m,
        facturado: true,
        facturaPedida: false,
        estadoFiscal: ESTADOS_FISCALES.FACTURADO_ARCA,
        numeroComprobante: nroFinal,
        numeroFactura: nroFinal,
        cae: String(match.cae || m.cae || '').trim(),
        vtoCae: String(match.vtoCae || m.vtoCae || '').trim()
      };
    }

    const matchCancelada = canceladasSinCae.find((v) => coincideMovimientoVenta(m, v));
    if (matchCancelada) {
      cambios += 1;
      return {
        ...m,
        facturado: false,
        facturaPedida: false,
        estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
        solicitudRef: ''
      };
    }

    return m;
  });

  if (cambios > 0) {
    guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  }
  return { movimientos: actualizados, cambios };
}

export function filtrarVentasAgrupablesDia(
  movimientos = [],
  {
    fechaISO = getHoyISO(),
    unidadId = '',
    filtro = FILTROS_AGRUPACION_DIA.TODAS
  } = {}
) {
  const filtroNorm = String(filtro || FILTROS_AGRUPACION_DIA.TODAS).toUpperCase();
  return (Array.isArray(movimientos) ? movimientos : []).filter((m) => {
    if (!m || typeof m !== 'object') return false;
    if (esAjusteEfectivo(m)) return false;
    if (m.fecha !== fechaISO) return false;
    if (m.facturado === true || m.estadoFiscal !== ESTADOS_FISCALES.ANOTADO_CUADERNO) return false;
    if (unidadId && m.unidadId && m.unidadId !== unidadId) return false;

    if (filtroNorm === FILTROS_AGRUPACION_DIA.EFECTIVO) {
      return !esCobroDigital(m.medioCobro);
    }
    if (filtroNorm === FILTROS_AGRUPACION_DIA.DIGITAL) {
      return esCobroDigital(m.medioCobro);
    }
    return true;
  });
}

export function evaluarAgrupacionFacturaDia(
  movimientosSeleccionados = [],
  {
    fechaISO = getHoyISO(),
    filtro = FILTROS_AGRUPACION_DIA.TODAS,
    topeConsumidorFinal = TOPE_CONSUMIDOR_FINAL
  } = {}
) {
  const lista = (Array.isArray(movimientosSeleccionados) ? movimientosSeleccionados : []).filter(
    (m) => m && typeof m === 'object' && !esAjusteEfectivo(m)
  );
  const ids = lista.map((m) => m.id).filter(Boolean);
  const total =
    Math.round(lista.reduce((acc, m) => acc + parseMontoSeguro(m.importe, 0), 0) * 100) / 100;
  const superaTopeRG5866 = total >= topeConsumidorFinal;
  const mensajeTopeRG5866 = superaTopeRG5866
    ? 'Supera el tope de $ 10.000.000 para Consumidor Final sin datos (RG 5866). Desmarcá ventas para dividirlo en 2 facturas.'
    : '';

  const filtroNorm = String(filtro || FILTROS_AGRUPACION_DIA.TODAS).toUpperCase();
  const hayDigital = lista.some((m) => esCobroDigital(m.medioCobro));
  const hayEfectivo = lista.some((m) => !esCobroDigital(m.medioCobro));
  const fechaAR = formatFechaAR(fechaISO);

  let descripcion = `Ventas varias del día - ${fechaAR}`;
  let condicionVenta = 'Transferencia / Mercado Pago';
  let medioCobro = 'Mixto (Efectivo / Digital)';

  if (filtroNorm === FILTROS_AGRUPACION_DIA.EFECTIVO || (hayEfectivo && !hayDigital)) {
    descripcion = `Ventas varias del día - ${fechaAR} (Efectivo)`;
    condicionVenta = 'Contado';
    medioCobro = 'Efectivo';
  } else if (filtroNorm === FILTROS_AGRUPACION_DIA.DIGITAL || (hayDigital && !hayEfectivo)) {
    descripcion = `Ventas varias del día - ${fechaAR} (Medios Digitales)`;
    condicionVenta = 'Transferencia / Mercado Pago';
    medioCobro = 'Medios Digitales';
  }

  const items = lista.map((m) => ({
    descripcion: m.detalle || `Venta ${m.medioCobro || 'Caja'}`,
    cantidad: 1,
    precioUnitario: Math.round(parseMontoSeguro(m.importe, 0) * 100) / 100
  }));

  return {
    ids,
    movimientosCajaOrigenIds: ids,
    cantidad: lista.length,
    total,
    superaTopeRG5866,
    mensajeTopeRG5866,
    descripcion,
    condicionVenta,
    medioCobro,
    items
  };
}

export function calcularTableroDia(
  movimientos = [],
  fechaISO = getHoyISO(),
  unidadIdFiltro = '',
  unidadNombreFiltro = ''
) {
  const lista = (Array.isArray(movimientos) ? movimientos : []).filter((m) =>
    perteneceAUnidad(m, unidadIdFiltro, unidadNombreFiltro)
  );

  const fiadosPendientes = lista.filter(
    (m) => !esAjusteEfectivo(m) && m.estadoFiscal === ESTADOS_FISCALES.FIADO_PENDIENTE
  );
  const fiadosTotalMonto = round2(
    fiadosPendientes.reduce((acc, m) => acc + parseMontoSeguro(m.importe, 0), 0)
  );

  const fiadosHoy = fiadosPendientes.filter((m) => m.fecha === fechaISO);
  const fiadosHoyMonto = round2(
    fiadosHoy.reduce((acc, m) => acc + parseMontoSeguro(m.importe, 0), 0)
  );

  const delDiaActivos = lista.filter(
    (m) => m.fecha === fechaISO && m.estadoFiscal !== ESTADOS_FISCALES.FIADO_PENDIENTE
  );
  const delDiaVentasCobradas = delDiaActivos.filter((m) => !esAjusteEfectivo(m));
  const ajustesEfectivoDia = delDiaActivos.filter((m) => esAjusteEfectivo(m));

  const anuladasNcDia = delDiaVentasCobradas.filter(
    (m) => m.estadoFiscal === ESTADOS_FISCALES.ANULADA_NC
  );
  const ventasActivasDia = delDiaVentasCobradas.filter(
    (m) => m.estadoFiscal !== ESTADOS_FISCALES.ANULADA_NC
  );

  const anuladasNcHoyMonto = round2(
    anuladasNcDia.reduce((acc, m) => acc + parseMontoSeguro(m.importe, 0), 0)
  );

  let vendidoHoy = 0;
  let cobradoDigital = 0;
  let cobradoTransferenciaMp = 0;
  let cobradoTarjetaDebito = 0;
  let ventasEfectivoHoy = 0;
  let facturadoHoy = 0;
  let facturaPedidaHoy = 0;
  let anotadoSinFacturarHoy = 0;
  let ingresosCambioHoy = 0;
  let retirosEfectivoHoy = 0;

  ventasActivasDia.forEach((m) => {
    const imp = parseMontoSeguro(m.importe, 0);
    vendidoHoy += imp;
    if (esCobroTarjeta(m.medioCobro)) {
      cobradoTarjetaDebito += imp;
      cobradoDigital += imp;
    } else if (esCobroDigital(m.medioCobro)) {
      cobradoTransferenciaMp += imp;
      cobradoDigital += imp;
    } else {
      ventasEfectivoHoy += imp;
    }

    if (
      m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA ||
      m.estadoFiscal === ESTADOS_FISCALES.ANULACION_PEDIDA
    ) {
      facturadoHoy += imp;
    } else if (m.estadoFiscal === ESTADOS_FISCALES.FACTURA_PEDIDA) {
      facturaPedidaHoy += imp;
    } else {
      anotadoSinFacturarHoy += imp;
    }
  });

  ajustesEfectivoDia.forEach((a) => {
    const imp = Math.abs(parseMontoSeguro(a.importe, 0));
    if (a.subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA) {
      retirosEfectivoHoy += imp;
    } else {
      ingresosCambioHoy += imp;
    }
  });

  const ventasEfectivoR = round2(ventasEfectivoHoy);
  const ingresosCambioR = round2(ingresosCambioHoy);
  const retirosEfectivoR = round2(retirosEfectivoHoy);
  const cobradoDigitalR = round2(cobradoDigital);
  const cobradoTransferenciaMpR = round2(cobradoTransferenciaMp);
  const cobradoTarjetaDebitoR = round2(cobradoTarjetaDebito);
  const efectivoEnCaja = round2(ventasEfectivoR + ingresosCambioR - retirosEfectivoR);
  const totalNetoCaja = round2(efectivoEnCaja + cobradoDigitalR);
  const facturadoHoyR = round2(facturadoHoy);
  const facturaPedidaHoyR = round2(facturaPedidaHoy);
  const anotadoSinFacturarHoyR = round2(anotadoSinFacturarHoy);
  const pendienteFacturarHoy = round2(anotadoSinFacturarHoyR + facturaPedidaHoyR);

  const digitalesSinFacturar = lista.filter(
    (m) =>
      !esAjusteEfectivo(m) &&
      esCobroDigital(m.medioCobro) &&
      m.estadoFiscal === ESTADOS_FISCALES.ANOTADO_CUADERNO
  );

  return {
    fechaISO,
    movimientosDia: delDiaVentasCobradas,
    ventasActivasDia,
    cantidadVentasActivas: ventasActivasDia.length,
    ajustesEfectivoDia,
    vendidoHoy: round2(vendidoHoy),
    cobradoDigital: cobradoDigitalR,
    cobradoTransferenciaMp: cobradoTransferenciaMpR,
    cobradoTarjetaDebito: cobradoTarjetaDebitoR,
    ventasEfectivoHoy: ventasEfectivoR,
    ingresosCambioHoy: ingresosCambioR,
    retirosEfectivoHoy: retirosEfectivoR,
    efectivoEnCaja,
    totalNetoCaja,
    facturadoHoy: facturadoHoyR,
    facturaPedidaHoy: facturaPedidaHoyR,
    anotadoSinFacturarHoy: anotadoSinFacturarHoyR,
    pendienteFacturarHoy,
    anuladasNcHoyCount: anuladasNcDia.length,
    anuladasNcHoyMonto,
    sinFacturarDigitales: digitalesSinFacturar,
    sinFacturarDigitalesCount: digitalesSinFacturar.length,
    fiadosPendientes,
    fiadosPendientesCount: fiadosPendientes.length,
    fiadosTotalMonto,
    fiadosHoy,
    fiadosHoyCount: fiadosHoy.length,
    fiadosHoyMonto
  };
}

export function construirResumenCierreDiario(
  movimientos = [],
  fechaISO = getHoyISO(),
  unidad = null
) {
  const tablero = calcularTableroDia(
    movimientos,
    fechaISO,
    unidad?.id || '',
    unidad?.nombreComercial || ''
  );

  return {
    fecha: fechaISO,
    unidadExplotacion: unidad?.nombreComercial || 'Local / Comercio',
    unidadId: unidad?.id || 'U-1',
    tipoUnidad: unidad?.tipo || 'COMERCIO',
    puntoVentaArca: unidad?.puntoVentaArca || 1,
    cantidadOperaciones: tablero.cantidadVentasActivas,
    totalVendidoHoy: tablero.vendidoHoy,
    totalCobradoRealHoy: tablero.vendidoHoy,
    totalEfectivo: tablero.efectivoEnCaja,
    efectivoNeto: tablero.efectivoEnCaja,
    ventasEfectivoHoy: tablero.ventasEfectivoHoy,
    ingresosCambioHoy: tablero.ingresosCambioHoy,
    retirosEfectivoHoy: tablero.retirosEfectivoHoy,
    transferenciaMp: tablero.cobradoTransferenciaMp,
    tarjetaDebito: tablero.cobradoTarjetaDebito,
    totalDigital: tablero.cobradoDigital,
    totalNetoCaja: tablero.totalNetoCaja,
    totalFacturado: tablero.facturadoHoy,
    totalFacturaPedida: tablero.facturaPedidaHoy,
    totalAnotadoSinFacturar: tablero.anotadoSinFacturarHoy,
    totalPendienteFacturar: tablero.pendienteFacturarHoy,
    anuladasNcHoyCount: tablero.anuladasNcHoyCount,
    anuladasNcHoyMonto: tablero.anuladasNcHoyMonto,
    pendienteCobroHoyCount: tablero.fiadosHoyCount,
    pendienteCobroHoyMonto: tablero.fiadosHoyMonto,
    fiadosPendientesCount: tablero.fiadosPendientesCount,
    fiadosPendientesMonto: tablero.fiadosTotalMonto
  };
}

export function marcarCajaCerrada(
  cuitRaw,
  fechaISO = getHoyISO(),
  unidadId = '',
  { isDemo = false, unidadNombre = '' } = {}
) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const actualizados = existentes.map((m) => {
    if (m.fecha !== fechaISO) return m;
    if (unidadId && !perteneceAUnidad(m, unidadId, unidadNombre)) return m;
    if (m.estadoFiscal === ESTADOS_FISCALES.FIADO_PENDIENTE) return m;
    return { ...m, cerradoEnCaja: true };
  });
  guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  return actualizados;
}

export function leerCierresCaja(cuitRaw, { isDemo = false } = {}) {
  const clave = claveCierresCaja(cuitRaw);
  const raw = isDemo ? leerJsonSessionSeguro(clave, []) : leerJsonSeguro(clave, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c === 'object' && c.fecha)
    .slice()
    .sort((a, b) => String(b.cerradoEn || b.fecha).localeCompare(String(a.cerradoEn || a.fecha)));
}

export function guardarCierresCaja(cuitRaw, lista = [], { isDemo = false } = {}) {
  const clave = claveCierresCaja(cuitRaw);
  const recortada = (Array.isArray(lista) ? lista : [])
    .filter((c) => c && typeof c === 'object' && c.fecha)
    .slice()
    .sort((a, b) => String(b.cerradoEn || b.fecha).localeCompare(String(a.cerradoEn || a.fecha)))
    .slice(0, 60);
  if (isDemo) {
    guardarJsonSessionSeguro(clave, recortada);
  } else {
    guardarJsonSeguro(clave, recortada);
  }
  return recortada;
}

export function obtenerCierreCajaActivoDia(
  cierres = [],
  fechaISO = getHoyISO(),
  unidadId = ''
) {
  const lista = Array.isArray(cierres) ? cierres : [];
  const unidadFiltro = String(unidadId || '').trim();
  const coincidentes = lista
    .filter((c) => {
      if (!c || typeof c !== 'object') return false;
      if (c.fecha !== fechaISO) return false;
      if (c.estado === 'REABIERTA') return false;
      if (unidadFiltro && String(c.unidadId || 'U-1') !== unidadFiltro) return false;
      return true;
    })
    .sort((a, b) => String(b.cerradoEn || b.fecha).localeCompare(String(a.cerradoEn || a.fecha)));
  return coincidentes[0] || null;
}

export function registrarCierreCajaLocal(
  cuitRaw,
  resumen = {},
  {
    isDemo = false,
    observacion = '',
    diferenciaArqueo = null,
    sincronizadoEstudio = true,
    ahora = new Date()
  } = {}
) {
  const fechaRef =
    ahora instanceof Date && !Number.isNaN(ahora.getTime()) ? ahora : new Date();
  const fechaISO = resumen?.fecha || getHoyISO();
  const unidadId = String(resumen?.unidadId || 'U-1').trim() || 'U-1';
  const unidadExplotacion = resumen?.unidadExplotacion || 'Local / Comercio';
  const ventasEfectivoHoy = round2(resumen?.ventasEfectivoHoy);
  const ingresosCambioHoy = round2(resumen?.ingresosCambioHoy);
  const retirosEfectivoHoy = round2(resumen?.retirosEfectivoHoy);
  const efectivoNeto = round2(
    resumen?.efectivoNeto !== undefined
      ? resumen.efectivoNeto
      : resumen?.totalEfectivo !== undefined
        ? resumen.totalEfectivo
        : ventasEfectivoHoy + ingresosCambioHoy - retirosEfectivoHoy
  );
  const transferenciaMp = round2(resumen?.transferenciaMp);
  const tarjetaDebito = round2(resumen?.tarjetaDebito);
  const totalDigital = round2(
    resumen?.totalDigital !== undefined ? resumen.totalDigital : transferenciaMp + tarjetaDebito
  );
  const totalNetoCaja = round2(
    resumen?.totalNetoCaja !== undefined ? resumen.totalNetoCaja : efectivoNeto + totalDigital
  );
  const difNum =
    diferenciaArqueo !== null &&
    diferenciaArqueo !== undefined &&
    String(diferenciaArqueo).trim() !== ''
      ? round2(parseMontoSeguro(diferenciaArqueo, 0))
      : null;

  const cierre = {
    id: `CC-${fechaISO}-${unidadId}-${fechaRef.getTime()}`,
    fecha: fechaISO,
    cerradoEn: fechaRef.toISOString(),
    horaCierre: formatearHoraHHMM(fechaRef),
    unidadId,
    unidadExplotacion,
    tipoUnidad: resumen?.tipoUnidad || 'COMERCIO',
    puntoVentaArca: resumen?.puntoVentaArca || 1,
    cantidadOperaciones: Number(resumen?.cantidadOperaciones) || 0,
    totalVendidoHoy: round2(resumen?.totalVendidoHoy),
    totalCobradoRealHoy: round2(
      resumen?.totalCobradoRealHoy !== undefined
        ? resumen.totalCobradoRealHoy
        : resumen?.totalVendidoHoy
    ),
    ventasEfectivoHoy,
    ingresosCambioHoy,
    retirosEfectivoHoy,
    efectivoNeto,
    totalEfectivo: efectivoNeto,
    transferenciaMp,
    tarjetaDebito,
    totalDigital,
    totalNetoCaja,
    totalFacturado: round2(resumen?.totalFacturado),
    totalFacturaPedida: round2(resumen?.totalFacturaPedida),
    totalAnotadoSinFacturar: round2(resumen?.totalAnotadoSinFacturar),
    totalPendienteFacturar: round2(
      resumen?.totalPendienteFacturar !== undefined
        ? resumen.totalPendienteFacturar
        : (Number(resumen?.totalAnotadoSinFacturar) || 0) +
            (Number(resumen?.totalFacturaPedida) || 0)
    ),
    anuladasNcHoyCount: Number(resumen?.anuladasNcHoyCount) || 0,
    anuladasNcHoyMonto: round2(resumen?.anuladasNcHoyMonto),
    pendienteCobroHoyCount: Number(resumen?.pendienteCobroHoyCount) || 0,
    pendienteCobroHoyMonto: round2(resumen?.pendienteCobroHoyMonto),
    fiadosPendientesCount: Number(resumen?.fiadosPendientesCount) || 0,
    fiadosPendientesMonto: round2(resumen?.fiadosPendientesMonto),
    observacion: String(observacion || resumen?.observacion || '').trim(),
    diferenciaArqueo: difNum,
    estado: 'CERRADA',
    reabiertaEn: '',
    sincronizadoEstudio: Boolean(sincronizadoEstudio)
  };

  const existentes = leerCierresCaja(cuitRaw, { isDemo });
  const filtrados = existentes.filter(
    (c) => !(c.fecha === fechaISO && String(c.unidadId || 'U-1') === unidadId)
  );
  const cierres = guardarCierresCaja(cuitRaw, [cierre, ...filtrados], { isDemo });
  const movimientos = marcarCajaCerrada(cuitRaw, fechaISO, unidadId, {
    isDemo,
    unidadNombre: unidadExplotacion
  });

  return { cierre, cierres, movimientos };
}

export function reabrirCajaLocal(
  cuitRaw,
  fechaISO = getHoyISO(),
  unidadId = '',
  { isDemo = false, unidadNombre = '', ahora = new Date() } = {}
) {
  const fechaRef =
    ahora instanceof Date && !Number.isNaN(ahora.getTime()) ? ahora : new Date();
  const unidadFiltro = String(unidadId || '').trim();
  const existentes = leerCierresCaja(cuitRaw, { isDemo });
  let reabierto = false;
  const cierresActualizados = existentes.map((c) => {
    if (c.fecha !== fechaISO) return c;
    if (unidadFiltro && String(c.unidadId || 'U-1') !== unidadFiltro) return c;
    if (c.estado === 'REABIERTA') return c;
    reabierto = true;
    return {
      ...c,
      estado: 'REABIERTA',
      reabiertaEn: fechaRef.toISOString()
    };
  });
  const cierres = guardarCierresCaja(cuitRaw, cierresActualizados, { isDemo });

  const movsExistentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const movimientos = movsExistentes.map((m) => {
    if (m.fecha !== fechaISO) return m;
    if (unidadFiltro && !perteneceAUnidad(m, unidadFiltro, unidadNombre)) return m;
    if (!m.cerradoEnCaja) return m;
    return { ...m, cerradoEnCaja: false };
  });
  guardarMovimientosCuaderno(cuitRaw, movimientos, { isDemo });

  return { cierres, movimientos, reabierto };
}
