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

export const PORCENTAJE_COLCHON_FINANCIERO = 0.15;

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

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

export function esGastoMonotributo(gasto = {}) {
  if (!gasto || typeof gasto !== 'object') return false;
  if (esEstadoAnuladoODuplicado(gasto.estado)) return false;
  if (String(gasto.tipoOperacion || '').toUpperCase() === 'CONCILIACION') return false;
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
  pendientesACobrarBackend = null,
  hasComercio = false,
  periodo = getPeriodoActual()
} = {}) {
  const listaVentas = Array.isArray(ventas) ? ventas : [];
  const listaGastos = Array.isArray(comprasGastos) ? comprasGastos : [];
  const listaCuaderno = Array.isArray(movimientosCuaderno) ? movimientosCuaderno : [];

  // 1. Ventas ARCA del mes y facturas pendientes
  let ventasEfectivoCobradoMes = 0;
  let ventasDigitalCobradoMes = 0;
  let notasCreditoMes = 0;
  let facturasPendientesTotal = 0;

  listaVentas.forEach((v) => {
    if (!v || typeof v !== 'object') return;
    if (esEstadoAnuladoODuplicado(v.estado)) return;

    const esNc = esNotaDeCreditoVenta(v);
    const { cobrado, pendiente } = resolverMontosVenta(v);
    if (!esNc && pendiente > 0) {
      facturasPendientesTotal += pendiente;
    }

    if (extraerPeriodoYYYYMM(v) !== periodo) return;

    if (esNc) {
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
    const yaFacturado = m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA;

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
    if (String(g.tipoOperacion || '').toUpperCase() === 'CONCILIACION') return false;
    return extraerPeriodoYYYYMM(g) === periodo;
  });

  const gastosMes = r2(
    gastosValidosMes.reduce((acc, g) => acc + Math.max(0, parseMontoSeguro(g.importe ?? g.total, 0)), 0)
  );

  // 4. Los 4 indicadores visibles
  const efectivoEnCaja = hasComercio
    ? r2(cuadernoEfectivoVentasMes + ingresosCambioMes - retirosCajaMes)
    : r2(ventasEfectivoCobradoMes);

  const bancoBilletera = r2(Math.max(0, ventasDigitalCobradoMes + cuadernoDigitalNoFacturadoMes));

  const pendientesArcaReferencia =
    pendientesACobrarBackend !== null && pendientesACobrarBackend !== undefined
      ? Math.max(facturasPendientesTotal, Math.max(0, parseMontoSeguro(pendientesACobrarBackend, 0)))
      : facturasPendientesTotal;
  const teDeben = r2(fiadosPendientesTotal + pendientesArcaReferencia);

  // 5. Total cobrado real del mes (excluye AJUSTE_EFECTIVO y sin doble conteo caja<->ARCA)
  const totalCobradoBase =
    ventasEfectivoCobradoMes +
    ventasDigitalCobradoMes +
    cuadernoEfectivoNoFacturadoMes +
    cuadernoDigitalNoFacturadoMes;
  const totalCobradoMes = r2(Math.max(0, totalCobradoBase));

  // 6. Reserva Monotributo (0 si ya cargó Pago VEP / Monotributo en el mes) + Colchón 15%
  const monotributoYaPagadoEnMes = gastosValidosMes.some(esGastoMonotributo);
  const cuotaMonotributoVigente = cliente?.esExentoCuota
    ? 0
    : cliente?.cuotaDesglose?.total > 0
      ? parseMontoSeguro(cliente.cuotaDesglose.total, 0)
      : parseMontoSeguro(cliente?.Importe_Cuota, 0);
  const reservaMonotributo = monotributoYaPagadoEnMes ? 0 : r2(Math.max(0, cuotaMonotributoVigente));
  const colchonFinanciero = r2(totalCobradoMes * PORCENTAJE_COLCHON_FINANCIERO);
  const reservaYColchon = r2(reservaMonotributo + colchonFinanciero);
  const limiteLibre = r2(
    Math.max(0, totalCobradoMes - gastosMes - reservaMonotributo - colchonFinanciero)
  );
  const faltanteParaCubrir = r2(Math.max(0, gastosMes + reservaMonotributo - totalCobradoMes));
  const gastosSuperanCobrado =
    totalCobradoMes > 0 && gastosMes + reservaMonotributo > totalCobradoMes;

  // 7. Tramos de barra horizontal apilada
  let pctGastos = 0;
  let pctReservaColchon = 0;
  let pctLibre = 0;
  if (totalCobradoMes > 0) {
    if (gastosSuperanCobrado) {
      const denom = Math.max(1, gastosMes + reservaYColchon);
      pctGastos = Math.round((gastosMes / denom) * 1000) / 10;
      pctReservaColchon = Math.max(0, Math.round((100 - pctGastos) * 10) / 10);
      pctLibre = 0;
    } else {
      const denom = Math.max(totalCobradoMes, gastosMes + reservaYColchon);
      pctGastos = Math.round((gastosMes / denom) * 1000) / 10;
      pctReservaColchon = Math.round((reservaYColchon / denom) * 1000) / 10;
      pctLibre = Math.max(0, Math.round((limiteLibre / denom) * 1000) / 10);
    }
  }

  // 8. Recomendación determinística ($0 IA)
  const diaVto = Math.max(1, Math.min(28, Math.round(parseMontoSeguro(cliente?.Dia_Vencimiento, 20))));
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
    recomendacion = {
      codigo: 'DEFICIT_CON_COBRABLES',
      tono: 'alerta',
      texto: `Este mes tus gastos superan lo cobrado, pero tenés ${formatARS(teDeben)} por cobrar. Conviene reclamar esos pendientes antes de sumar nuevos gastos.`,
      accion: { tipo: 'cobros', label: 'Ver cobros pendientes' }
    };
  } else if (gastosSuperanCobrado) {
    recomendacion = {
      codigo: 'DEFICIT_SIN_COBRABLES',
      tono: 'alerta',
      texto: `Tus gastos superan lo cobrado este mes en ${formatARS(faltanteParaCubrir)}. Frená gastos no esenciales hasta sumar nuevos ingresos.`,
      accion: null
    };
  } else if (reservaMonotributo > 0) {
    recomendacion = {
      codigo: 'OK_MONOTRIBUTO_PENDIENTE',
      tono: 'ok',
      texto: `Apartá ${formatARS(reservaMonotributo)} para la cuota del Monotributo (vto. día ${diaVto}) y reservá ${formatARS(colchonFinanciero)} (15%) de colchón. Te quedan ${formatARS(limiteLibre)} libres para usar o retirar.`,
      accion: null
    };
  } else {
    recomendacion = {
      codigo: 'OK_MONOTRIBUTO_CUBIERTO',
      tono: 'ok',
      texto: `Venís ordenado este mes: cubriste tus gastos y el Monotributo. Guardá ${formatARS(colchonFinanciero)} (15%) en tu colchón y podés usar o retirar hasta ${formatARS(limiteLibre)}.`,
      accion: null
    };
  }

  return {
    periodo,
    efectivoEnCaja,
    bancoBilletera,
    teDeben,
    gastosMes,
    totalCobradoMes,
    notasCreditoMes: r2(notasCreditoMes),
    monotributoYaPagadoEnMes,
    cuotaMonotributoVigente: r2(cuotaMonotributoVigente),
    reservaMonotributo,
    colchonFinanciero,
    reservaYColchon,
    limiteLibre,
    faltanteParaCubrir,
    gastosSuperanCobrado,
    barra: {
      pctGastos,
      pctReservaColchon,
      pctLibre,
      alertaRojo: gastosSuperanCobrado
    },
    recomendacion
  };
}
