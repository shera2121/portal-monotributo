import {
  cleanCUIT,
  getHoyISO,
  getPeriodoActual,
  parseMontoSeguro
} from './fiscalCalculations.js';
import { CLASIFICACIONES_COMPROBANTE } from './ocrMapper.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

export const STORAGE_GASTOS_FIJOS_PREFIX = 'gr_gastos_fijos_';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const PLANTILLAS_GASTOS_FIJOS = [
  { id: 'alquiler', nombre: 'Alquiler', clasificacionGasto: 'Gasto operativo' },
  { id: 'luz-gas', nombre: 'Luz / Gas', clasificacionGasto: 'Gasto operativo' },
  { id: 'internet-celular', nombre: 'Internet / Celular', clasificacionGasto: 'Gasto operativo' },
  { id: 'honorarios', nombre: 'Honorarios Estudio', clasificacionGasto: 'Pago Honorarios' },
  { id: 'sueldos', nombre: 'Sueldos / Colaborador', clasificacionGasto: 'Gasto operativo' },
  { id: 'otro', nombre: 'Otro', clasificacionGasto: 'Gasto operativo' }
];

function leerJsonSessionSeguro(clave, fallback = null) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(clave);
      return raw ? JSON.parse(raw) : fallback;
    }
  } catch {
    // Ignorar en entornos sin sessionStorage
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

export function normalizarClasificacionGastoFijo(valor = '') {
  const txt = String(valor || '').trim();
  if (!txt) return 'Gasto operativo';
  const low = txt.toLowerCase();
  if (low.includes('honorario')) return 'Pago Honorarios';
  if (low === 'gastos operativos' || low === 'gasto operativo') return 'Gasto operativo';
  const exacta = CLASIFICACIONES_COMPROBANTE.find((c) => c.toLowerCase() === low);
  return exacta || 'Gasto operativo';
}

export function leerGastosFijosCliente(cuitRaw = '', { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${STORAGE_GASTOS_FIJOS_PREFIX}${cuit}`;
  const stored = isDemo ? leerJsonSessionSeguro(clave, null) : leerJsonSeguro(clave, null);
  return Array.isArray(stored) ? stored : [];
}

export function guardarGastosFijosCliente(cuitRaw = '', lista = [], { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${STORAGE_GASTOS_FIJOS_PREFIX}${cuit}`;
  const segura = Array.isArray(lista) ? lista : [];
  if (isDemo) {
    guardarJsonSessionSeguro(clave, segura);
  } else {
    guardarJsonSeguro(clave, segura);
  }
  return segura;
}

export function crearGastoFijo({
  id = '',
  nombre = '',
  monto = 0,
  clasificacionGasto = 'Gasto operativo',
  activo = true,
  pagosPorMes = {}
} = {}) {
  const nombreLimpio = String(nombre || '').trim() || 'Gasto fijo';
  const montoFinal = r2(Math.max(0, parseMontoSeguro(monto, 0)));
  const pagosSeguros =
    pagosPorMes && typeof pagosPorMes === 'object' && !Array.isArray(pagosPorMes)
      ? { ...pagosPorMes }
      : {};

  return {
    id: String(id || `GF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    nombre: nombreLimpio,
    monto: montoFinal,
    clasificacionGasto: normalizarClasificacionGastoFijo(clasificacionGasto),
    activo: activo !== false,
    pagosPorMes: pagosSeguros,
    creadoEn: new Date().toISOString()
  };
}

export function obtenerPagoGastoFijoMes(gasto, mesKey = getPeriodoActual()) {
  if (!gasto || typeof gasto !== 'object') return null;
  const mes = String(mesKey || getPeriodoActual()).trim();
  const registro = gasto.pagosPorMes && typeof gasto.pagosPorMes === 'object'
    ? gasto.pagosPorMes[mes]
    : null;
  if (!registro || registro.pagado !== true) return null;
  return registro;
}

export function estaGastoFijoPagadoEnMes(gasto, mesKey = getPeriodoActual()) {
  return Boolean(obtenerPagoGastoFijoMes(gasto, mesKey));
}

export function marcarGastoFijoPagadoMes(
  gasto,
  { mesKey = '', viaComprobante = false, medioPago = 'BANCO', fecha = getHoyISO() } = {}
) {
  if (!gasto || typeof gasto !== 'object') return gasto;
  const fechaNorm = String(fecha || getHoyISO()).trim();
  const mesObjetivo = String(
    mesKey || (fechaNorm ? fechaNorm.slice(0, 7) : '') || getPeriodoActual()
  ).trim();
  const esConBoleta = Boolean(viaComprobante);
  const pagosPrevios =
    gasto.pagosPorMes && typeof gasto.pagosPorMes === 'object' && !Array.isArray(gasto.pagosPorMes)
      ? gasto.pagosPorMes
      : {};

  const registroMes = {
    pagado: true,
    viaComprobante: esConBoleta,
    ...(esConBoleta
      ? {}
      : { medioPago: String(medioPago || '').toUpperCase() === 'EFECTIVO' ? 'EFECTIVO' : 'BANCO' }),
    fecha: fechaNorm
  };

  return {
    ...gasto,
    pagosPorMes: {
      ...pagosPrevios,
      [mesObjetivo]: registroMes
    }
  };
}

export function deshacerPagoGastoFijoMes(gasto, mesKey = getPeriodoActual()) {
  if (!gasto || typeof gasto !== 'object') return gasto;
  const mesObjetivo = String(mesKey || getPeriodoActual()).trim();
  const pagosPrevios =
    gasto.pagosPorMes && typeof gasto.pagosPorMes === 'object' && !Array.isArray(gasto.pagosPorMes)
      ? gasto.pagosPorMes
      : {};

  if (!Object.prototype.hasOwnProperty.call(pagosPrevios, mesObjetivo)) {
    return gasto;
  }

  const copiaPagos = { ...pagosPrevios };
  delete copiaPagos[mesObjetivo];

  return {
    ...gasto,
    pagosPorMes: copiaPagos
  };
}

export function editarGastoFijo(lista = [], id = '', cambios = {}) {
  const arr = Array.isArray(lista) ? lista : [];
  return arr.map((item) => {
    if (!item || item.id !== id) return item;
    return {
      ...item,
      ...(cambios.nombre !== undefined
        ? { nombre: String(cambios.nombre || '').trim() || item.nombre }
        : {}),
      ...(cambios.monto !== undefined
        ? { monto: r2(Math.max(0, parseMontoSeguro(cambios.monto, item.monto))) }
        : {}),
      ...(cambios.clasificacionGasto !== undefined
        ? { clasificacionGasto: normalizarClasificacionGastoFijo(cambios.clasificacionGasto) }
        : {}),
      ...(cambios.activo !== undefined ? { activo: Boolean(cambios.activo) } : {})
    };
  });
}

export function eliminarGastoFijo(lista = [], id = '') {
  const arr = Array.isArray(lista) ? lista : [];
  return arr.filter((item) => item && item.id !== id);
}
