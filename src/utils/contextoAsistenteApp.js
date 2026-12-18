import {
  formatARS,
  formatFechaAR,
  parseMontoSeguro
} from './fiscalCalculations.js';
import {
  esDebitoRechazadoMes,
  esMedioDebitoAutomatico,
  normalizarMedioPagoMono,
  obtenerEtiquetaMedioPagoMono
} from './medioPagoMono.js';
import {
  FEATURE_LABELS_ES,
  resolvePlanConfig,
  resolvePlanesComparativa
} from './planFeatures.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function normalizarEstadoPago(raw = '', { exento = false } = {}) {
  if (exento) return 'Exento ($ 0,00)';
  const est = String(raw || 'PENDIENTE').trim().toUpperCase();
  if (
    !est.includes('NO PAGADO') &&
    !est.includes('PENDIENTE') &&
    (est.includes('PAG') || est.includes('CONFIRMAD'))
  ) {
    return 'Pagado';
  }
  if (est.includes('VENC')) return 'Vencido';
  if (est.includes('POR VENCER')) return 'Por vencer';
  return 'Pendiente / No pagado';
}

function obtenerNombreCortoCliente(cliente = null) {
  const full = String(cliente?.Cliente || cliente?.nombre || '').trim();
  if (!full) return 'Contribuyente';
  const partes = full.split(/\s+/).filter(Boolean);
  return partes.slice(0, 2).join(' ');
}

/**
 * Arma un snapshot liviano y sanitizado con la información que el contribuyente
 * ya visualiza en pantalla, sin incluir PIN, tokens, chatId ni IDs de planillas.
 */
export function construirContextoAsistenteApp({
  cliente = null,
  planInfo = null,
  calculos = null,
  reglasMixtas = null,
  unidades = [],
  resumenFinanciero = null,
  alertasArca = [],
  solicitudesDocumentos = [],
  activeTab = 'inicio',
  subTab = '',
  esSesionDemo = false
} = {}) {
  const planSrc = planInfo || cliente?.planInfo || {};
  const rm = reglasMixtas || null;
  const listaUnidades = Array.isArray(unidades) ? unidades : [];

  const categoria = String(cliente?.Categoria_Actual || rm?.categoriaActual || 'A').trim().toUpperCase();
  const actividadDeclarada = rm?.esMixto
    ? 'Mixto (Comercio y Servicios)'
    : rm?.unidadPrincipal?.tipo === 'COMERCIO'
      ? 'Comercio'
      : rm?.unidadPrincipal?.tipo === 'SERVICIOS'
        ? 'Servicios'
        : cliente?.esVentaBienes
          ? 'Comercio'
          : 'Servicios';

  // Plan y cupos del mes (enriquecido dinámicamente desde Config_Planes_Monotributo)
  const planCfg = resolvePlanConfig({ ...(planSrc || {}), planInfo: planSrc, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo: planSrc });
  const nombrePlan = String(planCfg.nombreVisible || planSrc?.nombre || 'Plan Básico').trim();
  const codigoPlan = String(planCfg.codigoPlan || planSrc?.codigo || 'BASICO').trim().toUpperCase();
  const maxFacturasMes =
    planCfg.maxFacturasMes !== undefined && planCfg.maxFacturasMes !== null
      ? Number(planCfg.maxFacturasMes)
      : null;
  const maxGastosMes =
    planCfg.maxGastosMes !== undefined && planCfg.maxGastosMes !== null
      ? Number(planCfg.maxGastosMes)
      : null;
  const maxExtractosMes =
    planCfg.maxExtractosMes !== undefined && planCfg.maxExtractosMes !== null
      ? Number(planCfg.maxExtractosMes)
      : null;
  const maxUnidadesExplotacion = Math.max(1, Number(planCfg.maxUnidadesExplotacion || 1));
  const unidadesActuales = Math.max(1, listaUnidades.length || 1);
  const facturasUsadas = Math.max(0, Number(planSrc?.usoActual?.facturasMes ?? 0));
  const gastosUsados = Math.max(0, Number(planSrc?.usoActual?.gastosMes ?? 0));
  const extractosUsados = Math.max(0, Number(planSrc?.usoActual?.extractosMes ?? 0));
  const facturasRestantes =
    maxFacturasMes !== null ? Math.max(0, maxFacturasMes - facturasUsadas) : null;
  const gastosRestantes =
    maxGastosMes !== null ? Math.max(0, maxGastosMes - gastosUsados) : null;
  const serviciosHabilitados = [];
  const serviciosNoIncluidos = [];
  for (const [k, label] of Object.entries(FEATURE_LABELS_ES)) {
    if (planCfg[k]) serviciosHabilitados.push(label);
    else serviciosNoIncluidos.push(label);
  }

  // Honorarios del estudio
  const honImporte = r2(
    Math.max(0, parseMontoSeguro(cliente?.honorarioMensual ?? cliente?.Honorario_Mensual, 0))
  );
  const honDiaVto = Math.max(1, Math.min(28, Number(cliente?.diaVtoHonorario ?? 10) || 10));
  const honEstado = normalizarEstadoPago(cliente?.estadoHonorarios || 'PENDIENTE');

  // Cuota Monotributo / VEP
  const estadoPagoRaw = String(cliente?.Estado_Pago || 'PENDIENTE');
  const esExentoCuota = Boolean(
    cliente?.esExentoCuota ||
      calculos?.esExentoCuota ||
      estadoPagoRaw.toUpperCase().includes('EXENTO')
  );
  const desgloseSrc = cliente?.cuotaDesglose || calculos?.cuotaActualDesglose || null;
  const cuotaImporte = esExentoCuota
    ? 0
    : r2(
        desgloseSrc?.total > 0
          ? parseMontoSeguro(desgloseSrc.total, 0)
          : parseMontoSeguro(cliente?.Importe_Cuota, 0)
      );
  const cuotaEstado = normalizarEstadoPago(estadoPagoRaw, { exento: esExentoCuota });
  const fechaVtoRaw = cliente?.Fecha_Proximo_Vencimiento || '';
  const fechaVtoFmt = fechaVtoRaw ? formatFechaAR(fechaVtoRaw) : '';
  const diaVtoCuota = Math.max(1, Math.min(28, Number(cliente?.Dia_Vencimiento ?? 20) || 20));
  const medioPagoMono = normalizarMedioPagoMono(cliente);
  const esDebitoAuto = esMedioDebitoAutomatico(medioPagoMono);
  const debitoRechazadoMes = Boolean(esDebitoAuto && !esExentoCuota && esDebitoRechazadoMes(cliente));
  const medioPagoLabel = obtenerEtiquetaMedioPagoMono(medioPagoMono);

  const vepDisponible = Boolean(
    cliente?.vepDisponible &&
      (cliente.vepDisponible.urlDescarga ||
        cliente.vepDisponible.downloadUrl ||
        cliente.vepDisponible.urlPdf ||
        cliente.vepDisponible.urlVista)
  );
  const constanciaDisponible = Boolean(
    cliente?.constanciaDisponible?.vigente && cliente?.constanciaDisponible?.urlPdf
  );

  // Buzón de alertas y documentos
  const listaAlertas = Array.isArray(alertasArca) ? alertasArca : [];
  const alertasLimpias = listaAlertas.slice(0, 8).map((a) => ({
    titulo: String(a?.titulo || 'Notificación').trim(),
    fecha: a?.fecha ? formatFechaAR(a.fecha) : '',
    origen: String(a?.origen || 'Estudio / ARCA').trim()
  }));

  const listaDocs = Array.isArray(solicitudesDocumentos) ? solicitudesDocumentos : [];
  const docsLimpios = listaDocs.slice(0, 8).map((d) => ({
    tipo: String(d?.tipo || d?.tramite || 'Documento').trim(),
    estado: String(d?.estado || 'Disponible').trim(),
    fecha: d?.fecha ? formatFechaAR(d.fecha) : '',
    disponiblePdf: Boolean(d?.urlPdf || d?.urlDescarga || d?.linkPdf)
  }));

  // Mis Topes
  const facturacion12m = r2(
    rm?.facturacion12mOficial ?? rm?.totalIngresosUnificado ?? calculos?.ventasTotales ?? 0
  );
  const topeCategoria = r2(rm?.topeCat ?? calculos?.topeCat ?? 0);
  const disponibleAntesDeSubir = r2(Math.max(0, topeCategoria - facturacion12m));
  const pctFacturacionUsado =
    Math.round((rm?.pctTopeCategoria ?? calculos?.porcentaje ?? 0) * 10) / 10;
  const gastosAcumulados12m = r2(rm?.art20?.totalGastos ?? calculos?.gastosTotales ?? 0);
  const limiteAnualGastos = r2(rm?.art20?.limiteArt20 ?? calculos?.limiteGastosArt20 ?? 0);
  const pctGastosUsado =
    Math.round((rm?.art20?.porcentajeConsumido ?? calculos?.porcentajeGastos ?? 0) * 10) / 10;
  const porcentajeTopeArt20 =
    rm?.art20?.porcentajeLimiteTexto || (actividadDeclarada === 'Comercio' ? '80%' : '40%');

  // Tu plata (mes actual)
  const rf = resumenFinanciero || {};
  const tuPlata = {
    mes: String(rf.nombreMes || '').trim() || 'Este mes',
    cobradoMes: r2(rf.totalCobradoMes || 0),
    efectivoEnCaja: r2(rf.efectivoEnCaja || 0),
    bancoBilletera: r2(rf.bancoBilletera || 0),
    teDeben: r2(rf.teDeben || 0),
    gastosMes: r2(rf.gastosMes || 0),
    gastosEfectivosMes: r2(rf.gastosEfectivosMes ?? rf.gastosMes ?? 0),
    gastosFijosPendientesCount: Number(rf.gastosFijosPendientesCount || 0),
    gastosFijosPendientesTotal: r2(rf.gastosFijosPendientes || 0),
    cuotaMensualPrestamos: r2(rf.cuotaMensualPrestamosActivos || 0),
    reservaPrestamos: r2(rf.reservaPrestamos || 0),
    reservaMonotributoYColchon: r2(rf.reservaMonotributoYColchon ?? rf.totalReservaYColchon ?? 0),
    disponibleLibre: r2(rf.limiteLibre || 0),
    ingresoPrestamosMes: r2(rf.ingresoPrestamosMes || 0),
    ingresoPrestamosBanco: r2(rf.ingresoPrestamosBanco || 0),
    ingresoPrestamosEfectivo: r2(rf.ingresoPrestamosEfectivo || 0),
    gastosSuperanCobrado: Boolean(rf.gastosSuperanCobrado),
    faltanteParaCubrir: r2(rf.faltanteParaCubrir || 0)
  };

  return {
    identificacion: {
      nombreCorto: obtenerNombreCortoCliente(cliente),
      categoria: `Cat. ${categoria}`,
      actividadDeclarada,
      cantidadUnidades: Math.max(1, listaUnidades.length || 1),
      modoDemo: Boolean(esSesionDemo)
    },
    plan: {
      nombre: nombrePlan,
      codigo: codigoPlan,
      honorarioMensual: Number(planCfg.honorarioMensualArs || honImporte || 0),
      honorarioOrigen: String(cliente?.honorarioOrigen || planSrc?.honorarioOrigen || 'PLAN_MONO'),
      honorarioDescripcion: String(planCfg.honorarioDescripcion || ''),
      maxUnidadesExplotacion,
      unidadesActuales,
      facturasUsadas,
      maxFacturasMes,
      facturasRestantes,
      cupoFacturasTexto:
        maxFacturasMes !== null ? `${facturasUsadas}/${maxFacturasMes}` : `${facturasUsadas} (Ilimitado)`,
      gastosUsados,
      maxGastosMes,
      gastosRestantes,
      cupoGastosTexto:
        maxGastosMes !== null ? `${gastosUsados}/${maxGastosMes}` : `${gastosUsados} (Ilimitado)`,
      extractosUsados,
      maxExtractosMes,
      prioridadConsulta: planCfg.prioridadConsulta,
      etiquetaPrioridad: planCfg.etiquetaPrioridad,
      slaHorasHabiles: planCfg.slaHorasHabiles,
      canalesConsulta: planCfg.canalesConsulta,
      notaServiciosExtra: planCfg.notaServiciosExtra || '',
      serviciosHabilitados,
      serviciosNoIncluidos
    },
    planesComparativa: planesComparativa.map((p) => ({
      codigoPlan: p.codigoPlan,
      nombreVisible: p.nombreVisible,
      honorarioMensualArs: p.honorarioMensualArs,
      maxUnidadesExplotacion: p.maxUnidadesExplotacion,
      maxFacturasMes: p.maxFacturasMes,
      maxGastosMes: p.maxGastosMes,
      maxExtractosMes: p.maxExtractosMes,
      etiquetaPrioridad: p.etiquetaPrioridad,
      slaHorasHabiles: p.slaHorasHabiles,
      canalesConsulta: p.canalesConsulta
    })),
    honorarios: {
      importeMensual: honImporte,
      importeFormateado: honImporte > 0 ? formatARS(honImporte) : 'A confirmar',
      diaVencimiento: honDiaVto,
      estado: honEstado
    },
    cuotaMonotributo: {
      importeMensual: cuotaImporte,
      importeFormateado: formatARS(cuotaImporte),
      esExento: esExentoCuota,
      fechaVencimiento: fechaVtoFmt,
      diaVencimiento: diaVtoCuota,
      estado: cuotaEstado,
      medioPagoMono,
      medioPagoLabel,
      esDebitoAutomatico: esDebitoAuto,
      debitoRechazadoMes,
      detalle: desgloseSrc
        ? {
            impuesto: r2(desgloseSrc.impuesto || 0),
            sipa: r2(desgloseSrc.sipa || 0),
            obraSocial: r2(desgloseSrc.obraSocial || 0),
            iibb: r2(desgloseSrc.iibb || 0),
            total: cuotaImporte
          }
        : null,
      vepDisponible,
      constanciaDisponible
    },
    buzonAlertas: {
      cantidad: listaAlertas.length,
      alertas: alertasLimpias
    },
    documentosEstudio: {
      cantidad: listaDocs.length,
      documentos: docsLimpios
    },
    misTopes: {
      facturacion12m,
      topeCategoria,
      disponibleAntesDeSubir,
      pctFacturacionUsado,
      gastosAcumulados12m,
      limiteAnualGastos,
      pctGastosUsado,
      porcentajeTopeArt20
    },
    tuPlata,
    pantallaActual: {
      activeTab: String(activeTab || 'inicio'),
      subTab: String(subTab || '')
    }
  };
}
