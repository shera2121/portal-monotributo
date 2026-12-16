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

export const REFERENCIA_CFT_ARGENTINA = {
  vigencia: 'Dic. 2026',
  pisoBancarioPreferencial: 95, // Galicia Éminent ~59%, Macro esp. ~83%, BNA haberes ~89%
  techoBancarioEstandar: 135, // BNA Libre Destino Monotributo ~129%, Ciudad ~132%
  techoMercadoMedioAlto: 195, // Santander ~143%, Provincia ~159%, Macro abierto ~171%
  techoGastosDeudas: 160 // Tope máximo tolerable si es para cubrir gastos/deudas
};

export function clasificarNivelCft(cftEfectivo = 0) {
  const cft = Number(cftEfectivo) || 0;
  if (cft <= REFERENCIA_CFT_ARGENTINA.pisoBancarioPreferencial) {
    return {
      codigo: 'PISO_BANCARIO',
      label: 'Muy buena tasa (piso bancario)'
    };
  }
  if (cft <= REFERENCIA_CFT_ARGENTINA.techoBancarioEstandar) {
    return {
      codigo: 'BANCARIO_ESTANDAR',
      label: 'Tasa bancaria estándar (Argentina)'
    };
  }
  if (cft <= REFERENCIA_CFT_ARGENTINA.techoMercadoMedioAlto) {
    return {
      codigo: 'MEDIA_ALTA',
      label: 'Tasa media-alta (compará antes con tu banco)'
    };
  }
  return {
    codigo: 'MUY_CARA',
    label: 'Tasa muy cara (nivel fintech / financiera)'
  };
}

function textoComparacionBancoArgentina(cftEfectivo = 0) {
  const cft = Number(cftEfectivo) || 0;
  if (cft <= REFERENCIA_CFT_ARGENTINA.pisoBancarioPreferencial) {
    return 'Está en el piso más bajo que hoy ofrecen los bancos (~60%–95% CFTEA).';
  }
  if (cft <= REFERENCIA_CFT_ARGENTINA.techoBancarioEstandar) {
    return 'Está dentro del promedio bancario actual para monotributistas (~100%–135% CFTEA). Conviene si la inversión en mercadería o herramientas te genera más rendimiento que ese costo.';
  }
  if (cft <= REFERENCIA_CFT_ARGENTINA.techoMercadoMedioAlto) {
    return 'Es más caro que un banco público o tradicional (~95%–135% CFTEA). Consultá primero si tu banco te ofrece una línea más baja.';
  }
  return 'Es un costo muy alto (típico de billeteras o financieras) frente a bancos que hoy rondan el 95%–145% CFTEA.';
}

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

  const nivelCftInfo = clasificarNivelCft(cftEfectivo);

  let semaforo = 'VERDE';
  let tituloVeredicto = 'Sí, lo podés pagar y está en tasa de mercado';
  let consejoEstudio = '';

  const noAlcanzaConIngresos = totalCobradoMes > 0 && cuota > limiteLibre;
  const pesoMayor45 = pesoSobreDisponiblePct !== null && pesoSobreDisponiblePct > 45;
  const pesoEntre30y45 =
    pesoSobreDisponiblePct !== null && pesoSobreDisponiblePct > 30 && pesoSobreDisponiblePct <= 45;

  if (
    noAlcanzaConIngresos ||
    pesoMayor45 ||
    cftEfectivo > REFERENCIA_CFT_ARGENTINA.techoMercadoMedioAlto ||
    (destinoNorm === 'GASTOS_DEUDAS' && cftEfectivo > REFERENCIA_CFT_ARGENTINA.techoGastosDeudas)
  ) {
    semaforo = 'ROJO';
    tituloVeredicto = 'No te conviene — Riesgo alto';
  } else if (
    pesoEntre30y45 ||
    (cftEfectivo > REFERENCIA_CFT_ARGENTINA.techoBancarioEstandar &&
      cftEfectivo <= REFERENCIA_CFT_ARGENTINA.techoMercadoMedioAlto) ||
    destinoNorm === 'GASTOS_DEUDAS'
  ) {
    semaforo = 'AMARILLO';
    tituloVeredicto = 'Evaluá con cuidado';
  } else {
    semaforo = 'VERDE';
    tituloVeredicto = 'Sí, lo podés pagar y está en tasa de mercado';
  }

  const detalleDestino =
    destinoNorm === 'INVERSION'
      ? 'invertir en el negocio'
      : 'cubrir gastos o deudas';
  const comparacionCft = textoComparacionBancoArgentina(cftEfectivo);

  if (totalCobradoMes <= 0) {
    consejoEstudio = `Todavía no tenés cobros cargados este mes: registrá tus ingresos en Inicio para validar si podés afrontar una cuota de ${formatARS(cuota)} sumada a tu Reserva y Colchón 15%. El CFT estimado es ${cftEstimadoAnual.toFixed(1)}% anual para ${detalleDestino}. ${comparacionCft}`;
  } else if (noAlcanzaConIngresos) {
    consejoEstudio = `Hoy no te alcanza con lo que cobraste este mes: la cuota de ${formatARS(cuota)} supera tu disponible libre en ${formatARS(faltanteMensual)} después de gastos, Reserva y Colchón 15%. Conviene no tomarlo o buscar un monto menor. Con un CFT de ${cftEstimadoAnual.toFixed(1)}% anual: ${comparacionCft}`;
  } else if (semaforo === 'ROJO') {
    consejoEstudio = `Aunque hoy cubrís la cuota (sumándola a Reserva y Colchón 15% te quedarían ${formatARS(nuevoLimiteLibre)} libres al mes), el riesgo es alto: ${
      pesoMayor45
        ? 'la cuota consume más del 45% de tu disponible mensual'
        : `el CFT de ${cftEstimadoAnual.toFixed(1)}% anual es muy caro para ${detalleDestino}`
    }. ${comparacionCft}`;
  } else if (semaforo === 'AMARILLO') {
    if (destinoNorm === 'GASTOS_DEUDAS') {
      consejoEstudio = `Podés pagar la cuota (sumándola a Reserva y Colchón 15% te quedarían ${formatARS(nuevoLimiteLibre)} libres al mes), pero endeudarse para gastos fijos o deudas requiere cuidado y conviene revisar tu margen${
        pesoEntre30y45 ? ' porque la cuota toma entre el 30% y el 45% de tu disponible' : ''
      }. Con un CFT de ${cftEstimadoAnual.toFixed(1)}% anual: ${comparacionCft}`;
    } else {
      consejoEstudio = `Podés pagar la cuota (sumándola a Reserva y Colchón 15% te quedarían ${formatARS(nuevoLimiteLibre)} libres al mes)${
        pesoEntre30y45 ? ', aunque compromete entre el 30% y el 45% de tu disponible mensual' : ''
      }. Con un CFT de ${cftEstimadoAnual.toFixed(1)}% anual: ${comparacionCft}`;
    }
  } else {
    consejoEstudio = `Podés pagarlo tranquilo: sumando esta cuota a tu Reserva y Colchón 15%, te quedarían ${formatARS(nuevoLimiteLibre)} libres por mes. Con un CFT de ${cftEstimadoAnual.toFixed(1)}% anual para invertir: ${comparacionCft}`;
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
    nivelCft: nivelCftInfo.label,
    nivelCftCodigo: nivelCftInfo.codigo,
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
