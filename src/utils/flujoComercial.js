/**
 * Módulo de dominio — Fase 1 Flujo Comercial (GR Estudio Digital)
 *
 * Circuito:
 *   Presupuesto (extra-fiscal) -> Venta / Seña (opcional) -> Factura C
 *   (Modo Automático ARCA o Modo Manual / Cola de Pendientes).
 *
 * Todas las funciones son puras y 100% testeables en Node sin DOM.
 */

import { TOPE_CONSUMIDOR_FINAL } from '../config.js';
import { cleanCUIT, formatARS, getHoyISO, parseMontoSeguro } from './fiscalCalculations.js';
import {
  CONDICION_CONSUMIDOR_FINAL,
  esCuitValidoModulo11,
  resolverCondicionIvaRG5616
} from './rg5616.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

export const ESTADOS_PRESUPUESTO = Object.freeze({
  ENVIADO: 'Enviado',
  APROBADO: 'Aprobado',
  VENCIDO: 'Vencido',
  RECHAZADO: 'Rechazado',
  FACTURA_PEDIDA: 'Factura pedida',
  FACTURADO: 'Facturado'
});

export const LISTA_ESTADOS_PRESUPUESTO = Object.freeze([
  ESTADOS_PRESUPUESTO.ENVIADO,
  ESTADOS_PRESUPUESTO.APROBADO,
  ESTADOS_PRESUPUESTO.VENCIDO,
  ESTADOS_PRESUPUESTO.RECHAZADO,
  ESTADOS_PRESUPUESTO.FACTURA_PEDIDA,
  ESTADOS_PRESUPUESTO.FACTURADO
]);

export const MENSAJE_PRESUPUESTO_EXTRA_FISCAL =
  'Solo para pasar precios. No avisa a ARCA ni suma a tus topes.';

export const MENSAJE_CORTE_CONEXION_ARCA =
  'Se cortó la conexión justo cuando ARCA respondía. Revisá tu historial o consultá antes de volver a emitir para evitar facturar dos veces.';

export const MENSAJE_CUIT_INVALIDO =
  'Revisá el número: ese CUIT tiene un dígito mal escrito.';

export const MENSAJE_TOPE_CF_COTIDIANO =
  'Como la venta llega a $ 10.000.000 o más, ARCA pide anotar el DNI de quien compra.';

export const MENSAJE_EXITO_AUTOMATICO = '¡Listo! Tu factura oficial ya salió';

export const MENSAJE_EXITO_MANUAL = '¡Listo! Ya le avisamos a GR Estudio';

/**
 * Resuelve si el cliente emite en Modo Automático (ARCA directo) o Modo Manual / Cola de Estudio.
 * Respeta siempre arcaModo === 'COLA_ESTUDIO' como freno global de seguridad.
 */
export function resolverModalidadFacturacion(cliente = null, { arcaDirectModeGlobal = false } = {}) {
  const rawModo = String(cliente?.arcaModo || '').trim().toUpperCase();
  const arcaModo =
    rawModo === 'HOMO' || rawModo === 'PROD' || rawModo === 'COLA_ESTUDIO'
      ? rawModo
      : 'COLA_ESTUDIO';
  const esColaEstudio = arcaModo === 'COLA_ESTUDIO';
  const esModoHomo = arcaModo === 'HOMO';

  const esAutomatico = Boolean(
    !esColaEstudio &&
      (arcaDirectModeGlobal ||
        cliente?.facturacionAutomatica ||
        /autom[aá]tico|automatico_ws|direct/i.test(
          String(cliente?.Modalidad_ARCA || cliente?.Modo_Facturacion || '')
        ))
  );

  if (esAutomatico) {
    return {
      esAutomatico: true,
      esColaEstudio: false,
      esModoHomo,
      arcaModo,
      badgeTitulo: 'Emisión directa en ARCA',
      badgeSubtitulo: 'Tu factura sale oficial en el momento',
      ctaPrincipal: 'Hacer factura',
      ctaVenta: 'Hacer factura',
      textoEnviando: 'Enviando a ARCA...'
    };
  }

  return {
    esAutomatico: false,
    esColaEstudio,
    esModoHomo,
    arcaModo,
    badgeTitulo: 'Pedido al Estudio',
    badgeSubtitulo: 'Enviamos los datos a GR Estudio para que te hagamos la factura',
    ctaPrincipal: 'Pedir factura al Estudio',
    ctaVenta: 'Pedir factura',
    textoEnviando: 'Enviando pedido al Estudio...'
  };
}

/**
 * Genera una clave única de intento para evitar dobles emisiones en ARCA o duplicados en la cola.
 */
export function generarRequestIdFactura(origen = {}) {
  const prefijo = origen.presupuestoId
    ? `PRE-${String(origen.presupuestoId).replace(/[^A-Za-z0-9]/g, '').slice(-8)}`
    : origen.ventaId
      ? `VTA-${String(origen.ventaId).replace(/[^A-Za-z0-9]/g, '').slice(-8)}`
      : 'FAC';
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `REQ-${prefijo}-${ts}-${rand}`;
}

/**
 * Control en memoria anti-doble-clic (síncrono, independiente del ciclo de render de React).
 */
export function crearControlEnvioUnico() {
  let enCurso = false;
  let requestIdActual = '';

  return {
    estaEnCurso() {
      return enCurso;
    },
    obtenerRequestId() {
      return requestIdActual;
    },
    iniciar(origen = {}) {
      if (enCurso) {
        return { permitido: false, requestId: requestIdActual };
      }
      enCurso = true;
      requestIdActual = origen.requestId || generarRequestIdFactura(origen);
      return { permitido: true, requestId: requestIdActual };
    },
    finalizar() {
      enCurso = false;
    },
    reiniciar() {
      enCurso = false;
      requestIdActual = '';
    }
  };
}

/**
 * Traduce errores técnicos de ARCA / WSFE / servidor a español cotidiano.
 */
export function traducirErrorArcaCotidiano(mensajeRaw = '') {
  const raw = String(mensajeRaw || '').trim();
  const lower = raw.toLowerCase();

  if (!raw) {
    return 'No pudimos completar la factura en este momento. Tus datos quedaron guardados.';
  }
  if (/wsaa|token|sign|autentica|ta previo|ta vigente/.test(lower)) {
    return 'ARCA está renovando el permiso de acceso para emitir. Esperá un minuto y probá de nuevo o pedísela al Estudio.';
  }
  if (/certificado|cert|vencid|caduc|ssl|clave privada/.test(lower)) {
    return 'El certificado digital necesita revisión del Estudio. Podés pedírsela al Estudio para que no pierdas la venta.';
  }
  if (/punto de venta|ptovta|pto_vta|pto\.?\s*vta/.test(lower)) {
    return 'Hay un problema con el punto de venta habilitado en ARCA. Podés pedírsela al Estudio para que lo revisen.';
  }
  if (/condicioniva|condici[oó]n\s*(frente\s*al\s*)?iva|rg\s*5616/.test(lower)) {
    return 'Revisá la condición frente al IVA de la persona o empresa a la que le facturás.';
  }
  if (/cuit|docnro|documento|d[ií]gito/.test(lower)) {
    return 'ARCA observó el número de CUIT o DNI del cliente. Revisalo e intentá de nuevo.';
  }
  if (/importe|monto|total.*0|precio/.test(lower)) {
    return 'Revisá el importe de la factura: tiene que ser mayor a $ 0 y coincidir con el detalle.';
  }
  if (/fecha|fchserv|periodo|per[ií]odo/.test(lower)) {
    return 'ARCA observó la fecha de la factura o del período de servicio. Revisá las fechas e intentá de nuevo.';
  }
  if (/rechaz|no autorizado|observaci/.test(lower)) {
    return 'ARCA no autorizó la factura con estos datos. Revisalos o pedísela al Estudio para que te ayudemos.';
  }
  if (/no se pudo emitir|fall[oó]|error interno|500|servicio.*no disponible|mantenimiento/.test(lower)) {
    return 'El servicio de ARCA tuvo un inconveniente momentáneo y no emitió la factura. Podés reintentar o pedírsela al Estudio.';
  }

  return raw.replace(/\[.*?\]\s*/g, '').slice(0, 220);
}

/**
 * Clasifica un error ocurrido durante el envío de una factura:
 * - INCERTIDUMBRE_RED: timeout o corte de conexión luego de enviar -> NO reintentar a ciegas ni auto-derivar.
 * - ERROR_CONFIRMADO_SIN_EMISION: rechazo confirmado sin CAE -> ofrecer Reintentar y (si era Automático) Pedírsela al Estudio.
 */
export function clasificarErrorEmisionArca(err, { esModoAutomatico = false } = {}) {
  const msg = String(err?.message || err?.error || err?.mensaje || '');
  const code = String(err?.code || err?.errorCode || '').toUpperCase();
  const status = Number(err?.status || err?.httpStatus || 0);

  const pareceTimeoutORed = Boolean(
    err?.isTimeoutOrNetworkUncertainty === true ||
      err?.name === 'AbortError' ||
      err?.name === 'TimeoutError' ||
      code === 'OCR_TIMEOUT' ||
      code === 'NETWORK_ERROR' ||
      code === 'TIMEOUT' ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      /failed to fetch|networkerror|network request failed|error de red|tiempo de espera|timeout|timed out|aborted|fetch failed|http 50[234]|se cort[oó] la conexi/i.test(
        msg
      )
  );

  const confirmadoPorServidor = Boolean(
    err?.confirmadoSinEmision === true ||
      err?.fromServerOkFalse === true ||
      status === 400 ||
      status === 422 ||
      /arca rechaz[oó]|no se pudo emitir|fall[oó] auto-emisi[oó]n/i.test(msg)
  );

  // Si el servidor respondió explícitamente { ok: false } con un rechazo (no 502/503/504/red), es seguro ofrecer Plan B.
  if (pareceTimeoutORed && !confirmadoPorServidor) {
    return {
      tipo: 'INCERTIDUMBRE_RED',
      permitirReintentoDirecto: false,
      permitirDerivarEstudio: false,
      titulo: 'Revisá antes de volver a intentar',
      mensajeUsuario: MENSAJE_CORTE_CONEXION_ARCA
    };
  }

  return {
    tipo: 'ERROR_CONFIRMADO_SIN_EMISION',
    permitirReintentoDirecto: true,
    permitirDerivarEstudio: Boolean(esModoAutomatico),
    titulo: 'No se pudo emitir la factura',
    mensajeUsuario: traducirErrorArcaCotidiano(msg)
  };
}

/**
 * Suma días a una fecha ISO YYYY-MM-DD de forma segura (sin problemas de zona horaria).
 */
export function sumarDiasISO(fechaISO = '', dias = 15) {
  const m = String(fechaISO || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + Math.max(0, Number(dias) || 0));
  return dt.toISOString().slice(0, 10);
}

/**
 * Calcula el estado efectivo de un presupuesto (detecta automáticamente "Vencido" si era "Enviado").
 */
export function calcularEstadoPresupuestoEfectivo(pres, hoyISO = getHoyISO()) {
  if (!pres || typeof pres !== 'object') return ESTADOS_PRESUPUESTO.ENVIADO;
  const estadoRaw = String(pres.estado || ESTADOS_PRESUPUESTO.ENVIADO).trim();
  if (estadoRaw === ESTADOS_PRESUPUESTO.FACTURADO) return ESTADOS_PRESUPUESTO.FACTURADO;
  if (estadoRaw === ESTADOS_PRESUPUESTO.FACTURA_PEDIDA) return ESTADOS_PRESUPUESTO.FACTURA_PEDIDA;
  if (estadoRaw === ESTADOS_PRESUPUESTO.RECHAZADO) return ESTADOS_PRESUPUESTO.RECHAZADO;
  if (estadoRaw === ESTADOS_PRESUPUESTO.APROBADO) return ESTADOS_PRESUPUESTO.APROBADO;

  const venceISO = sumarDiasISO(pres.fecha, Number(pres.validezDias) || 15);
  if (venceISO && hoyISO && venceISO < hoyISO) {
    return ESTADOS_PRESUPUESTO.VENCIDO;
  }
  return ESTADOS_PRESUPUESTO.ENVIADO;
}

/**
 * Determina qué acciones están habilitadas en un presupuesto según su estado.
 */
export function puedeOperarPresupuesto(pres, hoyISO = getHoyISO()) {
  const estado = calcularEstadoPresupuestoEfectivo(pres, hoyISO);
  const bloqueadoPorFactura =
    estado === ESTADOS_PRESUPUESTO.FACTURA_PEDIDA ||
    estado === ESTADOS_PRESUPUESTO.FACTURADO;

  return {
    estado,
    bloqueadoPorFactura,
    puedeAprobar:
      !bloqueadoPorFactura &&
      !pres?.ventaVinculadaId &&
      estado !== ESTADOS_PRESUPUESTO.RECHAZADO,
    puedeFacturar: !bloqueadoPorFactura,
    puedeCambiarEstado: !bloqueadoPorFactura
  };
}

function esVentaEmitidaArca(venta) {
  if (!venta || typeof venta !== 'object') return false;
  return Boolean(
    String(venta.cae || '').trim() ||
      /emitida|autorizada/i.test(String(venta.estado || ''))
  );
}

function esVentaCanceladaSinCae(venta) {
  if (!venta || typeof venta !== 'object') return false;
  return (
    !String(venta.cae || '').trim() &&
    /cancelad|rechazad|anulad/i.test(String(venta.estado || ''))
  );
}

/**
 * Reconcilia presupuestos en "Factura pedida" contra las ventas del backend:
 * - Si aparece la factura Emitida/CAE, actualiza a "Facturado".
 * - Si el pedido fue Cancelado/Rechazado/Anulado sin CAE, destraba a "Aprobado" o "Enviado".
 * Devuelve { actualizados, cambios } sin mutar los arrays originales.
 */
export function reconciliarPresupuestosConVentas(presupuestos = [], ventas = []) {
  const listaPres = Array.isArray(presupuestos) ? presupuestos : [];
  const listaVentas = Array.isArray(ventas) ? ventas : [];
  const emitidas = listaVentas.filter(esVentaEmitidaArca);
  const canceladasSinCae = listaVentas.filter(esVentaCanceladaSinCae);
  if (listaPres.length === 0 || (emitidas.length === 0 && canceladasSinCae.length === 0)) {
    return { actualizados: listaPres, cambios: [] };
  }

  const coincidePresVenta = (pres, v) => {
    const presNum = String(pres.numero || '').trim().toUpperCase();
    const presId = String(pres.id || '').trim();
    const presTotal = Math.round(parseMontoSeguro(pres.total, 0) * 100);
    const presNombre = String(pres.receptor?.nombre || '').trim().toLowerCase();
    const presDoc = cleanCUIT(pres.receptor?.documento || '');

    const obs = String(v.observacion || v.motivoObservacion || v.descripcion || '').toUpperCase();
    if (presNum && obs.includes(presNum)) return true;
    if (presId && String(v.presupuestoOrigenId || '').trim() === presId) return true;
    if (
      pres.solicitudVinculada?.fila &&
      Number(v.solicitudFila || 0) === Number(pres.solicitudVinculada.fila)
    ) {
      return true;
    }

    const vTotal = Math.round(parseMontoSeguro(v.importe, 0) * 100);
    if (presTotal <= 0 || vTotal !== presTotal) return false;
    const vFecha = String(v.fecha || '').slice(0, 10);
    const fechaBase = String(pres.solicitudVinculada?.fecha || pres.fecha || '').slice(0, 10);
    if (fechaBase && vFecha && vFecha < fechaBase) return false;

    const vDoc = cleanCUIT(v.receptorDocumento || v.docNro || '');
    if (presDoc && vDoc && presDoc === vDoc) return true;
    const vNom = String(v.receptorNombre || '').trim().toLowerCase();
    return Boolean(presNombre && vNom && (vNom.includes(presNombre) || presNombre.includes(vNom)));
  };

  const cambios = [];
  const actualizados = listaPres.map((pres) => {
    if (!pres || pres.estado !== ESTADOS_PRESUPUESTO.FACTURA_PEDIDA) return pres;

    const match = emitidas.find((v) => coincidePresVenta(pres, v));
    if (match) {
      const nuevoPres = {
        ...pres,
        estado: ESTADOS_PRESUPUESTO.FACTURADO,
        facturaVinculada: {
          numeroComprobante: String(match.numeroComprobante || '').trim(),
          cae: String(match.cae || '').trim(),
          fecha: String(match.fecha || '').slice(0, 10)
        },
        actualizadoEn: new Date().toISOString()
      };
      cambios.push({
        id: pres.id,
        numero: pres.numero,
        estado: ESTADOS_PRESUPUESTO.FACTURADO,
        facturaVinculada: nuevoPres.facturaVinculada
      });
      return nuevoPres;
    }

    const matchCancelada = canceladasSinCae.find((v) => coincidePresVenta(pres, v));
    if (matchCancelada) {
      const estadoDestino = pres.ventaVinculadaId
        ? ESTADOS_PRESUPUESTO.APROBADO
        : ESTADOS_PRESUPUESTO.ENVIADO;
      const nuevoPres = {
        ...pres,
        estado: estadoDestino,
        solicitudVinculada: null,
        actualizadoEn: new Date().toISOString()
      };
      cambios.push({
        id: pres.id,
        numero: pres.numero,
        estado: estadoDestino,
        solicitudVinculada: null,
        destrabado: true
      });
      return nuevoPres;
    }

    return pres;
  });

  return { actualizados, cambios };
}

/**
 * Formatea una condición frente al IVA en lenguaje cotidiano.
 */
export function formatearCondicionIvaCotidiana(idRaw, descRaw = '') {
  const id = Number(idRaw) || null;
  const desc = String(descRaw || '').trim();
  const resuelta = resolverCondicionIvaRG5616(id, desc);
  const idFinal = resuelta?.id || id;

  switch (idFinal) {
    case 1:
      return 'Responsable Inscripto';
    case 6:
      return 'Monotributista';
    case 4:
      return 'Exento';
    case 5:
      return 'Consumidor Final';
    case 7:
      return 'Sujeto no categorizado';
    case 13:
      return 'Monotributista Social';
    default:
      return resuelta?.descripcion || desc || 'Consumidor Final';
  }
}

/**
 * Extrae una localidad / provincia corta desde un domicilio completo o devuelto por el padrón.
 */
export function extraerLocalidadProvincia(domicilio = '', { localidad = '', provincia = '' } = {}) {
  const loc = String(localidad || '').trim();
  const prov = String(provincia || '').trim();
  if (loc || prov) {
    return [loc, prov].filter(Boolean).join(', ');
  }
  const raw = String(domicilio || '').trim();
  if (!raw) return '';
  const paren = raw.match(/\(([^()]+)\)\s*$/);
  if (paren && paren[1].trim()) {
    return paren[1].trim();
  }
  const partes = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (partes.length >= 2) {
    return partes.slice(-2).join(', ');
  }
  return '';
}

/**
 * Validación cotidiana del receptor antes de consultar padrón o emitir.
 */
export function validarReceptorCotidiano({
  modoReceptor = 'comun', // 'comun' | 'cuit'
  documento = '',
  importe = 0,
  condicionIvaId = null
} = {}) {
  const digitos = String(documento || '').replace(/\D/g, '');
  const imp = parseMontoSeguro(importe, 0);

  if (modoReceptor === 'comun') {
    if (imp >= TOPE_CONSUMIDOR_FINAL) {
      if (digitos.length === 11) {
        if (!esCuitValidoModulo11(digitos)) {
          return { ok: false, docTipo: 80, docNro: 0, error: MENSAJE_CUIT_INVALIDO };
        }
        return {
          ok: Boolean(Number(condicionIvaId)),
          docTipo: 80,
          docNro: Number(digitos),
          condicionIvaReceptorId: Number(condicionIvaId) || CONDICION_CONSUMIDOR_FINAL.id,
          error: Number(condicionIvaId)
            ? ''
            : 'Elegí la condición fiscal de la persona o empresa.'
        };
      }
      if (digitos.length < 7 || digitos.length > 8) {
        return {
          ok: false,
          docTipo: 96,
          docNro: 0,
          condicionIvaReceptorId: CONDICION_CONSUMIDOR_FINAL.id,
          requiereDniTope: true,
          error: MENSAJE_TOPE_CF_COTIDIANO
        };
      }
      return {
        ok: true,
        docTipo: 96,
        docNro: Number(digitos),
        condicionIvaReceptorId: CONDICION_CONSUMIDOR_FINAL.id,
        error: ''
      };
    }

    if (digitos.length >= 7 && digitos.length <= 8) {
      return {
        ok: true,
        docTipo: 96,
        docNro: Number(digitos),
        condicionIvaReceptorId: CONDICION_CONSUMIDOR_FINAL.id,
        error: ''
      };
    }
    return {
      ok: true,
      docTipo: 99,
      docNro: 0,
      condicionIvaReceptorId: CONDICION_CONSUMIDOR_FINAL.id,
      error: ''
    };
  }

  // Modo 'cuit'
  if (digitos.length === 11) {
    if (!esCuitValidoModulo11(digitos)) {
      return {
        ok: false,
        cuitInvalido: true,
        docTipo: 80,
        docNro: 0,
        error: MENSAJE_CUIT_INVALIDO
      };
    }
    const condId = Number(condicionIvaId) || null;
    if (!condId) {
      return {
        ok: false,
        docTipo: 80,
        docNro: Number(digitos),
        error: 'Elegí la condición fiscal del cliente para continuar.'
      };
    }
    return {
      ok: true,
      docTipo: 80,
      docNro: Number(digitos),
      condicionIvaReceptorId: condId,
      error: ''
    };
  }

  if (digitos.length >= 7 && digitos.length <= 8) {
    return {
      ok: true,
      docTipo: 96,
      docNro: Number(digitos),
      condicionIvaReceptorId: Number(condicionIvaId) || CONDICION_CONSUMIDOR_FINAL.id,
      error: ''
    };
  }

  return {
    ok: false,
    docTipo: 80,
    docNro: 0,
    error: 'Ingresá un CUIT válido (11 dígitos) o un DNI (7 u 8 dígitos).'
  };
}

/**
 * Construye el payload de una Venta / Seña en Cuaderno de Caja a partir de un Presupuesto aprobado.
 */
export function construirVentaDesdePresupuesto(
  pres,
  {
    unidadActiva = null,
    medioCobro = 'Transferencia / QR',
    importeSena = null,
    esSena = false,
    fecha = getHoyISO()
  } = {}
) {
  const totalPres = Math.max(0, parseMontoSeguro(pres?.total, 0));
  const importeFinal =
    esSena && importeSena !== null && importeSena !== undefined
      ? Math.max(0, Math.min(totalPres || Infinity, parseMontoSeguro(importeSena, 0)))
      : totalPres;

  const resumenItems = Array.isArray(pres?.items)
    ? pres.items
        .map((it) => {
          const desc = String(it?.descripcion || '').trim();
          const cant = Number(it?.cantidad) || 1;
          return desc ? (cant > 1 ? `${cant}x ${desc}` : desc) : '';
        })
        .filter(Boolean)
        .join(' + ')
    : '';

  const prefijo = esSena ? `Seña Presupuesto ${pres?.numero || ''}`.trim() : `Presupuesto ${pres?.numero || ''}`.trim();
  const detalle = resumenItems ? `${prefijo}: ${resumenItems}` : prefijo || 'Venta desde presupuesto';

  return {
    fecha,
    importe: Math.round(importeFinal * 100) / 100,
    medioCobro: medioCobro || 'Transferencia / QR',
    detalle: detalle.slice(0, 140),
    clienteNombre: String(pres?.receptor?.nombre || '').trim(),
    receptorDocumento: String(pres?.receptor?.documento || '').replace(/\D/g, ''),
    receptorDomicilio: String(pres?.receptor?.domicilio || '').trim(),
    condicionIvaReceptorId: Number(pres?.receptor?.condicionIvaReceptorId) || null,
    condicionIvaDescripcion: String(pres?.receptor?.condicionIvaDescripcion || '').trim(),
    presupuestoOrigenId: String(pres?.id || '').trim(),
    presupuestoOrigenNumero: String(pres?.numero || '').trim(),
    esSena: Boolean(esSena),
    unidadId: unidadActiva?.id || 'U-1',
    unidadExplotacion: unidadActiva?.nombreComercial || 'Local / Comercio',
    tipoUnidad: unidadActiva?.tipo === 'SERVICIOS' ? 'SERVICIOS' : 'COMERCIO',
    puntoVentaArca: Math.max(1, Number(unidadActiva?.puntoVentaArca) || 1)
  };
}

/**
 * Construye el mensaje breve para WhatsApp al compartir un presupuesto o factura.
 */
export function textoResumenPresupuestoWhatsApp(pres) {
  return `Hola! Te paso el Presupuesto ${pres?.numero || ''} por ${formatARS(
    pres?.total || 0
  )} (válido por ${pres?.validezDias || 15} días). Cualquier duda me avisás.`;
}

// ============================================================================
// FASE 2 — ANULACIÓN SIMPLE (NOTA DE CRÉDITO C — COD. 013) Y NETEO EXACTO
// ============================================================================

export const MENSAJE_EXPLICACION_ANULAR_FACTURA =
  'En ARCA las facturas no se borran, pero podemos hacer una Nota de Crédito por el mismo importe para dejarla en $ 0 y que no te sume en tus topes.';

export const MENSAJE_EXITO_ANULACION_AUTO = '¡Listo! Factura anulada';

export const MENSAJE_EXITO_ANULACION_MANUAL =
  '¡Listo! Ya le pedimos al Estudio la anulación';

export const MOTIVOS_ANULACION_RAPIDOS = Object.freeze([
  'Error de importe',
  'Error de datos del cliente',
  'Venta cancelada',
  'Otro'
]);

const STORAGE_ANULACIONES_PREFIX = 'gr_anulaciones_nc_v1_';

function leerJsonSessionAnulaciones(clave, fallback = {}) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(clave);
      return raw ? JSON.parse(raw) : fallback;
    }
  } catch {
    // Entorno sin sessionStorage
  }
  return fallback;
}

function guardarJsonSessionAnulaciones(clave, valor) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(clave, JSON.stringify(valor));
    }
  } catch {
    // Entorno sin sessionStorage
  }
}

export function normalizarNumeroComprobante(raw = '') {
  const txt = String(raw || '').trim();
  const m = txt.match(/(\d{1,5})\s*-\s*(\d{1,8})/);
  if (m) {
    const ptoVta = Math.max(1, Number(m[1]) || 1);
    const nro = Math.max(0, Number(m[2]) || 0);
    if (nro <= 0) return { ptoVta, nro: 0, formateado: '' };
    return {
      ptoVta,
      nro,
      formateado: `${String(ptoVta).padStart(5, '0')}-${String(nro).padStart(8, '0')}`
    };
  }
  return { ptoVta: 0, nro: 0, formateado: '' };
}

export function esNotaDeCreditoComprobante(venta = {}) {
  if (!venta || typeof venta !== 'object') return false;
  if (Number(venta.cbteTipo) === 13) return true;
  const tipo = String(venta.tipoComprobante || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return tipo.includes('nota de credito') || /\bnc\b/.test(tipo);
}

export function esFacturaCComprobante(venta = {}) {
  if (!venta || typeof venta !== 'object') return false;
  if (esNotaDeCreditoComprobante(venta)) return false;
  if (Number(venta.cbteTipo) === 11) return true;
  const tipo = String(venta.tipoComprobante || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return !tipo || tipo.includes('factura c') || tipo === 'factura';
}

export function esEstadoAnuladoVenta(estado = '') {
  const norm = String(estado || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return norm.includes('anulad') || norm.includes('duplicad');
}

export function esEstadoCanceladoORechazadoVenta(estado = '') {
  const norm = String(estado || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return norm.includes('anulad') || norm.includes('rechaz') || norm.includes('cancelad') || norm.includes('error');
}

export function extraerFacturaAsociadaDeVenta(venta = {}) {
  if (!venta || typeof venta !== 'object') return '';
  const direct = normalizarNumeroComprobante(venta.facturaAsociada || venta.cbteAsocTexto || '');
  if (direct.formateado) return direct.formateado;

  if (Array.isArray(venta.cbtesAsoc) && venta.cbtesAsoc[0]?.Nro) {
    const pv = Math.max(1, Number(venta.cbtesAsoc[0].PtoVta) || 1);
    const nr = Math.max(0, Number(venta.cbtesAsoc[0].Nro) || 0);
    if (nr > 0) {
      return `${String(pv).padStart(5, '0')}-${String(nr).padStart(8, '0')}`;
    }
  }

  const texto = `${venta.observacion || ''} ${venta.motivoObservacion || ''} ${venta.descripcion || ''}`;
  const m = texto.match(/(\d{1,5}\s*-\s*\d{1,8})/);
  if (m) {
    return normalizarNumeroComprobante(m[1]).formateado;
  }
  return '';
}

export function generarRequestIdNotaCredito(factura = {}, { forzarColaManual = false } = {}) {
  const norm = normalizarNumeroComprobante(factura?.numeroComprobante || '').formateado;
  const tag = norm ? norm.replace(/\D/g, '').slice(-8) : 'NC';
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const base = `NC-${tag}-${ts}-${rand}`;
  return forzarColaManual ? `${base}-EST` : base;
}

function keyAnulaciones(cuit) {
  return `${STORAGE_ANULACIONES_PREFIX}${cleanCUIT(cuit) || 'default'}`;
}

export function leerAnulacionesLocales(cuit, { isDemo = false } = {}) {
  const clave = keyAnulaciones(cuit);
  const raw = isDemo ? leerJsonSessionAnulaciones(clave, {}) : leerJsonSeguro(clave, {});
  return raw && typeof raw === 'object' ? raw : {};
}

function guardarAnulacionesLocales(cuit, mapa, { isDemo = false } = {}) {
  const clave = keyAnulaciones(cuit);
  if (isDemo) {
    guardarJsonSessionAnulaciones(clave, mapa);
  } else {
    guardarJsonSeguro(clave, mapa);
  }
  return mapa;
}

export function registrarAnulacionPedidaLocal(
  cuit,
  { numeroFactura = '', caeFactura = '', requestId = '', motivo = '', fecha = getHoyISO() } = {},
  { isDemo = false } = {}
) {
  const norm = normalizarNumeroComprobante(numeroFactura).formateado || String(numeroFactura || '').trim();
  if (!norm) return leerAnulacionesLocales(cuit, { isDemo });
  const mapa = { ...leerAnulacionesLocales(cuit, { isDemo }) };
  mapa[norm] = {
    estado: 'PEDIDA',
    numeroFactura: norm,
    caeFactura: String(caeFactura || '').trim(),
    requestId: String(requestId || '').trim(),
    motivo: String(motivo || '').trim(),
    fecha
  };
  return guardarAnulacionesLocales(cuit, mapa, { isDemo });
}

export function registrarAnulacionEmitidaLocal(
  cuit,
  { numeroFactura = '', ncNumero = '', ncCae = '', ncVtoCae = '', motivo = '', fecha = getHoyISO() } = {},
  { isDemo = false } = {}
) {
  const norm = normalizarNumeroComprobante(numeroFactura).formateado || String(numeroFactura || '').trim();
  if (!norm) return leerAnulacionesLocales(cuit, { isDemo });
  const mapa = { ...leerAnulacionesLocales(cuit, { isDemo }) };
  mapa[norm] = {
    estado: 'ANULADA',
    numeroFactura: norm,
    ncNumero: normalizarNumeroComprobante(ncNumero).formateado || String(ncNumero || '').trim(),
    ncCae: String(ncCae || '').trim(),
    ncVtoCae: String(ncVtoCae || '').trim(),
    motivo: String(motivo || '').trim(),
    fecha
  };
  return guardarAnulacionesLocales(cuit, mapa, { isDemo });
}

export function liberarAnulacionPedidaLocal(cuit, numeroFactura = '', { isDemo = false } = {}) {
  const norm = normalizarNumeroComprobante(numeroFactura).formateado || String(numeroFactura || '').trim();
  const mapa = { ...leerAnulacionesLocales(cuit, { isDemo }) };
  if (!norm || !mapa[norm]) return mapa;
  delete mapa[norm];
  return guardarAnulacionesLocales(cuit, mapa, { isDemo });
}

export function reconciliarAnulacionesConVentas(cuit, ventas = [], { isDemo = false } = {}) {
  const mapa = { ...leerAnulacionesLocales(cuit, { isDemo }) };
  const listaVentas = Array.isArray(ventas) ? ventas : [];
  let cambios = 0;

  listaVentas.forEach((v) => {
    if (!v || !esNotaDeCreditoComprobante(v)) return;
    const ref = extraerFacturaAsociadaDeVenta(v);
    if (!ref) return;
    const tieneCae = Boolean(String(v.cae || '').trim()) || /emitida/i.test(String(v.estado || ''));
    if (tieneCae) {
      const ncFmt = normalizarNumeroComprobante(v.numeroComprobante || '').formateado || String(v.numeroComprobante || '');
      if (mapa[ref]?.estado !== 'ANULADA' || mapa[ref]?.ncNumero !== ncFmt) {
        mapa[ref] = {
          estado: 'ANULADA',
          numeroFactura: ref,
          ncNumero: ncFmt,
          ncCae: String(v.cae || '').trim(),
          ncVtoCae: String(v.vtoCae || '').trim(),
          fecha: String(v.fecha || getHoyISO())
        };
        cambios += 1;
      }
    } else if (esEstadoCanceladoORechazadoVenta(v.estado) && mapa[ref]?.estado === 'PEDIDA') {
      delete mapa[ref];
      cambios += 1;
    }
  });

  if (cambios > 0) {
    guardarAnulacionesLocales(cuit, mapa, { isDemo });
  }
  return { mapa, cambios };
}

/**
 * Evalúa si una Factura C está activa, anulada por NC C o con anulación pedida.
 * Regla: `puedeAnular` es true SOLO para Facturas C activas (nunca en Anulada, Anulación pedida o NC C).
 */
export function obtenerEstadoAnulacionFactura(venta, ventas = [], mapaAnulaciones = {}) {
  if (!venta || typeof venta !== 'object') {
    return { anulada: false, anulacionPedida: false, ncNumero: '', ncCae: '', puedeAnular: false };
  }
  if (esNotaDeCreditoComprobante(venta)) {
    return { anulada: false, anulacionPedida: false, ncNumero: '', ncCae: '', puedeAnular: false };
  }

  const nroInfo = normalizarNumeroComprobante(venta.numeroComprobante || '');
  const nroNorm = nroInfo.formateado || String(venta.numeroComprobante || '').trim();
  const registroLocal = (nroNorm && mapaAnulaciones?.[nroNorm]) || null;

  // Buscar NC C emitida o pedida en la lista de ventas del backend
  const listaVentas = Array.isArray(ventas) ? ventas : [];
  let ncMatchEmitida = null;
  let ncMatchPedida = null;
  if (nroNorm) {
    for (const v of listaVentas) {
      if (!v || !esNotaDeCreditoComprobante(v)) continue;
      if (extraerFacturaAsociadaDeVenta(v) !== nroNorm) continue;
      if (String(v.cae || '').trim() || /emitida/i.test(String(v.estado || ''))) {
        ncMatchEmitida = v;
        break;
      }
      if (!esEstadoCanceladoORechazadoVenta(v.estado)) {
        ncMatchPedida = v;
      }
    }
  }

  const anuladaPorEstado = esEstadoAnuladoVenta(venta.estado);
  const anuladaPorNc = Boolean(ncMatchEmitida) || registroLocal?.estado === 'ANULADA';
  const anulada = anuladaPorEstado || anuladaPorNc;

  const ncNumero =
    String(
      venta.ncNumero ||
        ncMatchEmitida?.numeroComprobante ||
        registroLocal?.ncNumero ||
        ''
    ).trim();
  const ncCae = String(ncMatchEmitida?.cae || registroLocal?.ncCae || '').trim();

  const anulacionPedida =
    !anulada && (Boolean(ncMatchPedida) || registroLocal?.estado === 'PEDIDA');

  const esEmitidaActiva = Boolean(
    (String(venta.cae || '').trim() || /emitida|autorizada/i.test(String(venta.estado || ''))) &&
      !esEstadoCanceladoORechazadoVenta(venta.estado) &&
      nroInfo.nro > 0
  );

  return {
    anulada,
    anulacionPedida,
    ncNumero,
    ncCae,
    puedeAnular: esFacturaCComprobante(venta) && esEmitidaActiva && !anulada && !anulacionPedida
  };
}

/**
 * Construye el payload exacto para emitir o pedir una Nota de Crédito C (COD. 013)
 * por el importe total de la Factura C original, con `CbtesAsoc` reglamentario.
 */
export function construirPayloadNotaCredito(
  factura = {},
  {
    motivo = '',
    cliente = null,
    unidadActiva = null,
    esModoAutomatico = false,
    requestId = '',
    forzarColaManual = false,
    verificacionBiometrica = false,
    biometricCredentialId = ''
  } = {}
) {
  const nroInfo = normalizarNumeroComprobante(factura?.numeroComprobante || '');
  const ptoVta = nroInfo.ptoVta || Math.max(1, Number(factura?.puntoVenta || unidadActiva?.puntoVentaArca) || 1);
  const nroOrig = nroInfo.nro;
  const nroFmt =
    nroInfo.formateado ||
    (nroOrig > 0 ? `${String(ptoVta).padStart(5, '0')}-${String(nroOrig).padStart(8, '0')}` : '');

  const cuitEmisor = cleanCUIT(cliente?.CUIT || factura?.cuitEmisor || '');
  const fechaFacturaOrig = String(factura?.fecha || getHoyISO()).slice(0, 10);
  const fchOrigArca = fechaFacturaOrig.replace(/\D/g, '').slice(0, 8);
  const importeTotal = Math.round(Math.abs(parseMontoSeguro(factura?.importe, 0)) * 100) / 100;

  const docDig = String(factura?.receptorDocumento || factura?.docNro || '').replace(/\D/g, '');
  const docTipo =
    Number(factura?.docTipo) > 0
      ? Number(factura.docTipo)
      : docDig.length === 11
        ? 80
        : docDig.length >= 7 && docDig.length <= 8
          ? 96
          : 99;
  const docNro = docTipo === 99 ? 0 : Number(docDig || 0);
  const condIvaId =
    Number(factura?.CondicionIVAReceptorId ?? factura?.condicionIvaReceptorId) ||
    (docTipo === 80 ? 6 : 5);
  const condIvaDesc = String(
    factura?.condicionIvaDescripcion ||
      factura?.condicionIvaTexto ||
      factura?.condicionIva ||
      (docTipo === 80 ? 'Responsable Monotributo' : 'Consumidor Final')
  ).trim();

  const conceptoCodigo =
    Number(factura?.conceptoCodigo) > 0
      ? Number(factura.conceptoCodigo)
      : /producto/i.test(String(factura?.concepto || ''))
        ? 1
        : 2;
  const concepto = conceptoCodigo === 1 ? 'Productos' : 'Servicios';
  const fechaDesde = String(factura?.fechaDesde || '').trim();
  const fechaHasta = String(factura?.fechaHasta || '').trim();
  const fchServDesde = fechaDesde ? fechaDesde.replace(/\D/g, '').slice(0, 8) : '';
  const fchServHasta = fechaHasta ? fechaHasta.replace(/\D/g, '').slice(0, 8) : '';

  const motivoLimpio = String(motivo || '').trim();
  const descripcion = `Anula Factura C ${nroFmt || 'emitida'}${motivoLimpio ? ` · ${motivoLimpio}` : ''}`;
  const reqIdFinal =
    requestId || generarRequestIdNotaCredito(factura, { forzarColaManual: Boolean(forzarColaManual) });
  const usarDirecto = Boolean(esModoAutomatico && !forzarColaManual);

  return {
    requestId: reqIdFinal,
    tipoComprobante: 'Nota de Crédito C',
    cbteTipo: 13,
    cbte_tipo: 13,
    puntoVenta: ptoVta,
    pto_vta: ptoVta,
    facturaAsociada: nroFmt,
    nro_factura_anular: nroOrig > 0 ? String(nroOrig) : '',
    cbtesAsoc: [
      {
        Tipo: 11,
        PtoVta: ptoVta,
        Nro: nroOrig,
        Cuit: cuitEmisor,
        CbteFch: fchOrigArca
      }
    ],
    concepto,
    conceptoCodigo,
    fecha: getHoyISO(),
    fechaDesde,
    fechaHasta,
    FchServDesde: fchServDesde,
    FchServHasta: fchServHasta,
    fch_serv_desde: fchServDesde,
    fch_serv_hasta: fchServHasta,
    receptorTipo:
      docTipo === 99 && (!factura?.receptorTipo || /consumidor/i.test(factura.receptorTipo))
        ? 'Consumidor Final'
        : factura?.receptorTipo || 'Otro',
    receptorDocumento: docNro > 0 ? String(docNro) : '',
    receptorNombre: String(factura?.receptorNombre || 'Consumidor Final').trim(),
    receptorDomicilio: String(factura?.receptorDomicilio || '').trim(),
    condicionIva: condIvaDesc,
    condicionIvaTexto: condIvaDesc,
    condicionIvaDescripcion: condIvaDesc,
    condicionIvaReceptorId: condIvaId,
    CondicionIVAReceptorId: condIvaId,
    docTipo,
    docNro,
    condicionVenta: factura?.condicionVenta || 'Contado',
    medioCobro: factura?.medioCobro || factura?.condicionVenta || 'Contado',
    unidadId: unidadActiva?.id || factura?.unidadId || '',
    unidadExplotacion: unidadActiva?.nombreComercial || factura?.unidadExplotacion || '',
    tipoUnidad: unidadActiva?.tipo || factura?.tipoUnidad || (conceptoCodigo === 1 ? 'COMERCIO' : 'SERVICIOS'),
    motivoAnulacion: motivoLimpio,
    descripcion,
    importe: importeTotal,
    estadoPago: 'Cobrada',
    montoCancelado: importeTotal,
    estadoFiscal: usarDirecto ? 'FACTURADO_ARCA' : 'FACTURA_PEDIDA',
    arcaDirectMode: usarDirecto,
    forzarColaManual: Boolean(forzarColaManual),
    forzarColaEstudio: Boolean(forzarColaManual),
    verificacionBiometrica: Boolean(verificacionBiometrica),
    biometricCredentialId: String(biometricCredentialId || '')
  };
}

/**
 * Calcula la facturación neta exacta de un listado de ventas/comprobantes.
 * Regla anti-doble-resta:
 * - Si la Factura C original ya tiene estado `Anulada` en `ventas`, su NC C asociada NO se vuelve a restar.
 * - Si la Factura C original todavía figura `Emitida` en `ventas`, su NC C emitida SÍ se resta una vez (neto = $ 0).
 */
export function calcularFacturacionNetaVentas(ventas = []) {
  const lista = Array.isArray(ventas) ? ventas : [];
  const facturasYaAnuladasSet = new Set();

  lista.forEach((v) => {
    if (!v || typeof v !== 'object') return;
    if (esNotaDeCreditoComprobante(v)) return;
    if (!esEstadoAnuladoVenta(v.estado)) return;
    const nro = normalizarNumeroComprobante(v.numeroComprobante || '').formateado;
    if (nro) facturasYaAnuladasSet.add(nro);
  });

  let brutoFacturas = 0;
  let descuentoNotasCredito = 0;

  lista.forEach((v) => {
    if (!v || typeof v !== 'object') return;
    const estCore = String(v.estadoCore || '').trim().toUpperCase();
    if (estCore && estCore !== 'EMITIDA') return;
    if (esEstadoAnuladoVenta(v.estado)) return;
    if (!estCore && esEstadoCanceladoORechazadoVenta(v.estado)) return;
    if (
      !estCore &&
      !String(v.cae || '').trim() &&
      /pendiente|solicitad/i.test(String(v.estado || ''))
    ) {
      return;
    }
    const imp = Math.max(0, parseMontoSeguro(v.importe ?? v.total, 0));

    if (esNotaDeCreditoComprobante(v)) {
      const ref = extraerFacturaAsociadaDeVenta(v);
      if (ref && facturasYaAnuladasSet.has(ref)) {
        // Evitar doble resta: la factura original ya fue excluida por estado Anulada
        return;
      }
      descuentoNotasCredito += imp;
      return;
    }

    brutoFacturas += imp;
  });

  const neto = Math.round((brutoFacturas - descuentoNotasCredito) * 100) / 100;
  return {
    brutoFacturas: Math.round(brutoFacturas * 100) / 100,
    descuentoNotasCredito: Math.round(descuentoNotasCredito * 100) / 100,
    neto: Math.max(0, neto),
    facturasYaAnuladasSet
  };
}
