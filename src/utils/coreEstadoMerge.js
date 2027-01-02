/**
 * Puente cliente hacia `GET /api/portal/core/estado` en `CentroControlGR` (Supabase SSOT).
 *
 * - Jamás accede directo a Supabase ni guarda service role keys en el cliente.
 * - Envía credenciales del contribuyente por headers (`X-Portal-Cuit` + `X-Portal-Pin`
 *   o `Authorization: Bearer`) con `cache: 'no-store'`.
 * - Superpone autoritativamente sobre `portalData` el plan, tarifa, módulos efectivos,
 *   prórroga, estado de honorarios, períodos impagos, mora (`SOLO_LECTURA_DIA_20`),
 *   unidades activas, uso OCR del mes y gastos automáticos `HON-MMYYYY` activos.
 */

import { CORE_API_URL, DEFAULT_CORE_API_URL } from '../config.js';
import { cleanCUIT, normalizarTextoSinAcentos } from './fiscalCalculations.js';

const CORE_PLAN_TO_PWA_CODE = {
  SIN_PLAN: 'SIN_PLAN',
  ESENCIAL: 'BASICO',
  PLUS: 'PLUS',
  INTEGRAL: 'ELITE'
};

const CORE_MEDIO_TO_PWA = {
  VEP_MANUAL: 'VEP',
  DEBITO_CBU: 'DEBITO_AUTOMATICO_CBU',
  DEBITO_TARJETA: 'DEBITO_AUTOMATICO_TARJETA'
};

function isoDateToDdMmYyyy(iso) {
  const s = String(iso || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

function esFilaHonorarioAuto(g = {}) {
  if (!g || typeof g !== 'object') return false;
  if (String(g.origen || '').trim().toUpperCase() === 'HONORARIO_AUTO') return true;
  const nro = String(g.numeroComprobante || g.numero || '').trim().toUpperCase();
  if (nro.startsWith('HON-')) return true;
  const tipo = normalizarTextoSinAcentos(
    [g.tipoComprobante, g.categoriaGasto, g.categoria, g.clasificacion].filter(Boolean).join(' ')
  );
  return tipo.includes('honorarios profesionales') || tipo.includes('pago honorarios');
}

export async function fetchEstadoCoreCliente({
  cuit,
  pin,
  token = '',
  coreApiUrl = CORE_API_URL || DEFAULT_CORE_API_URL,
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  timeoutMs = 8000
} = {}) {
  if (!fetchImpl) {
    return { ok: false, skipped: true, status: 0, error: 'fetch no disponible' };
  }
  const cuitClean = cleanCUIT(cuit);
  const pinClean = String(pin || '').trim();
  const base = String(coreApiUrl || DEFAULT_CORE_API_URL).trim().replace(/\/+$/, '');
  if (!base || cuitClean.length !== 11 || (!pinClean && !token)) {
    return { ok: false, skipped: true, status: 0, error: 'Credenciales incompletas' };
  }

  const headers = {
    Accept: 'application/json',
    'X-Portal-Cuit': cuitClean
  };
  if (token) {
    headers.Authorization = `Bearer ${String(token).trim()}`;
  } else {
    headers['X-Portal-Pin'] = pinClean;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetchImpl(`${base}/api/portal/core/estado`, {
      method: 'GET',
      headers,
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {})
    });
    const json = await res.json().catch(() => null);
    const isValidCoreContract =
      Boolean(json && json.ok === true) &&
      typeof json?.cliente?.plan_codigo === 'string' &&
      Boolean(json?.honorarios && typeof json.honorarios === 'object') &&
      Boolean(json?.modulos && typeof json.modulos === 'object');
    if (!res.ok || !isValidCoreContract) {
      return {
        ok: false,
        status: res.status,
        errorCode: json?.errorCode || 'CORE_INVALID_CONTRACT',
        error: json?.error || `HTTP ${res.status}`
      };
    }
    return { ok: true, status: res.status, data: json };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      error: err?.message || 'Error de red consultando GR Estudio Core'
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Superpone autoritativamente la respuesta de `GET /api/portal/core/estado` sobre `portalData`.
 */
export function aplicarEstadoCoreAPortalData(portalData, coreEstado) {
  if (!portalData || typeof portalData !== 'object' || !coreEstado || coreEstado.ok !== true) {
    return portalData;
  }

  const cliCore = coreEstado.cliente || {};
  const honCore = coreEstado.honorarios || {};
  const mods = coreEstado.modulos || {};
  const modsPwa = coreEstado.modulos_pwa || {};
  const usoMes = coreEstado.uso_mes || {};

  const planCodigoCore = String(cliCore.plan_codigo || 'SIN_PLAN').toUpperCase();
  const planCodePwa = CORE_PLAN_TO_PWA_CODE[planCodigoCore] || 'SIN_PLAN';
  const planNombre = String(cliCore.plan_nombre || '').trim() || planCodePwa;
  const tarifaVigente = Number(cliCore.tarifa_vigente ?? honCore.importe ?? 0) || 0;
  const diaVtoHon = Number(cliCore.dia_vto_honorarios ?? 10) || 10;
  const prorrogaIso = cliCore.prorroga_vto ? String(cliCore.prorroga_vto).trim() : '';
  const prorrogaDdMmYyyy = isoDateToDdMmYyyy(prorrogaIso);
  const medioPagoMono = CORE_MEDIO_TO_PWA[cliCore.medio_pago_cuota] || 'VEP';
  const maxGastosOcr =
    planCodigoCore === 'INTEGRAL' || Number(cliCore.max_gastos_ocr || 0) >= 9999
      ? null
      : Number(cliCore.max_gastos_ocr || 0);
  const maxUnidades =
    planCodigoCore === 'SIN_PLAN'
      ? 0
      : Math.max(0, Number(cliCore.max_unidades ?? 1));

  const estadoHonorarios = String(honCore.estado || 'PENDIENTE').toUpperCase();
  const periodoActualMmYyyy = String(honCore.periodo_actual || '').trim();
  const periodosImpagos = Array.isArray(honCore.periodos_impagos) ? honCore.periodos_impagos : [];
  const moraEstadoCore = String(honCore.mora_estado || 'AL_DIA').toUpperCase();
  const soloLecturaMora = Boolean(honCore.solo_lectura_mora) || moraEstadoCore === 'SOLO_LECTURA_DIA_20';
  const pagadoMes = estadoHonorarios === 'PAGADO';

  const resolvedPlanConfig = {
    ...(portalData.planConfig || {}),
    ...(portalData.cliente?.planInfo?.config || {}),
    codigoPlan: planCodePwa,
    nombreVisible: planNombre,
    honorarioMensualArs: tarifaVigente,
    maxUnidadesExplotacion: maxUnidades,
    maxFacturasMes: null,
    maxGastosMes: maxGastosOcr,
    maxExtractosMes: mods.habilita_extractos_banco ? null : 0,
    habilitaFacturacion: Boolean(modsPwa.habilitaFacturacion ?? mods.habilita_facturacion),
    habilitaMercadoPago: Boolean(modsPwa.habilitaMercadoPago ?? mods.habilita_mp_lectura),
    habilitaDictadoVoz: Boolean(modsPwa.habilitaDictadoVoz ?? mods.habilita_voz),
    habilitaDisenoFactura: Boolean(modsPwa.habilitaDisenoFactura ?? mods.habilita_marca_ticket),
    habilitaGastosFijos: Boolean(modsPwa.habilitaGastosFijos ?? mods.habilita_gastos_fijos),
    habilitaAsistenteGrIa: Boolean(modsPwa.habilitaAsistenteGrIa ?? mods.habilita_asistente_ia),
    habilitaWhatsappContador: Boolean(modsPwa.habilitaWhatsappContador ?? mods.habilita_whatsapp_estudio),
    habilitaSemaforoTopes: Boolean(modsPwa.habilitaSemaforoTopes ?? mods.habilita_semaforo),
    habilitaConstanciasEstudio: Boolean(modsPwa.habilitaConstanciasEstudio ?? mods.habilita_constancias),
    habilitaSubidaExtractos: Boolean(modsPwa.habilitaSubidaExtractos ?? mods.habilita_extractos_banco),
    habilitaAlertasDfe: Boolean(modsPwa.habilitaAlertasDfe ?? mods.habilita_alertas_dfe),
    habilitaLecturaIaGastos: Boolean(
      modsPwa.habilitaLecturaIaGastos ?? mods.habilita_lectura_ia_gastos ?? (maxGastosOcr === null || maxGastosOcr > 0)
    ),
    habilitaGestionIntegralDgr: Boolean(
      modsPwa.habilitaGestionIntegralDgr ?? mods.habilita_gestion_integral_dgr ?? (planCodigoCore === 'INTEGRAL')
    ),
    habilitaSimuladorFacturacion: Boolean(modsPwa.habilitaSimuladorFacturacion ?? mods.habilita_semaforo),
    habilitaCuadernoCaja: Boolean(modsPwa.habilitaCuadernoCaja ?? mods.habilita_facturacion),
    habilitaAgruparVentasDia: Boolean(modsPwa.habilitaAgruparVentasDia ?? mods.habilita_facturacion),
    habilitaPresupuestosPdf: Boolean(modsPwa.habilitaPresupuestosPdf ?? mods.habilita_facturacion),
    habilitaEvaluadorPrestamos: Boolean(modsPwa.habilitaEvaluadorPrestamos ?? mods.habilita_semaforo),
    habilitaModoPc: Boolean(modsPwa.habilitaModoPc ?? mods.habilita_facturacion),
    habilitaInformeMensual: Boolean(modsPwa.habilitaInformeMensual ?? mods.habilita_semaforo),
    _pendienteValidacionCore: false
  };

  const moraInfo = {
    estado: soloLecturaMora
      ? 'SOLO_LECTURA_DIA_20'
      : moraEstadoCore === 'PENDIENTE_MES'
        ? 'AL_DIA'
        : moraEstadoCore,
    soloLecturaMora,
    avisoMora: !soloLecturaMora && !pagadoMes && moraEstadoCore === 'PENDIENTE_MES',
    pagadoMes,
    exentoMes: false,
    estadoHonorariosControl: estadoHonorarios,
    periodoActual: periodoActualMmYyyy,
    periodosImpagos,
    prorrogadoHasta: prorrogaIso || null,
    fechaHoyAR: honCore.fecha_ar || null,
    motivo: soloLecturaMora
      ? `Tu cuenta está en modo solo lectura (día 20) por honorarios impagos${periodosImpagos.length > 0 ? ` (${periodosImpagos.join(', ')})` : ''}. Podés consultar tu historial y subir tu comprobante de pago para reactivarla.`
      : ''
  };

  const prevPlanInfo = portalData.cliente?.planInfo || portalData.planInfo || {};
  const usoMesNormalizado = {
    ...(prevPlanInfo.usoActual || {}),
    ...(prevPlanInfo.usoMes || {}),
    gastosMes: Number(usoMes.gastos_ocr_activos ?? prevPlanInfo.usoMes?.gastosMes ?? prevPlanInfo.usoActual?.gastosMes ?? 0) || 0,
    facturasMes: Number(usoMes.facturas_emitidas_mes ?? prevPlanInfo.usoMes?.facturasMes ?? prevPlanInfo.usoActual?.facturasMes ?? 0) || 0,
    extractosMes: Number(usoMes.extractos_mes ?? prevPlanInfo.usoMes?.extractosMes ?? prevPlanInfo.usoActual?.extractosMes ?? 0) || 0
  };

  const nextPlanInfo = {
    ...prevPlanInfo,
    codigo: planCodePwa,
    plan: planCodePwa,
    nombre: planNombre,
    planHabilitado: planCodePwa !== 'SIN_PLAN' && !cliCore.acceso_pwa_suspendido,
    estadoCuenta: cliCore.acceso_pwa_suspendido ? 'SUSPENDIDO' : planCodePwa === 'SIN_PLAN' ? 'SIN_PLAN' : 'ACTIVO',
    honorarioMensual: tarifaVigente,
    config: resolvedPlanConfig,
    planConfig: resolvedPlanConfig,
    planEfectivo: resolvedPlanConfig,
    features: {
      ...(prevPlanInfo.features || {}),
      simulador: resolvedPlanConfig.habilitaSimuladorFacturacion,
      cuadernoCaja: resolvedPlanConfig.habilitaCuadernoCaja,
      agruparVentasDia: resolvedPlanConfig.habilitaAgruparVentasDia,
      presupuestosMarca: resolvedPlanConfig.habilitaPresupuestosPdf,
      disenoFactura: resolvedPlanConfig.habilitaDisenoFactura,
      mercadoPago: resolvedPlanConfig.habilitaMercadoPago,
      evaluadorPrestamos: resolvedPlanConfig.habilitaEvaluadorPrestamos,
      gastosFijos: resolvedPlanConfig.habilitaGastosFijos,
      subidaExtractos: resolvedPlanConfig.habilitaSubidaExtractos,
      lecturaIaGastos: resolvedPlanConfig.habilitaLecturaIaGastos,
      dictadoVoz: resolvedPlanConfig.habilitaDictadoVoz,
      asistenteGrIa: resolvedPlanConfig.habilitaAsistenteGrIa,
      modoPc: resolvedPlanConfig.habilitaModoPc,
      informeMensual: resolvedPlanConfig.habilitaInformeMensual,
      semaforoTopes: resolvedPlanConfig.habilitaSemaforoTopes,
      constanciasEstudio: resolvedPlanConfig.habilitaConstanciasEstudio,
      alertasDfe: resolvedPlanConfig.habilitaAlertasDfe,
      whatsappContador: resolvedPlanConfig.habilitaWhatsappContador,
      reclamoWhatsapp: resolvedPlanConfig.habilitaWhatsappContador,
      gestionIntegralDgr: resolvedPlanConfig.habilitaGestionIntegralDgr
    },
    moraInfo,
    moraEstado: moraInfo.estado,
    soloLecturaMora,
    _pendienteValidacionCore: false,
    limites: {
      ...(prevPlanInfo.limites || {}),
      maxUnidadesExplotacion: maxUnidades,
      maxFacturasMes: null,
      maxGastosMes: maxGastosOcr,
      maxExtractosMes: mods.habilita_extractos_banco ? null : 0
    },
    usoMes: usoMesNormalizado,
    usoActual: usoMesNormalizado
  };

  // Reconciliar gastos automáticos de honorarios (HON-MMYYYY) desde GR Estudio Core:
  // eliminar cualquier HON-* previo (evita residuos tras reversión/anulación) e inyectar los ACTIVOS.
  const gastosSinHonPrevios = (Array.isArray(portalData.comprasGastos) ? portalData.comprasGastos : []).filter(
    (g) => !esFilaHonorarioAuto(g)
  );
  const gastosHonActivos = (Array.isArray(coreEstado.gastos_honorarios) ? coreEstado.gastos_honorarios : [])
    .filter((g) => g && String(g.estado || 'ACTIVO').toUpperCase() === 'ACTIVO')
    .map((g, idx) => ({
      id: g.id || `core-hon-${g.periodo || idx}`,
      origen: 'HONORARIO_AUTO',
      fecha: g.fecha || '',
      periodo: g.periodo || String(g.fecha || '').slice(0, 7),
      tipoComprobante: 'Honorarios Profesionales',
      numeroComprobante: g.numero_comprobante || '',
      proveedor: g.proveedor || 'GR Estudio Contable',
      categoria: g.categoria || 'Honorarios Profesionales',
      categoriaGasto: 'Honorarios Profesionales',
      clasificacion: 'Gasto operativo',
      imputacion: 'GASTO_NEGOCIO',
      importe: Number(g.importe || 0),
      total: Number(g.importe || 0),
      consumeCuotaOcr: false,
      estado: 'Registrado',
      pdfUrl: g.pdf_url || '',
      observacion: `Honorarios del Estudio · Período ${g.periodo || ''}`
    }));

  const comprasGastosReconciliadas = [...gastosHonActivos, ...gastosSinHonPrevios];

  const unidadesCore =
    Array.isArray(coreEstado.unidades) && coreEstado.unidades.length > 0
      ? coreEstado.unidades.map((u, idx) => ({
          id: u.id || `core-u-${idx + 1}`,
          tipo: u.tipo || 'SERVICIOS',
          nombre: u.nombre || 'Actividad principal',
          esPrincipal: Boolean(u.es_principal ?? idx === 0),
          activa: u.activa !== false
        }))
      : portalData.cliente?.unidadesExplotacion;

  const nextCliente = {
    ...(portalData.cliente || {}),
    ...(cliCore.razon_social ? { Cliente: cliCore.razon_social, nombre: cliCore.razon_social } : {}),
    ...(cliCore.categoria_monotributo
      ? {
          Categoria: cliCore.categoria_monotributo,
          Categoria_Actual: cliCore.categoria_monotributo
        }
      : {}),
    plan: planCodePwa,
    planPortal: planCodePwa,
    Plan_Portal: planCodePwa,
    planNombre,
    planHabilitado: planCodePwa !== 'SIN_PLAN' && !cliCore.acceso_pwa_suspendido,
    suspendido: Boolean(cliCore.acceso_pwa_suspendido),
    honorarioMensual: tarifaVigente,
    Honorario_Mensual: tarifaVigente,
    diaVtoHonorario: diaVtoHon,
    vencimientoPlan: prorrogaDdMmYyyy,
    prorrogaVto: prorrogaIso || null,
    estadoHonorarios,
    honorariosPeriodoActual: periodoActualMmYyyy || portalData.cliente?.honorariosPeriodoActual || '',
    honorariosPeriodosImpagos: periodosImpagos,
    medioPagoMono,
    debitoRechazadoMes: Boolean(cliCore.debito_rechazado_mes),
    moraEstado: moraInfo.estado,
    soloLecturaMora,
    moraInfo,
    planInfo: nextPlanInfo,
    planConfig: resolvedPlanConfig,
    planEfectivo: resolvedPlanConfig,
    _pendienteValidacionCore: false,
    ...(unidadesCore ? { unidadesExplotacion: unidadesCore } : {})
  };

  return {
    ...portalData,
    coreSource: 'gr-estudio-core',
    _pendienteValidacionCore: false,
    cliente: nextCliente,
    planInfo: nextPlanInfo,
    planConfig: resolvedPlanConfig,
    planEfectivo: {
      ...(portalData.planEfectivo || {}),
      ...resolvedPlanConfig,
      moraEstado: moraInfo.estado,
      soloLecturaMora
    },
    moraInfo,
    moraEstado: moraInfo.estado,
    soloLecturaMora,
    comprasGastos: comprasGastosReconciliadas
  };
}
