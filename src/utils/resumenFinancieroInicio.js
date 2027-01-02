import {
  ESTADOS_FISCALES,
  SUBTIPOS_AJUSTE_EFECTIVO,
  esAjusteEfectivo,
  esCobroDigital
} from './cuadernoVentas.js';
import {
  formatARS,
  getPeriodoActual,
  normalizarTextoSinAcentos,
  parseMontoSeguro
} from './fiscalCalculations.js';
import { AR_TIMEZONE, toArYearMonth } from './arTime.js';
import { obtenerPagoGastoFijoMes } from './gastosFijos.js';
import { esResumenBancarioOMercadoPago } from './ocrMapper.js';

export { esResumenBancarioOMercadoPago };

export const PORCENTAJE_COLCHON_FINANCIERO = 0.15;

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function obtenerNombreMes(periodoYYYYMM = getPeriodoActual()) {
  const ymFallback = toArYearMonth(new Date());
  const m = String(periodoYYYYMM || ymFallback).match(/^(\d{4})-(\d{2})$/);
  const anio = m ? Number(m[1]) : Number(ymFallback.slice(0, 4));
  const mes = m ? Number(m[2]) : Number(ymFallback.slice(5, 7));
  try {
    const raw = new Intl.DateTimeFormat('es-AR', {
      month: 'long',
      timeZone: AR_TIMEZONE
    }).format(new Date(Date.UTC(anio, Math.max(0, mes - 1), 15, 12, 0, 0)));
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Este mes';
  } catch {
    return 'Este mes';
  }
}

export function extraerPeriodoYYYYMM(item) {
  if (!item || typeof item !== 'object') return '';
  const p = String(item.periodo || item.Periodo || item.Período || '').trim();
  if (/^\d{4}-\d{2}$/.test(p)) return p;

  const fechaRaw = String(item.fecha || item.fechaCobro || item.fechaComp || '').trim();
  if (/^\d{4}-\d{2}/.test(fechaRaw)) return fechaRaw.slice(0, 7);
  const mAr = fechaRaw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (mAr) return `${mAr[3]}-${mAr[2]}`;
  return '';
}

function esEstadoAnuladoODuplicado(estadoRaw = '') {
  const est = normalizarTextoSinAcentos(estadoRaw);
  return (
    est.includes('duplicad') ||
    est.includes('anulad') ||
    est.includes('rechazad') ||
    est.includes('cancelad')
  );
}

function esVentaEmitidaParaResumen(v) {
  if (!v || typeof v !== 'object') return false;
  const estCore = String(v.estadoCore || '').trim().toUpperCase();
  if (estCore) return estCore === 'EMITIDA';
  if (esEstadoAnuladoODuplicado(v.estado)) return false;
  const estLow = normalizarTextoSinAcentos(v.estado || '').toLowerCase();
  if (!String(v.cae || '').trim() && (estLow.includes('pendiente') || estLow.includes('solicitad'))) {
    return false;
  }
  return true;
}

export function esGastoMonotributo(gasto = {}) {
  if (!gasto || typeof gasto !== 'object') return false;
  if (esEstadoAnuladoODuplicado(gasto.estado)) return false;
  if (esResumenBancarioOMercadoPago(gasto)) return false;
  const texto = normalizarTextoSinAcentos(
    [gasto.clasificacion, gasto.categoriaGasto, gasto.tipoComprobante, gasto.observacion]
      .filter(Boolean)
      .join(' ')
  );
  return (
    texto.includes('pago vep / monotributo') ||
    texto.includes('pago vep/monotributo') ||
    /pago\s*vep|vep\s*\/\s*monotributo/.test(texto)
  );
}

function esCanalEfectivoVenta(venta = {}) {
  const txt = normalizarTextoSinAcentos(
    [venta.medioCobro, venta.condicionVenta].filter(Boolean).join(' ')
  );
  if (!txt) return false;
  if (esCobroDigital(txt)) return false;
  return txt.includes('contado') || txt.includes('efectivo');
}

function resolverMontosVenta(venta = {}) {
  const importe = Math.max(0, parseMontoSeguro(venta.importe ?? venta.total, 0));
  const estPago = normalizarTextoSinAcentos(venta.estadoPago || '');
  const canceladoRaw = parseMontoSeguro(venta.montoCancelado, 0);

  if (!estPago || estPago.includes('cobrad') || estPago.includes('pagad')) {
    return { cobrado: r2(importe), pendiente: 0 };
  }
  if (estPago.includes('parcial') || estPago.includes('pendiente')) {
    const cobrado = r2(Math.min(importe, Math.max(0, canceladoRaw)));
    const pendiente = r2(Math.max(0, importe - cobrado));
    return { cobrado, pendiente };
  }
  return { cobrado: r2(importe), pendiente: 0 };
}

function esNotaDeCreditoVenta(venta = {}) {
  const tipo = normalizarTextoSinAcentos(venta.tipoComprobante || '');
  return tipo.includes('nota de credito') || Number(venta.cbteTipo) === 13;
}

/**
 * Calcula los 4 indicadores diarios/mensuales, el colchón automático del 15%,
 * la distribución para el gráfico apilado y la recomendación determinística ($0 IA).
 */
export function calcularResumenFinancieroInicio({
  cliente = null,
  ventas = [],
  comprasGastos = [],
  movimientosCuaderno = [],
  prestamosActivos = [],
  gastosFijos = [],
  pendientesACobrarBackend = null,
  hasComercio = false,
  periodo = getPeriodoActual()
} = {}) {
  const listaVentas = Array.isArray(ventas) ? ventas : [];
  const listaGastos = Array.isArray(comprasGastos) ? comprasGastos : [];
  const listaCuaderno = Array.isArray(movimientosCuaderno) ? movimientosCuaderno : [];
  const listaPrestamos = Array.isArray(prestamosActivos) ? prestamosActivos : [];
  const listaGastosFijos = Array.isArray(gastosFijos) ? gastosFijos : [];
  const nombreMes = obtenerNombreMes(periodo);

  // 1. Ventas ARCA del mes y facturas pendientes
  let ventasEfectivoCobradoMes = 0;
  let ventasDigitalCobradoMes = 0;
  let notasCreditoMes = 0;
  let facturasPendientesTotal = 0;
  const presupuestosEnVentas = new Set();

  // Pre-escanear Facturas C ya marcadas como Anulada para evitar doble resta al procesar su NC C emitida
  const facturasYaAnuladasSet = new Set();
  listaVentas.forEach((v) => {
    if (!v || typeof v !== 'object') return;
    if (esNotaDeCreditoVenta(v)) return;
    if (!esEstadoAnuladoODuplicado(v.estado)) return;
    const mNro = String(v.numeroComprobante || '').match(/(\d{1,5})\s*-\s*(\d{1,8})/);
    if (mNro) {
      facturasYaAnuladasSet.add(`${String(Number(mNro[1]) || 1).padStart(5, '0')}-${String(Number(mNro[2]) || 0).padStart(8, '0')}`);
    }
  });

  listaVentas.forEach((v) => {
    if (!v || typeof v !== 'object') return;
    if (!esVentaEmitidaParaResumen(v)) return;

    const presId = String(v.presupuestoOrigenId || '').trim();
    if (presId) presupuestosEnVentas.add(presId);
    const presNum = String(v.presupuestoOrigenNumero || '').trim().toUpperCase();
    if (presNum) presupuestosEnVentas.add(presNum);
    const textoVenta = `${v.observacion || ''} ${v.motivoObservacion || ''} ${v.descripcion || ''}`;
    const matchesPres = textoVenta.match(/\[Presup:([^\]]+)\]|Presupuesto\s+(P-\d{4}-\d{8})/gi);
    if (matchesPres) {
      matchesPres.forEach((tok) => {
        const clean = tok
          .replace(/^\[Presup:/i, '')
          .replace(/\]$/, '')
          .replace(/^Presupuesto\s+/i, '')
          .trim()
          .toUpperCase();
        if (clean) presupuestosEnVentas.add(clean);
      });
    }

    const esNc = esNotaDeCreditoVenta(v);
    const { cobrado, pendiente } = resolverMontosVenta(v);
    if (!esNc && pendiente > 0) {
      facturasPendientesTotal += pendiente;
    }

    if (extraerPeriodoYYYYMM(v) !== periodo) return;

    if (esNc) {
      // Si la NC aún no fue emitida (solo solicitada/pendiente), no restar todavía
      const esNcPendiente =
        !String(v.cae || '').trim() && /pendiente|solicitad/i.test(String(v.estado || ''));
      if (esNcPendiente) return;
      // Si la Factura C original ya fue excluida por estado Anulada, no volver a restar la NC C
      const refRaw = `${v.facturaAsociada || ''} ${v.observacion || ''} ${v.descripcion || ''}`;
      const mRef = refRaw.match(/(\d{1,5})\s*-\s*(\d{1,8})/);
      if (mRef) {
        const refFmt = `${String(Number(mRef[1]) || 1).padStart(5, '0')}-${String(Number(mRef[2]) || 0).padStart(8, '0')}`;
        if (facturasYaAnuladasSet.has(refFmt)) return;
      }
      notasCreditoMes += cobrado;
      if (esCanalEfectivoVenta(v)) {
        ventasEfectivoCobradoMes = Math.max(0, ventasEfectivoCobradoMes - cobrado);
      } else {
        ventasDigitalCobradoMes = Math.max(0, ventasDigitalCobradoMes - cobrado);
      }
      return;
    }

    if (esCanalEfectivoVenta(v)) {
      ventasEfectivoCobradoMes += cobrado;
    } else {
      ventasDigitalCobradoMes += cobrado;
    }
  });

  // 2. Cuaderno de Caja Rápida (sin duplicar movimientos ya FACTURADO_ARCA ni contar AJUSTE_EFECTIVO como venta)
  let cuadernoEfectivoVentasMes = 0;
  let cuadernoEfectivoNoFacturadoMes = 0;
  let cuadernoDigitalNoFacturadoMes = 0;
  let ingresosCambioMes = 0;
  let retirosCajaMes = 0;
  let fiadosPendientesTotal = 0;

  listaCuaderno.forEach((m) => {
    if (!m || typeof m !== 'object') return;
    if (m.estadoFiscal === ESTADOS_FISCALES.ANULADA_NC) return;
    const imp = Math.max(0, parseMontoSeguro(m.importe, 0));

    if (!esAjusteEfectivo(m) && m.estadoFiscal === ESTADOS_FISCALES.FIADO_PENDIENTE) {
      fiadosPendientesTotal += imp;
      return;
    }

    if (extraerPeriodoYYYYMM(m) !== periodo) return;

    if (esAjusteEfectivo(m)) {
      if (m.subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA) {
        retirosCajaMes += imp;
      } else {
        ingresosCambioMes += imp;
      }
      return;
    }

    const esDigital = esCobroDigital(m.medioCobro);
    const presIdMov = String(m.presupuestoOrigenId || '').trim();
    const presNumMov = String(m.presupuestoOrigenNumero || '').trim().toUpperCase();
    const yaCubiertoPorFacturaPresupuesto = Boolean(
      (presIdMov && presupuestosEnVentas.has(presIdMov)) ||
        (presNumMov && presupuestosEnVentas.has(presNumMov))
    );
    const yaFacturado =
      m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA ||
      m.estadoFiscal === ESTADOS_FISCALES.ANULACION_PEDIDA ||
      yaCubiertoPorFacturaPresupuesto;

    if (!esDigital) {
      cuadernoEfectivoVentasMes += imp;
      if (!yaFacturado) {
        cuadernoEfectivoNoFacturadoMes += imp;
      }
    } else if (!yaFacturado) {
      cuadernoDigitalNoFacturadoMes += imp;
    }
  });

  // 3. Gastos del mes
  const gastosValidosMes = listaGastos.filter((g) => {
    if (!g || typeof g !== 'object') return false;
    if (esEstadoAnuladoODuplicado(g.estado)) return false;
    if (esResumenBancarioOMercadoPago(g)) return false;
    return extraerPeriodoYYYYMM(g) === periodo;
  });

  const gastosMes = r2(
    gastosValidosMes.reduce((acc, g) => acc + Math.max(0, parseMontoSeguro(g.importe ?? g.total, 0)), 0)
  );

  // 3B. Préstamos activos: ingresos del mes (sin contaminar ventas), pagos de cuotas y reserva de cuotas pendientes
  let ingresoPrestamosBancoMes = 0;
  let ingresoPrestamosEfectivoMes = 0;
  let pagosCuotasBancoMes = 0;
  let pagosCuotasEfectivoMes = 0;
  let reservaPrestamos = 0;
  let prestamosActivosCount = 0;
  let cuotaMensualPrestamosActivos = 0;
  let cantidadCuotasPendientesMes = 0;
  let unicoPrestamoActivo = null;
  let unicoPrestamoPagadoEnPeriodo = false;

  listaPrestamos.forEach((p) => {
    if (!p || typeof p !== 'object') return;
    const montoRecibido = Math.max(0, parseMontoSeguro(p.montoRecibido, 0));
    const valorCuota = Math.max(0, parseMontoSeguro(p.valorCuota, 0));
    const cantidadCuotas = Math.max(1, Math.round(parseMontoSeguro(p.cantidadCuotas, 1)));
    const cuotasPagadas = Math.max(0, Math.round(parseMontoSeguro(p.cuotasPagadas, 0)));
    const esFinalizado = p.estado === 'FINALIZADO' || cuotasPagadas >= cantidadCuotas;
    if (!esFinalizado) {
      prestamosActivosCount += 1;
      cuotaMensualPrestamosActivos += valorCuota;
      unicoPrestamoActivo = p;
    }

    if (p.registrarIngresoEnCaja && extraerPeriodoYYYYMM({ fecha: p.fechaIngreso }) === periodo) {
      if (String(p.medioIngreso || '').toUpperCase() === 'EFECTIVO') {
        ingresoPrestamosEfectivoMes += montoRecibido;
      } else {
        ingresoPrestamosBancoMes += montoRecibido;
      }
    }

    const pagos = Array.isArray(p.pagos) ? p.pagos : [];
    let tienePagoEnPeriodo = false;
    pagos.forEach((pago) => {
      if (!pago || typeof pago !== 'object') return;
      const mesPago = String(pago.mesKey || extraerPeriodoYYYYMM({ fecha: pago.fecha }) || '').trim();
      if (mesPago !== periodo) return;
      tienePagoEnPeriodo = true;
      const montoPago = Math.max(0, parseMontoSeguro(pago.monto ?? valorCuota, 0));
      if (String(pago.medioPago || '').toUpperCase() === 'EFECTIVO') {
        pagosCuotasEfectivoMes += montoPago;
      } else {
        pagosCuotasBancoMes += montoPago;
      }
    });

    if (!esFinalizado) {
      unicoPrestamoPagadoEnPeriodo = tienePagoEnPeriodo;
      if (!tienePagoEnPeriodo && valorCuota > 0) {
        reservaPrestamos += valorCuota;
        cantidadCuotasPendientesMes += 1;
      }
    }
  });

  const ingresoPrestamosMes = r2(ingresoPrestamosBancoMes + ingresoPrestamosEfectivoMes);
  const pagosCuotasMes = r2(pagosCuotasBancoMes + pagosCuotasEfectivoMes);
  reservaPrestamos = r2(reservaPrestamos);
  cuotaMensualPrestamosActivos = r2(cuotaMensualPrestamosActivos);
  const todasCuotasPrestamoPagadasMes = prestamosActivosCount > 0 && cantidadCuotasPendientesMes === 0;

  let detalleCuotaPrestamo = '';
  if (prestamosActivosCount === 1 && unicoPrestamoActivo) {
    const tot = Math.max(1, Math.round(parseMontoSeguro(unicoPrestamoActivo.cantidadCuotas, 1)));
    const pag = Math.max(0, Math.round(parseMontoSeguro(unicoPrestamoActivo.cuotasPagadas, 0)));
    const nro = unicoPrestamoPagadoEnPeriodo ? pag : Math.min(tot, pag + 1);
    detalleCuotaPrestamo = `Cuota ${nro}/${tot}`;
  } else if (prestamosActivosCount > 1) {
    detalleCuotaPrestamo = `${prestamosActivosCount} préstamos activos`;
  }

  // 3C. Gastos fijos mensuales (sin doble conteo con comprobantes ya subidos)
  const fijosActivos = listaGastosFijos.filter(
    (gf) => gf && typeof gf === 'object' && gf.activo !== false && parseMontoSeguro(gf.monto, 0) > 0
  );
  let gastosFijosTotalMensual = 0;
  let gastosFijosPendientes = 0;
  let gastosFijosPendientesCount = 0;
  let gastosFijosPagadosConComprobante = 0;
  let gastosFijosPagadosSinComprobante = 0;
  let gastosFijosSinComprobanteBanco = 0;
  let gastosFijosSinComprobanteEfectivo = 0;

  fijosActivos.forEach((gf) => {
    const montoGf = r2(Math.max(0, parseMontoSeguro(gf.monto, 0)));
    gastosFijosTotalMensual += montoGf;
    const pagoMes = obtenerPagoGastoFijoMes(gf, periodo);
    if (!pagoMes) {
      gastosFijosPendientes += montoGf;
      gastosFijosPendientesCount += 1;
    } else if (pagoMes.viaComprobante) {
      gastosFijosPagadosConComprobante += montoGf;
    } else {
      gastosFijosPagadosSinComprobante += montoGf;
      if (String(pagoMes.medioPago || '').toUpperCase() === 'EFECTIVO') {
        gastosFijosSinComprobanteEfectivo += montoGf;
      } else {
        gastosFijosSinComprobanteBanco += montoGf;
      }
    }
  });

  const gastosFijosCount = fijosActivos.length;
  gastosFijosTotalMensual = r2(gastosFijosTotalMensual);
  gastosFijosPendientes = r2(gastosFijosPendientes);
  gastosFijosPagadosConComprobante = r2(gastosFijosPagadosConComprobante);
  gastosFijosPagadosSinComprobante = r2(gastosFijosPagadosSinComprobante);
  gastosFijosSinComprobanteBanco = r2(gastosFijosSinComprobanteBanco);
  gastosFijosSinComprobanteEfectivo = r2(gastosFijosSinComprobanteEfectivo);

  // 4. Los 4 indicadores visibles (incluyen ingresos de préstamos y descuentan cuotas y fijos pagados sin boleta)
  // Reconciliación P2-06: sumar ventas en efectivo facturadas fuera de Caja Rápida para que Efectivo + Banco cuadre con Cobrado
  const cuadernoEfectivoFacturadoMes = Math.max(
    0,
    cuadernoEfectivoVentasMes - cuadernoEfectivoNoFacturadoMes
  );
  const ventasEfectivoFueraDeCajaMes = Math.max(
    0,
    ventasEfectivoCobradoMes - cuadernoEfectivoFacturadoMes
  );
  const efectivoOperativo = hasComercio
    ? cuadernoEfectivoVentasMes + ventasEfectivoFueraDeCajaMes + ingresosCambioMes - retirosCajaMes
    : ventasEfectivoCobradoMes;
  const efectivoEnCaja = r2(
    efectivoOperativo +
      ingresoPrestamosEfectivoMes -
      pagosCuotasEfectivoMes -
      gastosFijosSinComprobanteEfectivo
  );

  const bancoOperativo = Math.max(0, ventasDigitalCobradoMes + cuadernoDigitalNoFacturadoMes);
  const bancoBilletera = r2(
    bancoOperativo +
      ingresoPrestamosBancoMes -
      pagosCuotasBancoMes -
      gastosFijosSinComprobanteBanco
  );

  const pendientesArcaReferencia =
    pendientesACobrarBackend !== null && pendientesACobrarBackend !== undefined
      ? Math.max(facturasPendientesTotal, Math.max(0, parseMontoSeguro(pendientesACobrarBackend, 0)))
      : facturasPendientesTotal;
  const teDeben = r2(fiadosPendientesTotal + pendientesArcaReferencia);

  // 5. Total cobrado real del mes (NUNCA incluye ingresos por préstamos ni AJUSTE_EFECTIVO)
  const totalCobradoBase =
    ventasEfectivoCobradoMes +
    ventasDigitalCobradoMes +
    cuadernoEfectivoNoFacturadoMes +
    cuadernoDigitalNoFacturadoMes;
  const totalCobradoMes = r2(Math.max(0, totalCobradoBase));

  // 6. Gastos efectivos + Fijos pendientes + Reserva Préstamos + Monotributo + Colchón 15% + Límite libre
  const monotributoYaPagadoEnMes = gastosValidosMes.some(esGastoMonotributo);
  const cuotaMonotributoVigente = cliente?.esExentoCuota
    ? 0
    : cliente?.cuotaDesglose?.total > 0
      ? parseMontoSeguro(cliente.cuotaDesglose.total, 0)
      : parseMontoSeguro(cliente?.Importe_Cuota, 0);
  const reservaMonotributo = monotributoYaPagadoEnMes ? 0 : r2(Math.max(0, cuotaMonotributoVigente));
  const colchonFinanciero = r2(totalCobradoMes * PORCENTAJE_COLCHON_FINANCIERO);
  const reservaMonotributoYColchon = r2(reservaMonotributo + colchonFinanciero);
  const totalReservaYColchon = r2(reservaMonotributo + reservaPrestamos + colchonFinanciero);
  const reservaYColchon = totalReservaYColchon;
  const gastosYCuotasPagadasMes = r2(gastosMes + pagosCuotasMes);
  const gastosEfectivosMes = r2(gastosMes + gastosFijosPagadosSinComprobante + pagosCuotasMes);
  const limiteLibre = r2(
    Math.max(
      0,
      totalCobradoMes -
        gastosEfectivosMes -
        gastosFijosPendientes -
        reservaPrestamos -
        reservaMonotributoYColchon
    )
  );
  const obligacionesTotalesMes =
    gastosEfectivosMes + gastosFijosPendientes + reservaPrestamos + reservaMonotributo;
  const faltanteParaCubrir = r2(Math.max(0, obligacionesTotalesMes - totalCobradoMes));
  const gastosSuperanCobrado = totalCobradoMes > 0 && obligacionesTotalesMes > totalCobradoMes;

  // 7. Tramos de barra horizontal apilada (hasta 5 tramos)
  let pctGastos = 0;
  let pctGastosFijos = 0;
  let pctPrestamo = 0;
  let pctMonotributoColchon = 0;
  let pctReservaColchon = 0;
  let pctLibre = 0;
  if (totalCobradoMes > 0) {
    if (gastosSuperanCobrado) {
      const denom = Math.max(
        1,
        gastosEfectivosMes + gastosFijosPendientes + reservaPrestamos + reservaMonotributoYColchon
      );
      pctGastos = Math.round((gastosEfectivosMes / denom) * 1000) / 10;
      pctGastosFijos = Math.round((gastosFijosPendientes / denom) * 1000) / 10;
      pctPrestamo = Math.round((reservaPrestamos / denom) * 1000) / 10;
      pctMonotributoColchon = Math.max(
        0,
        Math.round((100 - pctGastos - pctGastosFijos - pctPrestamo) * 10) / 10
      );
      pctReservaColchon = Math.round((pctMonotributoColchon + pctPrestamo) * 10) / 10;
      pctLibre = 0;
    } else {
      const denom = Math.max(
        totalCobradoMes,
        gastosEfectivosMes + gastosFijosPendientes + reservaPrestamos + reservaMonotributoYColchon
      );
      pctGastos = Math.round((gastosEfectivosMes / denom) * 1000) / 10;
      pctGastosFijos = Math.round((gastosFijosPendientes / denom) * 1000) / 10;
      pctPrestamo = Math.round((reservaPrestamos / denom) * 1000) / 10;
      pctMonotributoColchon = Math.round((reservaMonotributoYColchon / denom) * 1000) / 10;
      pctReservaColchon = Math.round((pctMonotributoColchon + pctPrestamo) * 10) / 10;
      pctLibre = Math.max(0, Math.round((limiteLibre / denom) * 1000) / 10);
    }
  }

  // 8. Recomendación determinística ($0 IA)
  const diaVto = Math.max(1, Math.min(28, Math.round(parseMontoSeguro(cliente?.Dia_Vencimiento, 20))));
  const unirFrasesES = (items) => {
    if (items.length <= 1) return items[0] || '';
    if (items.length === 2) return `${items[0]} y ${items[1]}`;
    return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
  };

  let recomendacion;

  if (totalCobradoMes <= 0) {
    recomendacion = {
      codigo: 'SIN_INGRESOS',
      tono: 'neutro',
      texto:
        'Registrá tus cobros o facturas del mes para calcular automáticamente tu colchón del 15% y cuánto podés retirar tranquilo.',
      accion: null
    };
  } else if (gastosSuperanCobrado && teDeben > 0) {
    const incluyeOblig = gastosFijosPendientes > 0 || reservaPrestamos > 0;
    recomendacion = {
      codigo: 'DEFICIT_CON_COBRABLES',
      tono: 'alerta',
      texto: `Este mes tus gastos${incluyeOblig ? ', fijos y cuotas' : ''} superan lo cobrado en ${formatARS(faltanteParaCubrir)}, pero tenés ${formatARS(teDeben)} por cobrar. Conviene reclamar esos pendientes antes de sumar nuevos gastos.`,
      accion: { tipo: 'cobros', label: 'Ver cobros pendientes' }
    };
  } else if (gastosSuperanCobrado) {
    const incluyeOblig = gastosFijosPendientes > 0 || reservaPrestamos > 0;
    recomendacion = {
      codigo: 'DEFICIT_SIN_COBRABLES',
      tono: 'alerta',
      texto: `Tus gastos${incluyeOblig ? ', fijos y cuotas' : ''} superan lo cobrado este mes en ${formatARS(faltanteParaCubrir)}. Frená gastos no esenciales hasta sumar nuevos ingresos.`,
      accion: null
    };
  } else {
    const apartados = [];
    if (gastosFijosPendientes > 0) {
      apartados.push(`${formatARS(gastosFijosPendientes)} para tus gastos fijos`);
    }
    if (reservaPrestamos > 0) {
      apartados.push(`${formatARS(reservaPrestamos)} para tu cuota de préstamo`);
    }
    if (reservaMonotributo > 0) {
      apartados.push(
        apartados.length === 0
          ? `${formatARS(reservaMonotributo)} para la cuota del Monotributo (vto. día ${diaVto})`
          : `${formatARS(reservaMonotributo)} para el Monotributo (vto. día ${diaVto})`
      );
    }

    if (reservaMonotributo > 0) {
      const sufijoPagados =
        gastosFijosPendientes === 0 && reservaPrestamos === 0 && pagosCuotasMes > 0
          ? ` (cuota de préstamo de ${formatARS(pagosCuotasMes)} ya pagada)`
          : '';
      recomendacion = {
        codigo: 'OK_MONOTRIBUTO_PENDIENTE',
        tono: 'ok',
        texto: `Apartá ${unirFrasesES(apartados)}${sufijoPagados} y reservá ${formatARS(colchonFinanciero)} (15%) de colchón. Te quedan ${formatARS(limiteLibre)} libres para usar o retirar.`,
        accion: null
      };
    } else if (apartados.length > 0) {
      recomendacion = {
        codigo: 'OK_MONOTRIBUTO_CUBIERTO',
        tono: 'ok',
        texto: `Cubriste el Monotributo, apartá ${unirFrasesES(apartados)} y guardá ${formatARS(colchonFinanciero)} (15%) en tu colchón. Podés usar o retirar hasta ${formatARS(limiteLibre)}.`,
        accion: null
      };
    } else {
      const extrasCubiertos = [];
      if (gastosFijosCount > 0 && gastosFijosPendientes === 0) extrasCubiertos.push('gastos fijos');
      if (pagosCuotasMes > 0) extrasCubiertos.push('cuotas de préstamo');
      const detalleExtras =
        extrasCubiertos.length > 0 ? `, ${extrasCubiertos.join(' y ')}` : '';
      recomendacion = {
        codigo: 'OK_MONOTRIBUTO_CUBIERTO',
        tono: 'ok',
        texto: `Venís ordenado este mes: cubriste tus gastos${detalleExtras} y el Monotributo. Guardá ${formatARS(colchonFinanciero)} (15%) en tu colchón y podés usar o retirar hasta ${formatARS(limiteLibre)}.`,
        accion: null
      };
    }
  }

  return {
    periodo,
    nombreMes,
    efectivoEnCaja,
    bancoBilletera,
    teDeben,
    gastosMes,
    gastosYCuotasPagadasMes,
    gastosEfectivosMes,
    gastosFijosCount,
    gastosFijosTotalMensual,
    gastosFijosPendientes,
    gastosFijosPendientesCount,
    gastosFijosPagadosConComprobante,
    gastosFijosPagadosSinComprobante,
    gastosFijosSinComprobanteBanco,
    gastosFijosSinComprobanteEfectivo,
    ingresoPrestamosMes,
    ingresoPrestamosBanco: r2(ingresoPrestamosBancoMes),
    ingresoPrestamosEfectivo: r2(ingresoPrestamosEfectivoMes),
    ingresoPrestamosBancoMes: r2(ingresoPrestamosBancoMes),
    ingresoPrestamosEfectivoMes: r2(ingresoPrestamosEfectivoMes),
    pagosCuotasMes,
    pagosCuotasBancoMes: r2(pagosCuotasBancoMes),
    pagosCuotasEfectivoMes: r2(pagosCuotasEfectivoMes),
    reservaPrestamos,
    prestamosActivosCount,
    cuotaMensualPrestamosActivos,
    cantidadCuotasPendientesMes,
    todasCuotasPrestamoPagadasMes,
    detalleCuotaPrestamo,
    totalCobradoMes,
    notasCreditoMes: r2(notasCreditoMes),
    monotributoYaPagadoEnMes,
    cuotaMonotributoVigente: r2(cuotaMonotributoVigente),
    reservaMonotributo,
    colchonFinanciero,
    reservaMonotributoYColchon,
    reservaYColchon,
    totalReservaYColchon,
    limiteLibre,
    faltanteParaCubrir,
    gastosSuperanCobrado,
    barra: {
      pctGastos,
      pctGastosFijos,
      pctPrestamo,
      pctMonotributoColchon,
      pctReservaColchon,
      pctLibre,
      alertaRojo: gastosSuperanCobrado
    },
    recomendacion
  };
}
