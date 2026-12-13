import { cleanCUIT, getHoyISO, parseMontoSeguro } from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

export const MEDIOS_COBRO_CUADERNO = [
  'Efectivo',
  'Transferencia / QR',
  'Tarjeta',
  'A cobrar / Fiado'
];

export const MEDIOS_COBRO_EFECTIVOS = ['Efectivo', 'Transferencia / QR', 'Tarjeta'];

export const ESTADOS_FISCALES = {
  ANOTADO_CUADERNO: 'ANOTADO_CUADERNO',
  FACTURADO_ARCA: 'FACTURADO_ARCA',
  FIADO_PENDIENTE: 'FIADO_PENDIENTE'
};

const STORAGE_PREFIX = 'gr_cuaderno_ventas_v1_';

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
  return m.includes('transferencia') || m.includes('qr') || m.includes('tarjeta') || m.includes('mp') || m.includes('mercado');
}

export function mapearMedioCobroACondicionVenta(medioCobro = '') {
  const m = String(medioCobro || '').toLowerCase();
  if (m.includes('efectivo') || m === 'contado') return 'Contado';
  if (m.includes('tarjeta')) return 'Tarjeta de Débito';
  if (m.includes('fiado') || m.includes('cobrar')) return 'Cuenta Corriente';
  return 'Transferencia / Mercado Pago';
}

function crearMovimientosDemoIniciales() {
  const hoy = getHoyISO();
  return [
    {
      id: 'CUAD-DEMO-1',
      fecha: hoy,
      hora: '09:40',
      importe: 38500,
      detalle: 'Venta mostrador — repuestos y accesorios',
      medioCobro: 'Transferencia / QR',
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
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

export function leerMovimientosCuaderno(cuitRaw = '', { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${STORAGE_PREFIX}${cuit}`;
  const stored = isDemo ? leerJsonSessionSeguro(clave, null) : leerJsonSeguro(clave, null);
  if (Array.isArray(stored)) {
    return stored;
  }
  if (isDemo) {
    const semilla = crearMovimientosDemoIniciales();
    guardarJsonSessionSeguro(clave, semilla);
    return semilla;
  }
  return [];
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
    estadoFiscal: esFiado
      ? ESTADOS_FISCALES.FIADO_PENDIENTE
      : data.estadoFiscal || ESTADOS_FISCALES.ANOTADO_CUADERNO,
    unidadId: String(data.unidadId || 'U-1'),
    unidadExplotacion: String(data.unidadExplotacion || 'Local / Comercio'),
    tipoUnidad: String(data.tipoUnidad || 'COMERCIO').toUpperCase() === 'SERVICIOS' ? 'SERVICIOS' : 'COMERCIO',
    puntoVentaArca: Math.max(1, Number(data.puntoVentaArca) || 1),
    clienteNombre: String(data.clienteNombre || '').trim(),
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
    return {
      ...m,
      estadoFiscal: ESTADOS_FISCALES.FACTURADO_ARCA,
      numeroComprobante: String(numeroComprobante || m.numeroComprobante || '').trim(),
      cae: String(cae || m.cae || '').trim(),
      vtoCae: String(vtoCae || m.vtoCae || '').trim()
    };
  });

  guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  return actualizados;
}

export function calcularTableroDia(
  movimientos = [],
  fechaISO = getHoyISO(),
  unidadIdFiltro = ''
) {
  const lista = (Array.isArray(movimientos) ? movimientos : []).filter((m) => {
    if (!m || typeof m !== 'object') return false;
    if (unidadIdFiltro && m.unidadId && m.unidadId !== unidadIdFiltro) return false;
    return true;
  });

  const fiadosPendientes = lista.filter(
    (m) => m.estadoFiscal === ESTADOS_FISCALES.FIADO_PENDIENTE
  );
  const fiadosTotalMonto =
    Math.round(fiadosPendientes.reduce((acc, m) => acc + parseMontoSeguro(m.importe, 0), 0) * 100) /
    100;

  const delDiaCobrados = lista.filter(
    (m) => m.fecha === fechaISO && m.estadoFiscal !== ESTADOS_FISCALES.FIADO_PENDIENTE
  );

  let vendidoHoy = 0;
  let cobradoDigital = 0;
  let efectivoEnCaja = 0;
  let facturadoHoy = 0;

  delDiaCobrados.forEach((m) => {
    const imp = parseMontoSeguro(m.importe, 0);
    vendidoHoy += imp;
    if (esCobroDigital(m.medioCobro)) {
      cobradoDigital += imp;
    } else {
      efectivoEnCaja += imp;
    }
    if (m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA) {
      facturadoHoy += imp;
    }
  });

  const digitalesSinFacturar = lista.filter(
    (m) =>
      esCobroDigital(m.medioCobro) &&
      m.estadoFiscal === ESTADOS_FISCALES.ANOTADO_CUADERNO
  );

  return {
    fechaISO,
    movimientosDia: delDiaCobrados,
    vendidoHoy: Math.round(vendidoHoy * 100) / 100,
    cobradoDigital: Math.round(cobradoDigital * 100) / 100,
    efectivoEnCaja: Math.round(efectivoEnCaja * 100) / 100,
    facturadoHoy: Math.round(facturadoHoy * 100) / 100,
    sinFacturarDigitales: digitalesSinFacturar,
    sinFacturarDigitalesCount: digitalesSinFacturar.length,
    fiadosPendientes,
    fiadosPendientesCount: fiadosPendientes.length,
    fiadosTotalMonto
  };
}

export function construirResumenCierreDiario(
  movimientos = [],
  fechaISO = getHoyISO(),
  unidad = null
) {
  const tablero = calcularTableroDia(movimientos, fechaISO, unidad?.id || '');
  const sinFacturarHoy = tablero.movimientosDia
    .filter((m) => m.estadoFiscal === ESTADOS_FISCALES.ANOTADO_CUADERNO)
    .reduce((acc, m) => acc + parseMontoSeguro(m.importe, 0), 0);

  return {
    fecha: fechaISO,
    unidadExplotacion: unidad?.nombreComercial || 'Local / Comercio',
    unidadId: unidad?.id || 'U-1',
    tipoUnidad: unidad?.tipo || 'COMERCIO',
    puntoVentaArca: unidad?.puntoVentaArca || 1,
    cantidadOperaciones: tablero.movimientosDia.length,
    totalVendidoHoy: tablero.vendidoHoy,
    totalEfectivo: tablero.efectivoEnCaja,
    totalDigital: tablero.cobradoDigital,
    totalFacturado: tablero.facturadoHoy,
    totalAnotadoSinFacturar: Math.round(sinFacturarHoy * 100) / 100,
    fiadosPendientesCount: tablero.fiadosPendientesCount,
    fiadosPendientesMonto: tablero.fiadosTotalMonto
  };
}

export function marcarCajaCerrada(
  cuitRaw,
  fechaISO = getHoyISO(),
  unidadId = '',
  { isDemo = false } = {}
) {
  const existentes = leerMovimientosCuaderno(cuitRaw, { isDemo });
  const actualizados = existentes.map((m) => {
    if (m.fecha !== fechaISO) return m;
    if (unidadId && m.unidadId && m.unidadId !== unidadId) return m;
    if (m.estadoFiscal === ESTADOS_FISCALES.FIADO_PENDIENTE) return m;
    return { ...m, cerradoEnCaja: true };
  });
  guardarMovimientosCuaderno(cuitRaw, actualizados, { isDemo });
  return actualizados;
}
