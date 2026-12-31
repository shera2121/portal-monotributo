import {
  ESCALA_MONOTRIBUTO,
  PRECIO_UNITARIO_MAXIMO_BIENES,
  TOPE_CATEGORIA_K_VIGENTE,
  TOPE_MAXIMO_ANUAL,
  UMBRAL_ALERTA_PREVENTIVA_ART20
} from '../data/escalasMonotributo.js';
import { esDentroUltimos12Meses as esDentroUltimos12MesesArca } from './historialArca.js';
import {
  cleanCUIT,
  esActividadVentaCosasMuebles,
  extraerCategoriaMonotributo,
  formatARS,
  normalizarTextoSinAcentos,
  parseMontoSeguro
} from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';
import {
  esDentroUltimos12Meses,
  esGastoComputableArt20IncK,
  esGastoPersonalArt20IncE
} from './ocrMapper.js';

export { PRECIO_UNITARIO_MAXIMO_BIENES };
export const MAX_UNIDADES_EXPLOTACION = 3;
const STORAGE_PREFIX = 'gr_unidades_explotacion_v1_';

function leerJsonSessionSeguro(clave, fallback = null) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(clave);
      return raw ? JSON.parse(raw) : fallback;
    }
  } catch {
    // Ignorar en modo privado o tests Node sin window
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

export function normalizarRubroCore(tipoRaw = '', actividadFallback = '') {
  const t = normalizarTextoSinAcentos(tipoRaw).toUpperCase();
  if (t === 'ALQUILER' || t === 'ALQUILERES' || t.includes('ALQUIL') || t.includes('LOCACION')) {
    return 'ALQUILER';
  }
  if (
    t === 'COMERCIO' ||
    t.includes('COMERCIO') ||
    t.includes('LOCAL') ||
    t.includes('PRODUCTO') ||
    t.includes('BIEN') ||
    t.includes('MUEBLE')
  ) {
    return 'COMERCIO';
  }
  if (t === 'SERVICIOS' || t.includes('SERVICIO') || t.includes('TALLER') || t.includes('PROFESIONAL')) {
    return 'SERVICIOS';
  }
  return esActividadVentaCosasMuebles(actividadFallback) ? 'COMERCIO' : 'SERVICIOS';
}

export function normalizarTipoUnidad(tipoRaw = '', actividadFallback = '') {
  const rubro = normalizarRubroCore(tipoRaw, actividadFallback);
  return rubro === 'COMERCIO' ? 'COMERCIO' : 'SERVICIOS';
}

export function normalizarUnidad(raw = {}, idx = 0, actividadFallback = '') {
  const rubroCore = normalizarRubroCore(
    raw?.rubroCore || raw?.rubroTipo || raw?.tipo || raw?.tipoUnidad || raw?.actividad || '',
    actividadFallback
  );
  const tipo = rubroCore === 'COMERCIO' ? 'COMERCIO' : 'SERVICIOS';
  const pvNum = Math.max(
    1,
    Math.round(parseMontoSeguro(raw?.puntoVentaArca ?? raw?.punto_venta_arca ?? raw?.puntoVenta ?? raw?.pv, idx + 1))
  );
  const nombreDefault =
    rubroCore === 'COMERCIO'
      ? `Local / Comercio ${idx + 1}`
      : rubroCore === 'ALQUILER'
        ? `Alquileres ${idx + 1}`
        : `Servicios / Taller ${idx + 1}`;
  return {
    id: String(raw?.id || `U-${idx + 1}`).trim() || `U-${idx + 1}`,
    ...(raw?.coreUnidadId ? { coreUnidadId: raw.coreUnidadId } : {}),
    nombreComercial: String(raw?.nombreComercial || raw?.nombre || nombreDefault).trim() || nombreDefault,
    tipo,
    rubroCore,
    puntoVentaArca: pvNum,
    esPrincipal: Boolean(raw?.esPrincipal ?? raw?.es_principal),
    superficieM2: Math.max(0, parseMontoSeguro(raw?.superficieM2 ?? raw?.superficie_m2 ?? raw?.superficie, 0)),
    energiaKwh: Math.max(0, parseMontoSeguro(raw?.energiaKwh ?? raw?.energia_kwh ?? raw?.energia, 0)),
    alquilerAnual: Math.max(0, parseMontoSeguro(raw?.alquilerAnual ?? raw?.alquiler_anual ?? raw?.alquiler, 0))
  };
}

export function crearUnidadPorDefecto(cliente = {}) {
  const tipo = esActividadVentaCosasMuebles(cliente?.Actividad || '') || cliente?.esVentaBienes
    ? 'COMERCIO'
    : 'SERVICIOS';
  const pv = Math.max(1, Math.round(parseMontoSeguro(cliente?.Punto_Venta, 1)));
  const nombreBase = String(cliente?.NombreFantasia || '').trim();
  const nombreComercial =
    nombreBase || (tipo === 'COMERCIO' ? 'Local / Comercio' : 'Servicios / Actividad principal');
  return normalizarUnidad(
    {
      id: 'U-1',
      nombreComercial,
      tipo,
      puntoVentaArca: pv,
      esPrincipal: true,
      superficieM2: parseMontoSeguro(cliente?.superficieM2, 0),
      energiaKwh: parseMontoSeguro(cliente?.energiaKwh, 0),
      alquilerAnual: parseMontoSeguro(cliente?.alquilerAnual, 0)
    },
    0,
    cliente?.Actividad || ''
  );
}

export function asegurarUnaPrincipal(unidades = []) {
  if (!Array.isArray(unidades) || unidades.length === 0) return [];
  const yaTienePrincipal = unidades.some((u) => u.esPrincipal);
  let principalAsignada = false;
  return unidades.slice(0, MAX_UNIDADES_EXPLOTACION).map((u, idx) => {
    let esPrincipal = false;
    if (yaTienePrincipal) {
      if (u.esPrincipal && !principalAsignada) {
        esPrincipal = true;
        principalAsignada = true;
      }
    } else if (idx === 0) {
      esPrincipal = true;
      principalAsignada = true;
    }
    return { ...u, esPrincipal };
  });
}

export function normalizarUnidadesCliente(cliente = {}, unidadesOverride = null) {
  let fuente = unidadesOverride;
  if (!fuente) {
    const rawBackend =
      cliente?.unidadesExplotacion ?? cliente?.Unidades_Explotacion ?? cliente?.unidades ?? null;
    if (typeof rawBackend === 'string' && rawBackend.trim()) {
      try {
        fuente = JSON.parse(rawBackend);
      } catch {
        fuente = null;
      }
    } else if (Array.isArray(rawBackend)) {
      fuente = rawBackend;
    }
  }

  if (!Array.isArray(fuente) || fuente.length === 0) {
    return [crearUnidadPorDefecto(cliente)];
  }

  const normalizadas = fuente
    .filter((u) => u && typeof u === 'object')
    .slice(0, MAX_UNIDADES_EXPLOTACION)
    .map((u, idx) => normalizarUnidad(u, idx, cliente?.Actividad || ''));

  return normalizadas.length > 0 ? asegurarUnaPrincipal(normalizadas) : [crearUnidadPorDefecto(cliente)];
}

export function leerUnidadesCliente(cliente = {}) {
  return normalizarUnidadesCliente(cliente);
}

export function guardarUnidadesCliente(cuitRaw, unidades = [], { isDemo = false } = {}) {
  const cuit = cleanCUIT(cuitRaw);
  const clave = `${STORAGE_PREFIX}${cuit || 'anon'}`;
  const normalizadas = asegurarUnaPrincipal(
    (Array.isArray(unidades) ? unidades : [])
      .slice(0, MAX_UNIDADES_EXPLOTACION)
      .map((u, idx) => normalizarUnidad(u, idx))
  );
  if (isDemo) {
    guardarJsonSessionSeguro(clave, normalizadas);
  } else {
    guardarJsonSeguro(clave, normalizadas);
  }
  return normalizadas;
}

/**
 * Valida el tope vigente de Precio Unitario Máximo ($716.840,77) únicamente cuando
 * la operación corresponde a venta de cosas muebles / COMERCIO.
 * En facturación agrupada verifica cada ítem individual para no bloquear una suma
 * cuyos ítems individuales están por debajo del tope.
 */
export function validarPrecioUnitarioComercio({
  tipoUnidad = '',
  concepto = 'Productos',
  importe = 0,
  items = []
} = {}) {
  const tipoNorm = tipoUnidad ? normalizarTipoUnidad(tipoUnidad) : '';
  const esComercio =
    tipoNorm === 'COMERCIO' || (!tipoNorm && normalizarTextoSinAcentos(concepto).includes('prod'));

  if (!esComercio) {
    return {
      ok: true,
      excedido: false,
      limite: PRECIO_UNITARIO_MAXIMO_BIENES,
      precioDetectado: 0,
      mensaje: ''
    };
  }

  const preciosAValidar = [];
  if (Array.isArray(items) && items.length > 0) {
    items.forEach((it) => {
      if (!it || typeof it !== 'object') return;
      const pu = parseMontoSeguro(it.precioUnitario ?? it.importe ?? 0, 0);
      if (pu > 0) {
        preciosAValidar.push(pu);
      }
    });
  }
  if (preciosAValidar.length === 0) {
    const impNum = parseMontoSeguro(importe, 0);
    if (impNum > 0) preciosAValidar.push(impNum);
  }

  const maxDetectado = preciosAValidar.length > 0 ? Math.max(...preciosAValidar) : 0;
  if (maxDetectado > PRECIO_UNITARIO_MAXIMO_BIENES) {
    return {
      ok: false,
      excedido: true,
      limite: PRECIO_UNITARIO_MAXIMO_BIENES,
      precioDetectado: maxDetectado,
      mensaje: `Bloqueado por ARCA: el precio unitario (${formatARS(maxDetectado)}) supera el máximo permitido de ${formatARS(PRECIO_UNITARIO_MAXIMO_BIENES)} para venta de cosas muebles.`
    };
  }

  return {
    ok: true,
    excedido: false,
    limite: PRECIO_UNITARIO_MAXIMO_BIENES,
    precioDetectado: maxDetectado,
    mensaje: ''
  };
}

function clasificarTipoMovimientoIngreso(item = {}, unidades = []) {
  const tipoExplicito = String(item?.tipoUnidad || '').trim().toUpperCase();
  if (tipoExplicito === 'COMERCIO' || tipoExplicito === 'SERVICIOS') {
    return tipoExplicito;
  }

  const nombreUnidad = normalizarTextoSinAcentos(item?.unidadExplotacion || '');
  if (nombreUnidad) {
    const matchUnidad = unidades.find(
      (u) => normalizarTextoSinAcentos(u.nombreComercial) === nombreUnidad || u.id === item?.unidadId
    );
    if (matchUnidad) return matchUnidad.tipo;
  }

  const pvItem = Number(item?.puntoVenta || item?.puntoVentaArca || 0);
  if (pvItem > 0) {
    const matchPv = unidades.find((u) => u.puntoVentaArca === pvItem);
    if (matchPv) return matchPv.tipo;
  }

  const conceptoTxt = normalizarTextoSinAcentos(item?.concepto || item?.descripcion || '');
  if (conceptoTxt.includes('prod') || conceptoTxt.includes('mercader') || conceptoTxt.includes('local')) {
    return 'COMERCIO';
  }
  if (conceptoTxt.includes('serv') || conceptoTxt.includes('honor') || conceptoTxt.includes('taller')) {
    return 'SERVICIOS';
  }
  const principal = unidades.find((u) => u.esPrincipal) || unidades[0];
  return principal?.tipo || 'SERVICIOS';
}

/**
 * Calcula las 4 reglas cruzadas para clientes con 1–3 unidades (comercio / servicios / mixto).
 */
export function calcularReglasCruzadasMixtas({
  cliente = {},
  unidades = [],
  ventas = [],
  comprasGastos = [],
  movimientosCuaderno = [],
  fechaReferencia = new Date()
} = {}) {
  const unidadesNorm = normalizarUnidadesCliente(cliente, unidades?.length ? unidades : null);
  const unidadPrincipal = unidadesNorm.find((u) => u.esPrincipal) || unidadesNorm[0];
  const esMixto =
    unidadesNorm.some((u) => u.tipo === 'COMERCIO') &&
    unidadesNorm.some((u) => u.tipo === 'SERVICIOS');

  const catActual = extraerCategoriaMonotributo(cliente) || 'A';
  const escalaCat = ESCALA_MONOTRIBUTO.find((e) => e.cat === catActual) || ESCALA_MONOTRIBUTO[0];
  const topeCat = Math.max(1, parseMontoSeguro(cliente?.Tope_Categoria_Actual, escalaCat.tope));

  // 1. Tope anual unificado (12m) + discriminación por tipo
  let ingresosComercio = 0;
  let ingresosServicios = 0;
  const ingresosPorUnidad = Object.fromEntries(unidadesNorm.map((u) => [u.id, 0]));

  const listaVentasMix = Array.isArray(ventas) ? ventas : [];
  const esNotaCreditoMix = (v) =>
    Number(v?.cbteTipo) === 13 ||
    /nota\s+de\s+cr[eé]dito|\bnc\b/i.test(String(v?.tipoComprobante || ''));
  const normNroCompMix = (raw = '') => {
    const m = String(raw || '').match(/(\d{1,5})\s*[-/]\s*(\d{1,8})/);
    if (!m) return '';
    return `${String(Number(m[1]) || 1).padStart(5, '0')}-${String(Number(m[2]) || 0).padStart(8, '0')}`;
  };

  // Pre-escanear facturas con NC C emitida asociada (evita doble resta sin perder anulaciones manuales)
  const facturasConNcEmitidaMix = new Set();
  listaVentasMix.forEach((v) => {
    if (!v || typeof v !== 'object' || !esNotaCreditoMix(v)) return;
    const estLow = String(v.estado || '').toLowerCase();
    const tieneCae = Boolean(String(v.cae || '').trim()) || estLow.includes('emitida');
    if (
      !tieneCae &&
      (estLow.includes('pendiente') || estLow.includes('solicitad') || estLow.includes('rechaz') || estLow.includes('cancelad'))
    ) {
      return;
    }
    const refRaw = `${v.facturaAsociada || ''} ${v.observacion || ''} ${v.descripcion || ''}`;
    const refFmt = normNroCompMix(refRaw);
    if (refFmt) facturasConNcEmitidaMix.add(refFmt);
  });

  listaVentasMix.forEach((v) => {
    if (!v || typeof v !== 'object') return;
    const estLow = String(v.estado || '').toLowerCase();
    if (estLow.includes('duplicado') || estLow.includes('rechaz')) return;
    // Aplicar ventana móvil de últimos 12 meses (calendario Salta UTC-3)
    const fechaRaw = v.fecha || v.fechaEmision || '';
    if (fechaRaw && !esDentroUltimos12MesesArca(fechaRaw)) return;

    const rawImp = parseMontoSeguro(v.importe ?? v.total, 0);
    const esNc = esNotaCreditoMix(v);

    if (esNc) {
      // No restar NC C si todavía no fue emitida (solo pendiente/solicitada sin CAE)
      const tieneCae = Boolean(String(v.cae || '').trim()) || estLow.includes('emitida');
      if (!tieneCae && (estLow.includes('pendiente') || estLow.includes('solicitad') || estLow.includes('rechaz') || estLow.includes('cancelad'))) {
        return;
      }
    } else if (estLow.includes('anulad')) {
      const nroFmt = normNroCompMix(v.numeroComprobante || v.numeroFormateado || '');
      if (!nroFmt || !facturasConNcEmitidaMix.has(nroFmt)) return;
    }

    const monto = esNc ? -Math.abs(rawImp) : rawImp;
    const tipoMov = clasificarTipoMovimientoIngreso(v, unidadesNorm);

    if (tipoMov === 'COMERCIO') ingresosComercio += monto;
    else ingresosServicios += monto;

    const uMatch =
      unidadesNorm.find((u) => u.id === v.unidadId) ||
      unidadesNorm.find(
        (u) => normalizarTextoSinAcentos(u.nombreComercial) === normalizarTextoSinAcentos(v.unidadExplotacion)
      ) ||
      unidadesNorm.find((u) => u.tipo === tipoMov) ||
      unidadPrincipal;
    if (uMatch) {
      ingresosPorUnidad[uMatch.id] = Math.max(0, Math.round(((ingresosPorUnidad[uMatch.id] || 0) + monto) * 100) / 100);
    }
  });

  // Sumar ventas anotadas en cuaderno que todavía NO fueron facturadas (excluyendo ajustes de efectivo)
  (Array.isArray(movimientosCuaderno) ? movimientosCuaderno : []).forEach((m) => {
    if (!m || typeof m !== 'object') return;
    if (
      m.tipoMovimiento === 'AJUSTE_EFECTIVO' ||
      m.estadoFiscal === 'AJUSTE_EFECTIVO' ||
      m.subtipoAjuste === 'INGRESO_CAMBIO' ||
      m.subtipoAjuste === 'RETIRO_CAJA'
    ) {
      return;
    }
    if (m.estadoFiscal !== 'ANOTADO_CUADERNO') return;
    const monto = parseMontoSeguro(m.importe, 0);
    if (monto <= 0) return;
    const tipoMov = clasificarTipoMovimientoIngreso(m, unidadesNorm);
    if (tipoMov === 'COMERCIO') ingresosComercio += monto;
    else ingresosServicios += monto;

    const uMatch =
      unidadesNorm.find((u) => u.id === m.unidadId) ||
      unidadesNorm.find((u) => u.tipo === tipoMov) ||
      unidadPrincipal;
    if (uMatch) {
      ingresosPorUnidad[uMatch.id] = (ingresosPorUnidad[uMatch.id] || 0) + monto;
    }
  });

  ingresosComercio = Math.max(0, Math.round(ingresosComercio * 100) / 100);
  ingresosServicios = Math.max(0, Math.round(ingresosServicios * 100) / 100);
  const sumaIngresosUnidades = ingresosComercio + ingresosServicios;

  // Si la planilla trae acumulado histórico mayor que el detalle de ventas visible, atribuir remanente a principal
  const ventasPlanilla = parseMontoSeguro(cliente?.Total_Ventas_Facturadas, 0);
  if (ventasPlanilla > sumaIngresosUnidades) {
    const remanente = Math.round((ventasPlanilla - sumaIngresosUnidades) * 100) / 100;
    if (unidadPrincipal?.tipo === 'COMERCIO') ingresosComercio += remanente;
    else ingresosServicios += remanente;
    if (unidadPrincipal) {
      ingresosPorUnidad[unidadPrincipal.id] = (ingresosPorUnidad[unidadPrincipal.id] || 0) + remanente;
    }
  }

  const totalIngresosUnificado = Math.round((ingresosComercio + ingresosServicios) * 100) / 100;
  const pctTopeCategoria = Math.round(((totalIngresosUnificado / topeCat) * 100) * 10) / 10;
  const pctTopeCatKVigente =
    Math.round(((totalIngresosUnificado / TOPE_CATEGORIA_K_VIGENTE) * 100) * 10) / 10;
  const superaTopeCatKVigente = totalIngresosUnificado > TOPE_CATEGORIA_K_VIGENTE;
  const superaTopeMaximoProyectado = totalIngresosUnificado > TOPE_MAXIMO_ANUAL;

  // 2. Radar de Actividad Principal (% Comercio vs % Servicios)
  const porcentajeComercio =
    totalIngresosUnificado > 0
      ? Math.round(((ingresosComercio / totalIngresosUnificado) * 100) * 10) / 10
      : unidadPrincipal?.tipo === 'COMERCIO'
        ? 100
        : 0;
  const porcentajeServicios =
    totalIngresosUnificado > 0
      ? Math.round((100 - porcentajeComercio) * 10) / 10
      : unidadPrincipal?.tipo === 'SERVICIOS'
        ? 100
        : 0;

  const principalEsComercio = unidadPrincipal?.tipo === 'COMERCIO';
  const ingresosPrincipal = principalEsComercio ? ingresosComercio : ingresosServicios;
  const ingresosSecundaria = principalEsComercio ? ingresosServicios : ingresosComercio;
  const tipoSecundaria = principalEsComercio ? 'SERVICIOS' : 'COMERCIO';

  const alertaActividadSecundariaSupera =
    totalIngresosUnificado > 0 && ingresosSecundaria > ingresosPrincipal;

  const actividadDominanteReal =
    ingresosComercio === ingresosServicios
      ? unidadPrincipal?.tipo || 'SERVICIOS'
      : ingresosComercio > ingresosServicios
        ? 'COMERCIO'
        : 'SERVICIOS';

  // 3. Control diferenciado del tope de gastos (Art. 20 sobre Categoría K vigente)
  const tipoPrincipal = unidadPrincipal?.tipo || 'SERVICIOS';
  const esPrincipalComercio = tipoPrincipal === 'COMERCIO';
  const coeficienteArt20 = esPrincipalComercio ? 0.8 : 0.4;
  const limiteArt20 = Math.round(TOPE_CATEGORIA_K_VIGENTE * coeficienteArt20 * 100) / 100;

  let comprasMercaderia = 0;
  let gastosOperativos = 0;
  const gastosPorUnidad = { COMPARTIDO: 0 };
  unidadesNorm.forEach((u) => {
    gastosPorUnidad[u.id] = 0;
  });

  let sumaComprasListado = 0;
  let gastosPersonales12m = 0;
  const listaComprasMix = Array.isArray(comprasGastos) ? comprasGastos : [];
  listaComprasMix.forEach((g) => {
    if (!g || typeof g !== 'object') return;
    if (!esDentroUltimos12Meses(g.fecha, fechaReferencia)) return;
    const monto = parseMontoSeguro(g.importe ?? g.total, 0);
    if (monto <= 0) return;

    if (esGastoPersonalArt20IncE(g)) {
      gastosPersonales12m += monto;
      return;
    }

    if (!esGastoComputableArt20IncK(g)) return;

    sumaComprasListado += monto;

    const catTxt = normalizarTextoSinAcentos(g.categoriaGasto || g.clasificacion || '');
    if (catTxt.includes('mercader') || catTxt.includes('compra / proveedor') || catTxt.includes('compra/proveedor')) {
      comprasMercaderia += monto;
    } else {
      gastosOperativos += monto;
    }

    const tipoU = String(g.tipoUnidad || '').trim().toUpperCase();
    if (tipoU === 'COMPARTIDO' || normalizarTextoSinAcentos(g.unidadExplotacion) === 'compartido') {
      gastosPorUnidad.COMPARTIDO += monto;
    } else {
      const uMatch =
        unidadesNorm.find((u) => u.id === g.unidadId) ||
        unidadesNorm.find(
          (u) => normalizarTextoSinAcentos(u.nombreComercial) === normalizarTextoSinAcentos(g.unidadExplotacion)
        ) ||
        unidadesNorm.find((u) => u.tipo === tipoU) ||
        unidadPrincipal;
      if (uMatch) gastosPorUnidad[uMatch.id] += monto;
      else gastosPorUnidad.COMPARTIDO += monto;
    }
  });

  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  // Evitar contaminar el tope Art. 20 inc. k con totales brutos históricos vía Math.max:
  // si tenemos el detalle real de comprobantes, usamos la suma filtrada de los últimos 12 meses.
  const totalGastosArt20 =
    listaComprasMix.length > 0
      ? round2(sumaComprasListado)
      : parseMontoSeguro(cliente?.Total_Compras_Gastos, 0);
  const totalGastosPersonales =
    listaComprasMix.length > 0
      ? round2(gastosPersonales12m)
      : parseMontoSeguro(cliente?.Total_Gastos_Personales, 0);
  const porcentajeArt20 =
    limiteArt20 > 0 ? Math.round(((totalGastosArt20 / limiteArt20) * 100) * 10) / 10 : 0;
  const alertaExclusionArt20 = totalGastosArt20 > limiteArt20;
  const alertaPreventivaArt20 =
    !alertaExclusionArt20 && totalGastosArt20 / limiteArt20 >= UMBRAL_ALERTA_PREVENTIVA_ART20;
  const excesoPersonalesSobreIngresos = Math.max(0, round2(totalGastosPersonales - totalIngresosUnificado));
  const alertaGastosPersonalesIncE =
    totalGastosPersonales > 0 && totalGastosPersonales > totalIngresosUnificado;
  const porcentajePersonalesSobreIngresos =
    totalIngresosUnificado > 0
      ? Math.round(((totalGastosPersonales / totalIngresosUnificado) * 100) * 10) / 10
      : totalGastosPersonales > 0
        ? 100
        : 0;

  // 4. Consolidación de parámetros físicos (m², kWh anuales, alquileres devengados)
  const superficieTotalM2 = Math.round(
    unidadesNorm.reduce((acc, u) => acc + (Number(u.superficieM2) || 0), 0) * 100
  ) / 100;
  const energiaTotalKwh = Math.round(
    unidadesNorm.reduce((acc, u) => acc + (Number(u.energiaKwh) || 0), 0) * 100
  ) / 100;
  const alquilerTotalAnual = Math.round(
    unidadesNorm.reduce((acc, u) => acc + (Number(u.alquilerAnual) || 0), 0) * 100
  ) / 100;

  const superaSuperficie = superficieTotalM2 > (escalaCat.superficieMaxM2 || 200);
  const superaEnergia = energiaTotalKwh > (escalaCat.energiaMaxKwh || 20000);
  const superaAlquiler = alquilerTotalAnual > (escalaCat.alquileresMaxAnual || 8378658.45);
  const alertaParametrosFisicos = superaSuperficie || superaEnergia || superaAlquiler;

  const escalaMinimaPorFisicos = ESCALA_MONOTRIBUTO.find(
    (e) =>
      superficieTotalM2 <= e.superficieMaxM2 &&
      energiaTotalKwh <= e.energiaMaxKwh &&
      alquilerTotalAnual <= e.alquileresMaxAnual
  );
  const categoriaMinimaFisicos = escalaMinimaPorFisicos
    ? escalaMinimaPorFisicos.cat
    : 'EXCLUSIÓN (Supera parámetros máximos)';

  return {
    unidades: unidadesNorm,
    unidadPrincipal,
    esMixto,
    categoriaActual: catActual,
    topeCat,
    topeCatKVigente: TOPE_CATEGORIA_K_VIGENTE,
    topeMaximoProyectado: TOPE_MAXIMO_ANUAL,
    totalIngresosUnificado,
    facturacion12mOficial: totalIngresosUnificado,
    ingresosComercio,
    ingresosServicios,
    ingresosPorUnidad,
    pctTopeCategoria,
    pctTopeCatKVigente,
    superaTopeCatKVigente,
    superaTopeMaximoProyectado,
    radar: {
      porcentajeComercio,
      porcentajeServicios,
      actividadDeclaradaPrincipal: tipoPrincipal,
      actividadDominanteReal,
      tipoSecundaria,
      ingresosPrincipal,
      ingresosSecundaria,
      alertaActividadSecundariaSupera,
      mensajeAlertaRadar: alertaActividadSecundariaSupera
        ? 'Tu actividad secundaria está superando a la principal'
        : ''
    },
    art20: {
      tipoPrincipal,
      porcentajeLimiteTexto: esPrincipalComercio ? '80%' : '40%',
      limiteArt20,
      totalGastos: totalGastosArt20,
      comprasMercaderia,
      gastosOperativos,
      gastosPorUnidad,
      porcentajeConsumido: porcentajeArt20,
      margenDisponible: Math.max(0, limiteArt20 - totalGastosArt20),
      exceso: Math.max(0, totalGastosArt20 - limiteArt20),
      alertaPreventiva: alertaPreventivaArt20,
      alertaExclusion: alertaExclusionArt20
    },
    art20IncE: {
      totalGastosPersonales,
      ingresosDeclarados: totalIngresosUnificado,
      topeCategoria: topeCat,
      excesoSobreIngresos: excesoPersonalesSobreIngresos,
      porcentajeSobreIngresos: porcentajePersonalesSobreIngresos,
      alertaPreventiva: alertaGastosPersonalesIncE,
      superaTopeCategoria: totalGastosPersonales > 0 && totalGastosPersonales > topeCat
    },
    parametrosFisicos: {
      superficieTotalM2,
      energiaTotalKwh,
      alquilerTotalAnual,
      limiteSuperficieM2: escalaCat.superficieMaxM2,
      limiteEnergiaKwh: escalaCat.energiaMaxKwh,
      limiteAlquilerAnual: escalaCat.alquileresMaxAnual,
      superaSuperficie,
      superaEnergia,
      superaAlquiler,
      alertaParametrosFisicos,
      categoriaMinimaFisicos
    }
  };
}
