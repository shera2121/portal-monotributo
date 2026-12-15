import { ESTUDIO_INFO } from '../config.js';
import { normalizarTelefonoWhatsAppAR } from './agendaClientes.js';
import {
  cleanCUIT,
  formatARS,
  formatCUIT,
  getHoyISO,
  getPeriodoActual,
  parseMontoSeguro
} from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

export const STORAGE_PRESTAMOS_PREFIX = 'gr_prestamos_activos_';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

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

/**
 * Calcula el CFT efectivo anual estimado resolviendo la tasa mensual `r`
 * mediante búsqueda binaria (60 iteraciones) en:
 *   valorCuota * (1 - (1 + r)^(-n)) / r = montoRecibido
 * y anualizando como ((1 + r)^12 - 1) * 100.
 */
export function calcularCftEstimadoAnual(montoRecibido, cantidadCuotas, valorCuota) {
  const monto = Number(montoRecibido) || 0;
  const n = Math.round(Number(cantidadCuotas) || 0);
  const cuota = Number(valorCuota) || 0;

  if (monto <= 0 || n <= 0 || cuota <= 0) return 0;
  if (cuota * n <= monto) return 0;

  // Caso especial n = 1
  if (n === 1) {
    const r = cuota / monto - 1;
    const cft1 = (Math.pow(1 + r, 12) - 1) * 100;
    return Math.round(cft1 * 10) / 10;
  }

  let low = 0.000001;
  let high = 5; // hasta 500% mensual
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    const vp = cuota * ((1 - Math.pow(1 + mid, -n)) / mid);
    if (vp > monto) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const rMensual = (low + high) / 2;
  const cftAnual = (Math.pow(1 + rMensual, 12) - 1) * 100;
  if (!Number.isFinite(cftAnual) || cftAnual < 0) return 0;
  return Math.round(cftAnual * 10) / 10;
}

/**
 * Evalúa conveniencia de un préstamo según CFT, destino y capacidad mensual real del negocio.
 */
export function evaluarPrestamo({
  montoRecibido = 0,
  cantidadCuotas = 0,
  valorCuota = 0,
  destino = 'INVERSION',
  cftInformado = 0,
  resumenMes = null
} = {}) {
  const monto = Math.max(0, r2(parseMontoSeguro(montoRecibido, 0)));
  const cuotas = Math.max(0, Math.round(parseMontoSeguro(cantidadCuotas, 0)));
  const cuota = Math.max(0, r2(parseMontoSeguro(valorCuota, 0)));
  const destinoNorm =
    String(destino || '').toUpperCase() === 'GASTOS_DEUDAS' ? 'GASTOS_DEUDAS' : 'INVERSION';
  const cftInf = Math.max(0, Math.round(parseMontoSeguro(cftInformado, 0) * 10) / 10);

  const totalADevolver = r2(cuota * cuotas);
  const costoExtra = r2(Math.max(0, totalADevolver - monto));
  const devolvesPorCada100 = monto > 0 ? Math.round((totalADevolver / monto) * 100) : 0;
  const cftEstimadoAnual = calcularCftEstimadoAnual(monto, cuotas, cuota);
  const alertaCftOculto = cftInf > 0 && cftEstimadoAnual - cftInf > 10;
  const cftEfectivo = Math.max(cftEstimadoAnual, cftInf);

  const totalCobradoMes = Math.max(0, r2(resumenMes?.totalCobradoMes || 0));
  const limiteLibre = Math.max(0, r2(resumenMes?.limiteLibre || 0));
  const gastosYCuotasPagadasMes = Math.max(
    0,
    r2(
      resumenMes?.gastosEfectivosMes ??
        resumenMes?.gastosYCuotasPagadasMes ??
        resumenMes?.gastosMes ??
        0
    )
  );
  const reservaActual = Math.max(
    0,
    r2(
      (resumenMes?.gastosFijosPendientes || 0) +
        (resumenMes?.totalReservaYColchon ?? resumenMes?.reservaYColchon ?? 0)
    )
  );

  const nuevoLimiteLibre = r2(Math.max(0, limiteLibre - cuota));
  const faltanteMensual = r2(Math.max(0, cuota - limiteLibre));
  const puedePagarlo = totalCobradoMes > 0 ? cuota <= limiteLibre : null;
  const pesoSobreDisponiblePct =
    totalCobradoMes > 0 && limiteLibre > 0
      ? Math.round((cuota / limiteLibre) * 1000) / 10
      : null;

  // Mini barra "Así quedaría tu mes si lo sacás"
  const nuevaReservaYColchon = r2(reservaActual + cuota);
  let barraSimulada = { pctGastos: 0, pctReservaColchon: 0, pctLibre: 0 };
  if (totalCobradoMes > 0) {
    const denom = Math.max(totalCobradoMes, gastosYCuotasPagadasMes + nuevaReservaYColchon);
    const pctGastos = Math.round((gastosYCuotasPagadasMes / denom) * 1000) / 10;
    const pctReservaColchon = Math.round((nuevaReservaYColchon / denom) * 1000) / 10;
    const pctLibre = Math.max(0, Math.round((nuevoLimiteLibre / denom) * 1000) / 10);
    barraSimulada = { pctGastos, pctReservaColchon, pctLibre };
  }

  let semaforo = 'VERDE';
  let tituloVeredicto = 'Sí, lo podés pagar y se ve manejable';
  let consejoEstudio = '';

  const noAlcanzaConIngresos = totalCobradoMes > 0 && cuota > limiteLibre;
  const pesoMayor50 = pesoSobreDisponiblePct !== null && pesoSobreDisponiblePct > 50;
  const pesoEntre30y50 =
    pesoSobreDisponiblePct !== null && pesoSobreDisponiblePct > 30 && pesoSobreDisponiblePct <= 50;

  if (
    noAlcanzaConIngresos ||
    pesoMayor50 ||
    cftEfectivo > 110 ||
    (destinoNorm === 'GASTOS_DEUDAS' && cftEfectivo > 75)
  ) {
    semaforo = 'ROJO';
    tituloVeredicto = 'No te conviene — Riesgo alto';
  } else if (
    pesoEntre30y50 ||
    (cftEfectivo > 65 && cftEfectivo <= 110) ||
    destinoNorm === 'GASTOS_DEUDAS'
  ) {
    semaforo = 'AMARILLO';
    tituloVeredicto = 'Evaluá con cuidado';
  } else {
    semaforo = 'VERDE';
    tituloVeredicto = 'Sí, lo podés pagar y se ve manejable';
  }

  const detalleDestino =
    destinoNorm === 'INVERSION'
      ? 'invertir en el negocio'
      : 'cubrir gastos o deudas';

  if (totalCobradoMes <= 0) {
    if (semaforo === 'ROJO') {
      consejoEstudio = `El costo financiero (CFT ${cftEstimadoAnual.toFixed(1)}% anual) es muy alto para ${detalleDestino}. Además todavía no tenés cobros cargados este mes: registrá tus ingresos para validar si podés afrontar una cuota de ${formatARS(cuota)}.`;
    } else if (semaforo === 'AMARILLO') {
      consejoEstudio = `Conviene revisarlo con cuidado (CFT estimado ${cftEstimadoAnual.toFixed(1)}% anual para ${detalleDestino}). Cargá tus cobros del mes en Inicio para verificar si te alcanza para pagar ${formatARS(cuota)} por mes.`;
    } else {
      consejoEstudio = `El costo luce razonable (CFT estimado ${cftEstimadoAnual.toFixed(1)}% anual para invertir). Registrá tus cobros del mes para confirmar que podés pagar ${formatARS(cuota)} por mes sin ajustarte.`;
    }
  } else if (noAlcanzaConIngresos) {
    consejoEstudio = `Hoy no te alcanza con lo que cobraste este mes: la cuota de ${formatARS(cuota)} supera tu disponible libre en ${formatARS(faltanteMensual)} después de gastos, impuestos y colchón del 15%. Conviene no tomarlo o buscar un monto menor.`;
  } else if (semaforo === 'ROJO') {
    consejoEstudio = `Aunque hoy cubrís la cuota, el riesgo es alto: ${
      cftEfectivo > 110 || (destinoNorm === 'GASTOS_DEUDAS' && cftEfectivo > 75)
        ? `el CFT de ${cftEstimadoAnual.toFixed(1)}% anual es muy caro para ${detalleDestino}`
        : `la cuota consume más del 50% de tu disponible mensual`
    }. Te quedarían ${formatARS(nuevoLimiteLibre)} libres al mes.`;
  } else if (semaforo === 'AMARILLO') {
    consejoEstudio = `Te alcanza para pagarlo (te quedarían ${formatARS(nuevoLimiteLibre)} libres al mes después de reserva y colchón 15%), pero evaluá bien el CFT de ${cftEstimadoAnual.toFixed(1)}% anual${
      destinoNorm === 'GASTOS_DEUDAS' ? ' al ser para cubrir gastos o deudas' : ''
    }.`;
  } else {
    consejoEstudio = `Podés pagarlo tranquilo y el costo se ve razonable (CFT ${cftEstimadoAnual.toFixed(1)}% anual para invertir). Sumando esta cuota a tu Reserva y Colchón 15%, te quedarían ${formatARS(nuevoLimiteLibre)} libres por mes.`;
  }

  return {
    montoRecibido: monto,
    cantidadCuotas: cuotas,
    valorCuota: cuota,
    destino: destinoNorm,
    cftInformado: cftInf,
    totalADevolver,
    costoExtra,
    devolvesPorCada100,
    cftEstimadoAnual,
    cftEfectivo,
    alertaCftOculto,
    nuevoLimiteLibre,
    faltanteMensual,
    puedePagarlo,
    pesoSobreDisponiblePct,
    barraSimulada,
    semaforo,
    tituloVeredicto,
    consejoEstudio
  };
}

export function leerPrestamosCliente(cuitRaw = '', { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${STORAGE_PRESTAMOS_PREFIX}${cuit}`;
  const stored = isDemo ? leerJsonSessionSeguro(clave, null) : leerJsonSeguro(clave, null);
  return Array.isArray(stored) ? stored : [];
}

export function guardarPrestamosCliente(cuitRaw = '', lista = [], { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw) || 'anon';
  const clave = `${STORAGE_PRESTAMOS_PREFIX}${cuit}`;
  const segura = Array.isArray(lista) ? lista : [];
  if (isDemo) {
    guardarJsonSessionSeguro(clave, segura);
  } else {
    guardarJsonSeguro(clave, segura);
  }
  return segura;
}

export function crearPrestamoActivo({
  id = '',
  nombre = '',
  montoRecibido = 0,
  cantidadCuotas = 1,
  valorCuota = 0,
  destino = 'INVERSION',
  cftEstimadoAnual = 0,
  medioIngreso = 'BANCO',
  fechaIngreso = getHoyISO(),
  registrarIngresoEnCaja = true,
  cuotasYaPagadas = 0
} = {}) {
  const cuotasTotal = Math.max(1, Math.round(parseMontoSeguro(cantidadCuotas, 1)));
  const pagadas = Math.min(cuotasTotal, Math.max(0, Math.round(parseMontoSeguro(cuotasYaPagadas, 0))));
  const monto = Math.max(0, r2(parseMontoSeguro(montoRecibido, 0)));
  const cuota = Math.max(0, r2(parseMontoSeguro(valorCuota, 0)));
  const cft =
    parseMontoSeguro(cftEstimadoAnual, 0) > 0
      ? Math.round(parseMontoSeguro(cftEstimadoAnual, 0) * 10) / 10
      : calcularCftEstimadoAnual(monto, cuotasTotal, cuota);

  return {
    id: String(id || `PRES-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    nombre: String(nombre || '').trim() || 'Préstamo comercial',
    montoRecibido: monto,
    cantidadCuotas: cuotasTotal,
    valorCuota: cuota,
    destino: String(destino || '').toUpperCase() === 'GASTOS_DEUDAS' ? 'GASTOS_DEUDAS' : 'INVERSION',
    cftEstimadoAnual: cft,
    medioIngreso: String(medioIngreso || '').toUpperCase() === 'EFECTIVO' ? 'EFECTIVO' : 'BANCO',
    fechaIngreso: String(fechaIngreso || getHoyISO()).trim(),
    registrarIngresoEnCaja: Boolean(registrarIngresoEnCaja),
    cuotasPagadas: pagadas,
    estado: pagadas >= cuotasTotal ? 'FINALIZADO' : 'ACTIVO',
    pagos: [],
    creadoEn: new Date().toISOString()
  };
}

export function registrarPagoCuotaPrestamo(
  prestamo,
  { fecha = getHoyISO(), mesKey = '', medioPago = 'BANCO', monto } = {}
) {
  if (!prestamo || typeof prestamo !== 'object') {
    return { ok: false, error: 'Préstamo inválido.' };
  }

  const mesObjetivo = String(mesKey || (fecha ? String(fecha).slice(0, 7) : '') || getPeriodoActual()).trim();
  const pagosPrevios = Array.isArray(prestamo.pagos) ? prestamo.pagos : [];
  if (pagosPrevios.some((p) => p?.mesKey === mesObjetivo)) {
    return { ok: false, error: `Ya registraste el pago de la cuota de ${mesObjetivo}.`, duplicadoMes: true };
  }

  const totalCuotas = Math.max(1, Math.round(Number(prestamo.cantidadCuotas) || 1));
  const pagadasPrev = Math.max(0, Math.round(Number(prestamo.cuotasPagadas) || 0));
  if (pagadasPrev >= totalCuotas || prestamo.estado === 'FINALIZADO') {
    return { ok: false, error: 'Este préstamo ya completó todas sus cuotas.' };
  }

  const montoFinal = r2(
    monto !== undefined ? Math.max(0, parseMontoSeguro(monto, prestamo.valorCuota)) : prestamo.valorCuota
  );
  const nuevoPago = {
    id: `PAGO-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    numeroCuota: pagadasPrev + 1,
    mesKey: mesObjetivo,
    fecha: String(fecha || getHoyISO()).trim(),
    monto: montoFinal,
    medioPago: String(medioPago || '').toUpperCase() === 'EFECTIVO' ? 'EFECTIVO' : 'BANCO'
  };

  const nuevasPagadas = Math.min(totalCuotas, pagadasPrev + 1);
  const actualizado = {
    ...prestamo,
    cuotasPagadas: nuevasPagadas,
    estado: nuevasPagadas >= totalCuotas ? 'FINALIZADO' : 'ACTIVO',
    pagos: [nuevoPago, ...pagosPrevios]
  };

  return { ok: true, pago: nuevoPago, prestamo: actualizado };
}

export function deshacerPagoCuotaMes(prestamo, mesKey = getPeriodoActual()) {
  if (!prestamo || typeof prestamo !== 'object') {
    return { ok: false, error: 'Préstamo inválido.' };
  }
  const pagosPrevios = Array.isArray(prestamo.pagos) ? prestamo.pagos : [];
  const pagosFiltrados = pagosPrevios.filter((p) => p?.mesKey !== mesKey);
  if (pagosFiltrados.length === pagosPrevios.length) {
    return { ok: false, error: `No se encontró un pago en ${mesKey} para deshacer.`, prestamo };
  }

  const totalCuotas = Math.max(1, Math.round(Number(prestamo.cantidadCuotas) || 1));
  const nuevasPagadas = Math.max(0, (Number(prestamo.cuotasPagadas) || 0) - 1);
  const actualizado = {
    ...prestamo,
    cuotasPagadas: nuevasPagadas,
    estado: nuevasPagadas >= totalCuotas ? 'FINALIZADO' : 'ACTIVO',
    pagos: pagosFiltrados
  };

  return { ok: true, prestamo: actualizado };
}

export function construirUrlWhatsappPrestamo({ cliente = null, evaluacion = null, nombre = '' } = {}) {
  const telEstudio = normalizarTelefonoWhatsAppAR(
    cliente?.whatsappEstudio || cliente?.telefonoEstudio || ESTUDIO_INFO.whatsappContacto || ''
  );
  const cuitFmt = cliente?.CUIT ? ` (CUIT ${formatCUIT(cliente.CUIT)})` : '';
  const titulo = nombre ? ` "${nombre}"` : '';
  const destinoTxt =
    evaluacion?.destino === 'GASTOS_DEUDAS' ? 'Cubrir gastos o deudas' : 'Invertir en el negocio';
  const libreTxt =
    evaluacion?.totalADevolver > 0 && evaluacion?.puedePagarlo !== null
      ? `Me quedarían ${formatARS(evaluacion.nuevoLimiteLibre)} libres al mes.`
      : 'Quería validar si me conviene tomarlo según mi flujo actual.';

  const msg = `Hola ${ESTUDIO_INFO.nombreCorto}! Soy ${cliente?.Cliente || 'contribuyente'}${cuitFmt}. Estuve evaluando un préstamo${titulo}:
• Recibo en mano: ${formatARS(evaluacion?.montoRecibido || 0)}
• Cuotas: ${evaluacion?.cantidadCuotas || 0} cuotas de ${formatARS(evaluacion?.valorCuota || 0)}
• Total a devolver: ${formatARS(evaluacion?.totalADevolver || 0)} (CFT estimado: ${evaluacion?.cftEstimadoAnual ?? 0}% anual)
• Destino: ${destinoTxt}
• ${libreTxt}
¿Qué opinan?`;

  return telEstudio
    ? `https://wa.me/${telEstudio}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}
