/**
 * ============================================================================
 * CAPA DE SERVICIOS / API — GOOGLE APPS SCRIPT + MODO DEMO
 * ============================================================================
 * Contrato oficial con Google Apps Script:
 *
 * GET  ?action=getPortalData&cuit={cuit}&pin={pin}
 *      -> devuelve { cliente, resumen12Meses, ventas, comprasGastos, alertasArca }
 *
 * POST (JSON con { action, cuit, pin, payload }):
 *      - uploadReceipt
 *      - requestInvoice
 *      - requestVep
 *      - requestConstancia
 *
 * Compatibilidad hacia atrás garantizada:
 * - Si el Apps Script todavía responde al formato anterior (?modo=login_cliente&cuit=...&chat_id=...)
 *   o con un array de clientes, esta capa lo detecta y lo adapta automáticamente sin romper nada.
 * - También conserva soporte para links privados firmados (?cuit=...&chat_id=...&exp=...&sig=...&k=...)
 *   y para el panel Modo Contador (?modo=contador&admin_key=...).
 */

import {
  APPS_SCRIPT_URL,
  PUENTE_ARCA_URL,
  FAST_UPLOAD_URL,
  DEFAULT_FAST_UPLOAD_URL,
  FAST_ANALYZE_URL,
  DEFAULT_FAST_ANALYZE_URL,
  RECEPTOR_ARCA_URL,
  DEFAULT_RECEPTOR_ARCA_URL,
  MP_API_BASE_URL,
  DEFAULT_MP_API_BASE_URL,
  PORTAL_FACTURAS_API_BASE_URL,
  DEFAULT_PORTAL_FACTURAS_API_BASE_URL,
  CORE_API_URL,
  USE_MOCK_DATA,
  DEMO_CREDENTIALS
} from '../config.js';
import {
  aplicarEstadoCoreAPortalData,
  fetchEstadoCoreCliente
} from '../utils/coreEstadoMerge.js';
import { toArDateIso } from '../utils/arTime.js';
import {
  actualizarCajaMovimientoCore,
  actualizarUnidadCore,
  anularGastoCore,
  aplicarDocumentosCoreAPortalData,
  aplicarGastosCoreAPortalData,
  aplicarPedidosCoreAPortalData,
  construirPortalDataDesdeBootstrapCore,
  crearCajaMovimientoCore,
  crearGastoCore,
  crearPedidoCore,
  crearUnidadCore,
  eliminarUnidadCore,
  fetchArchivoDocumentoCore,
  fetchBootstrapCore,
  fetchCajaCore,
  fetchConsentimientoCore,
  fetchDocumentosCore,
  fetchGastosCore,
  fetchPdfRealPedidoCore,
  fetchPedidosCore,
  fetchUnidadesCore,
  mapearCajaCoreAMovimientosCuaderno,
  mapearMedioCuadernoACore,
  mapearUnidadesCoreAPwa,
  registrarConsentimientoCoreApi,
  solicitarDocumentoCore
} from '../utils/coreOperativoClient.js';
import {
  generarClientRequestId,
  guardarBorradoresDemo,
  guardarColaArcaDemo,
  leerBorradoresDemo,
  leerColaArcaDemo
} from '../utils/borradoresColaFacturas.js';
import {
  leerHistorialArcaDemo,
  limpiarHistorialArcaDemo,
  simularImportacionArcaDemo
} from '../utils/historialArca.js';
import {
  MP_DEMO_STATE_KEY,
  crearCobrosDemoMercadoPago,
  normalizarCobroMpFrontend
} from '../utils/mercadoPagoBridge.js';
import { crearDatosDemoIniciales } from '../data/mockData.js';
import {
  esGastoComputableArt20IncK,
  esGastoPersonalArt20IncE
} from '../utils/ocrMapper.js';
import {
  DEMO_RESERVED_CREDENTIALS,
  DEMO_SIMULATED_ACTION_MESSAGE,
  activarSesionDemoSessionStorage,
  crearDatosDemoCategoriaC,
  desactivarSesionDemoSessionStorage,
  esCredencialDemoReservada,
  estaEnSesionDemoActiva,
  guardarDbDemoSessionStorage,
  leerDbDemoSessionStorage,
  simularLecturaOcrDemo
} from '../lib/demoMockData.ts';
import {
  PLANES_ACTIVOS_VALIDOS,
  cleanCUIT,
  extraerCodigoPlanRaw,
  normalizarCliente,
  normalizarCodigoPlanStrict,
  normalizarTextoSinAcentos,
  parseMontoSeguro,
  getHoyISO,
  limpiarFechasLargasEnTexto
} from '../utils/fiscalCalculations.js';
import { resolverCondicionIvaRG5616 } from '../utils/rg5616.js';
import {
  VERSION_TERMINOS_VIGENTE,
  normalizarConsentimientoBackend
} from '../utils/consentimiento.js';
import {
  leerStorageSeguro,
  guardarStorageSeguro,
  eliminarStorageSeguro,
  leerJsonSeguro,
  guardarJsonSeguro
} from '../utils/storage.js';

import { comprimirImagenParaOcr } from '../utils/imageCompressor.js';
import { normalizarRespuestaOcr } from '../utils/ocrMapper.js';
export { comprimirImagenParaOcr };

const DEMO_DB_KEY = 'gr_portal_demo_db_v2';
const APPS_SCRIPT_STORAGE_KEY = 'gr_apps_script_url';
const TITULO_SUSPENSION_CLIENTES =
  'Suspensión temporal. Comunicate con GR Estudio Impositivo Digital para regularizar tu situación.';
const MENSAJE_PLAN_NO_HABILITADO =
  'Tu cuenta está registrada, pero aún no tenés un plan del Portal de Autogestión habilitado. Escribinos por WhatsApp para activar tu Plan Esencial, Plus o Integral.';

/**
 * Valida en modo real (isDemo === false) que el contribuyente tenga un plan del Portal activo
 * (BASICO, PLUS o ELITE). Si plan / planPortal viene vacío, nulo, "SIN_PLAN" o "INACTIVO",
 * devuelve un objeto estructurado de bloqueo para impedir el acceso al panel operativo.
 */
export function detectarPlanNoHabilitado(data = null, registro = null) {
  if (data?.isDemo === true || data?._demo === true) {
    return null;
  }

  const cli = registro || data?.cliente || {};
  const planInfoSrc = cli?.planInfo || data?.planInfo || null;
  const valorRaw = extraerCodigoPlanRaw(planInfoSrc, cli, data);
  const codigoNorm = normalizarCodigoPlanStrict(valorRaw);

  const estadoCuentaRaw = String(
    planInfoSrc?.estadoCuenta ||
      cli?.estadoPlan ||
      cli?.Estado_Plan ||
      data?.estadoPlan ||
      data?.errorCode ||
      data?.codigo ||
      data?.code ||
      ''
  ).trim();
  const estadoPlanNorm = estadoCuentaRaw ? normalizarCodigoPlanStrict(estadoCuentaRaw) : '';

  const planInactivoExplicito =
    codigoNorm === 'INACTIVO' ||
    estadoPlanNorm === 'INACTIVO' ||
    estadoPlanNorm === 'SIN_PLAN' ||
    data?.planHabilitado === false ||
    cli?.planHabilitado === false ||
    planInfoSrc?.planHabilitado === false;

  const planEsActivoValido = PLANES_ACTIVOS_VALIDOS.has(codigoNorm) && !planInactivoExplicito;
  if (planEsActivoValido) {
    return null;
  }

  const estadoPlan =
    codigoNorm === 'INACTIVO' || estadoPlanNorm === 'INACTIVO' ? 'INACTIVO' : 'SIN_PLAN';

  return {
    sinPlanHabilitado: true,
    codigo: 'SIN_PLAN_HABILITADO',
    estadoPlan,
    planRaw: valorRaw || estadoPlan,
    clienteNombre: String(cli?.Cliente || cli?.nombre || data?.clienteNombre || '').trim(),
    cuit: cleanCUIT(cli?.CUIT || cli?.cuit || data?.cuit || ''),
    titulo: 'Portal de Autogestión pendiente de activación',
    mensaje: MENSAJE_PLAN_NO_HABILITADO
  };
}

/**
 * Detecta de forma centralizada si el cliente está en estado "Suspendido" o "Baja"
 * (ya sea por flag explícito `suspendido === true` o por campo `Estado` en planilla/servidor).
 */
export function detectarSuspensionAcceso(data = null, registro = null) {
  const estadoRaw = String(
    data?.estado ||
      data?.Estado ||
      data?.estadoCliente ||
      registro?.Estado ||
      registro?.estado ||
      registro?.['Estado Cliente'] ||
      registro?.['Estado_Cliente'] ||
      ''
  ).trim();

  const estadoLower = estadoRaw.toLowerCase();
  const esEstadoBloqueado =
    estadoLower === 'suspendido' ||
    estadoLower === 'baja' ||
    estadoLower === 'inactivo';
  const errCodeUp = String(data?.errorCode || data?.codigo || data?.code || '').trim().toUpperCase();
  const tieneFlagSuspendido =
    data?.suspendido === true ||
    registro?.suspendido === true ||
    errCodeUp === 'CLIENTE_SUSPENDIDO' ||
    errCodeUp === 'CUENTA_INACTIVA';

  if (!tieneFlagSuspendido && !esEstadoBloqueado) {
    return null;
  }

  const motivo = String(
    data?.motivo ||
      data?.Motivo_Estado ||
      data?.motivoEstado ||
      data?.['Motivo Estado'] ||
      registro?.Motivo_Estado ||
      registro?.motivoEstado ||
      registro?.['Motivo Estado'] ||
      registro?.motivo ||
      registro?.Motivo ||
      ''
  ).trim();

  return {
    suspendido: true,
    estado: estadoLower === 'baja' ? 'Baja' : estadoRaw || 'Suspendido',
    titulo: TITULO_SUSPENSION_CLIENTES,
    motivo
  };
}

export const FAST_UPLOAD_TIMEOUT_MS = 25000;
export const FAST_ANALYZE_TIMEOUT_MS = 15000;

export function obtenerFastUploadUrl() {
  const metaEnv = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  const envUrl = String(metaEnv.VITE_FAST_UPLOAD_URL || '').trim();
  return (
    envUrl ||
    FAST_UPLOAD_URL ||
    DEFAULT_FAST_UPLOAD_URL ||
    'https://centro-contro-lgr.vercel.app/api/portal/upload-receipt'
  ).trim();
}

export function obtenerFastAnalyzeUrl() {
  const metaEnv = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  const envUrl = String(metaEnv.VITE_FAST_ANALYZE_URL || '').trim();
  return (
    envUrl ||
    FAST_ANALYZE_URL ||
    DEFAULT_FAST_ANALYZE_URL ||
    'https://centro-contro-lgr.vercel.app/api/portal/analyze-receipt'
  ).trim();
}

export function obtenerAppsScriptUrl() {
  const metaEnv = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  const envUrl = String(metaEnv.VITE_APPS_SCRIPT_URL || '').trim();
  if (envUrl && envUrl.startsWith('https://script.google.com/')) {
    return envUrl;
  }
  const guardada = leerStorageSeguro(APPS_SCRIPT_STORAGE_KEY, '');
  return (guardada || APPS_SCRIPT_URL || '').trim();
}

export function limpiarCacheDemoResidual() {
  if (!estaEnModoDemo()) {
    eliminarStorageSeguro(DEMO_DB_KEY);
  }
}

export function guardarAppsScriptUrl(url) {
  guardarStorageSeguro(APPS_SCRIPT_STORAGE_KEY, String(url || '').trim());
}

export function estaEnModoDemo() {
  if (estaEnSesionDemoActiva()) {
    return true;
  }
  // Si el usuario configuró explícitamente una URL en runtime y USE_MOCK_DATA es false -> real.
  // Si USE_MOCK_DATA es true -> demo (salvo override guardado en localStorage para pruebas locales).
  const override = leerStorageSeguro('gr_force_real_mode', '');
  if (override === 'true' && obtenerAppsScriptUrl().startsWith('https://script.google.com/')) {
    return false;
  }
  return USE_MOCK_DATA;
}

export {
  DEMO_RESERVED_CREDENTIALS,
  DEMO_SIMULATED_ACTION_MESSAGE,
  esCredencialDemoReservada,
  estaEnSesionDemoActiva,
  activarSesionDemoSessionStorage,
  desactivarSesionDemoSessionStorage
};

function obtenerDbDemo() {
  if (estaEnSesionDemoActiva()) {
    const enSession = leerDbDemoSessionStorage();
    if (enSession && enSession.cliente) return enSession;
    const inicialCatC = crearDatosDemoCategoriaC();
    guardarDbDemoSessionStorage(inicialCatC);
    return inicialCatC;
  }
  const existente = leerJsonSeguro(DEMO_DB_KEY, null);
  if (existente && existente.cliente) return existente;
  const inicial = crearDatosDemoIniciales();
  guardarJsonSeguro(DEMO_DB_KEY, inicial);
  return inicial;
}

function guardarDbDemo(db) {
  if (estaEnSesionDemoActiva()) {
    guardarDbDemoSessionStorage(db);
    return;
  }
  guardarJsonSeguro(DEMO_DB_KEY, db);
}

export function resetearDatosDemo() {
  if (estaEnSesionDemoActiva()) {
    const inicialCatC = crearDatosDemoCategoriaC();
    guardarDbDemoSessionStorage(inicialCatC);
    return inicialCatC;
  }
  const inicial = crearDatosDemoIniciales();
  guardarJsonSeguro(DEMO_DB_KEY, inicial);
  return inicial;
}

function extraerLinksDriveDeTexto(texto = '') {
  const str = String(texto || '');
  const matchVista = str.match(/https?:\/\/drive\.google\.com\/file\/d\/([-\w]{20,})[^\s"'<>|]*/i);
  const matchDescarga = str.match(/https?:\/\/drive\.google\.com\/uc\?[^\s"'<>|]*id=([-\w]{20,})[^\s"'<>|]*/i);
  const matchGeneral = str.match(/https?:\/\/[^\s"'<>|]+/i);

  const limpiar = (u) => String(u || '').replace(/[.,;)\]]+$/, '').trim();
  const fileId = (matchVista && matchVista[1]) || (matchDescarga && matchDescarga[1]) || '';

  const urlVista = matchVista
    ? limpiar(matchVista[0])
    : fileId
      ? `https://drive.google.com/file/d/${fileId}/view?usp=sharing`
      : matchGeneral
        ? limpiar(matchGeneral[0])
        : '';

  const urlDescarga = matchDescarga
    ? limpiar(matchDescarga[0])
    : fileId
      ? `https://drive.google.com/uc?export=download&id=${fileId}`
      : urlVista;

  return { fileId, urlVista, urlDescarga };
}

/**
 * Normaliza el listado de "Solicitudes App PWA" / documentos filtrando por CUIT del cliente
 * y extrayendo automáticamente los enlaces de vista y descarga de Drive desde Observaciones.
 */
function normalizarSolicitudesDocumentos(data = {}, cuitCliente = '') {
  const bruto =
    (Array.isArray(data.solicitudesAppPwa) && data.solicitudesAppPwa) ||
    (Array.isArray(data.solicitudesPwa) && data.solicitudesPwa) ||
    (Array.isArray(data.solicitudes) && data.solicitudes) ||
    (Array.isArray(data.documentos) && data.documentos) ||
    (Array.isArray(data.solicitudesTramites) && data.solicitudesTramites) ||
    [];

  const cuitNorm = cleanCUIT(cuitCliente);

  return bruto
    .filter((row) => {
      if (!row || typeof row !== 'object') return false;
      const rowCuit = cleanCUIT(row.cuit || row.CUIT || row.Cuit || '');
      if (cuitNorm && rowCuit && rowCuit !== cuitNorm) return false;
      return true;
    })
    .map((row, idx) => {
      const observaciones = String(
        row.observaciones ||
          row.Observaciones ||
          row.observacion ||
          row.Observación ||
          row.respuesta ||
          row.Respuesta ||
          ''
      ).trim();

      const pdfUrlDirecta = String(
        row.pdfUrl ||
          row.urlPdf ||
          row.urlVista ||
          row.enlacePdf ||
          row.linkPdf ||
          row.archivoUrl ||
          row.url ||
          ''
      ).trim();

      const downloadUrlDirecta = String(
        row.urlDescarga || row.downloadUrl || ''
      ).trim();

      const linksExtraidos = extraerLinksDriveDeTexto(observaciones);
      const urlVista = pdfUrlDirecta || linksExtraidos.urlVista;
      const urlDescarga = downloadUrlDirecta || linksExtraidos.urlDescarga || urlVista;
      const pdfUrl = urlVista || urlDescarga;

      const observacionesLimpias = limpiarFechasLargasEnTexto(
        observaciones
          .replace(/https?:\/\/[^\s"'<>|]+/gi, '')
          .replace(/\b(descarga|pdf|link|enlace|archivo)\s*:?/gi, '')
          .replace(/[|]+/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, '')
          .trim()
      );

      const periodoLimpio = limpiarFechasLargasEnTexto(
        String(row.periodo || row.Período || row.Periodo || '').trim()
      );
      const impuestoLimpio = limpiarFechasLargasEnTexto(
        String(row.impuesto || row.Impuesto || row.detalle || row.Detalle || '').trim()
      );
      const detalleCrudo = String(
        row.detalle ||
          row.Detalle ||
          row.descripcion ||
          row['Descripción'] ||
          (row.impuesto ? `${row.impuesto}${periodoLimpio ? ` (${periodoLimpio})` : ''}` : '') ||
          periodoLimpio ||
          ''
      ).trim();

      return {
        id: String(row.id || row.ID || row.Id || `SOL-${idx + 1}`),
        codigoCorrelativo: String(row.codigoCorrelativo || row['Código Correlativo'] || '').trim(),
        fechaSolicitudTexto: String(row.fechaSolicitudTexto || '').trim(),
        fechaEmision: String(row.fechaEmision || row['Fecha Emisión PDF'] || '').trim(),
        cuit: cleanCUIT(row.cuit || row.CUIT || cuitNorm),
        fecha: limpiarFechasLargasEnTexto(
          String(
            row.fecha ||
              row.Fecha ||
              row.fechaSolicitud ||
              row['Fecha / Hora'] ||
              row['Fecha'] ||
              row.Timestamp ||
              ''
          ).trim()
        ),
        tipo: limpiarFechasLargasEnTexto(
          String(
            row.tipo ||
              row.Tipo ||
              row.tramite ||
              row['Tipo Trámite'] ||
              row['Tipo de Solicitud'] ||
              row['Trámite'] ||
              row.impuesto ||
              'Documento'
          ).trim()
        ),
        impuesto: impuestoLimpio,
        periodo: periodoLimpio,
        redPago: String(row.redPago || row['Red de Pago'] || row.red || '').trim(),
        detalle: limpiarFechasLargasEnTexto(detalleCrudo),
        estado: String(row.estado || row.Estado || 'Solicitado').trim(),
        observaciones: limpiarFechasLargasEnTexto(observaciones),
        observacionesLimpias,
        pdfUrl,
        urlVista,
        urlDescarga
      };
    });
}

function normalizarNovedades(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => {
      if (!item || typeof item !== 'object') return false;
      if (item.activo === false || String(item.activo || '').toLowerCase() === 'false') return false;
      if (String(item.estado || '').toLowerCase() === 'inactivo') return false;
      const titulo = String(item.titulo || item.Titulo || item['Título'] || '').trim();
      const desc = String(item.descripcion || item.Descripcion || item['Descripción'] || item.texto || '').trim();
      return Boolean(titulo || desc);
    })
    .map((item, idx) => ({
      id: String(item.id || item.ID || item.Id || `NOV-${idx + 1}`),
      etiqueta: limpiarFechasLargasEnTexto(
        String(item.etiqueta || item.Etiqueta || item.tag || item.categoria || '').trim()
      ),
      titulo: limpiarFechasLargasEnTexto(
        String(item.titulo || item.Titulo || item['Título'] || '').trim()
      ),
      descripcion: limpiarFechasLargasEnTexto(
        String(item.descripcion || item.Descripcion || item['Descripción'] || item.texto || '').trim()
      ),
      textoBoton: String(
        item.textoBoton || item.Texto_Boton || item['Texto Botón'] || item['Texto Boton'] || item.boton || ''
      ).trim(),
      enlaceUrl: String(
        item.enlaceUrl || item.Enlace_URL || item['Enlace URL'] || item.url || item.link || ''
      ).trim(),
      estilo: String(item.estilo || item.Estilo || item.tema || 'petroleo').trim().toLowerCase()
    }));
}

function derivarEstadoVepDesdeSolicitudes(solicitudes = [], cuotaFallback = 0) {
  let ultimoEnviado = null;
  let ultimoPendiente = null;

  solicitudes.forEach((doc) => {
    if (!/\bvep\b/i.test(String(doc.tipo || ''))) return;
    const estLower = String(doc.estado || '').toLowerCase();
    const linkVista = doc.urlVista || doc.pdfUrl || '';
    const linkDescarga = doc.urlDescarga || doc.pdfUrl || '';

    if (estLower.startsWith('enviad') && (linkVista || linkDescarga) && !linkVista.includes('/demo-')) {
      ultimoEnviado = {
        fecha: doc.fecha,
        impuesto: doc.impuesto || doc.detalle || 'Monotributo',
        periodo: doc.periodo || '',
        redPago: doc.redPago || 'PagoMisCuentas',
        importe: /monotributo/i.test(doc.impuesto || doc.detalle || doc.tipo) ? Number(cuotaFallback) || 0 : 0,
        estado: 'Enviado',
        urlVista: linkVista,
        urlDescarga: linkDescarga || linkVista,
        urlPdf: linkVista || linkDescarga,
        downloadUrl: linkDescarga || linkVista
      };
    } else if (estLower.includes('solicitad') || estLower.includes('pendiente') || estLower.includes('proceso')) {
      ultimoPendiente = {
        fecha: doc.fecha,
        impuesto: doc.impuesto || doc.detalle || 'Monotributo',
        periodo: doc.periodo || '',
        redPago: doc.redPago || '',
        estado: doc.estado || 'Solicitado'
      };
    }
  });

  return { ultimoEnviado, ultimoPendiente };
}

function coincidePropietarioFila(row, cuitNorm, nombreNorm, camposCuitPropios = []) {
  for (const campo of camposCuitPropios) {
    const rowCuit = cleanCUIT(row?.[campo] || '');
    if (rowCuit && cuitNorm && rowCuit !== cuitNorm) {
      return false;
    }
  }

  const rawNombreFila =
    row?.cliente ??
    row?.Cliente ??
    row?.clienteTelegram ??
    row?.['Cliente (Telegram)'] ??
    row?.nombreCliente ??
    '';
  const rowNombreNorm = normalizarTextoSinAcentos(rawNombreFila);
  if (
    rowNombreNorm &&
    nombreNorm &&
    !/^cliente\s*#\d+$/.test(nombreNorm) &&
    nombreNorm !== 'contribuyente' &&
    rowNombreNorm !== nombreNorm
  ) {
    return false;
  }

  return true;
}

/**
 * Filtra y normaliza comprobantes de ventas asegurando aislamiento estricto por CUIT/cliente
 * y descartando filas vacías de planilla. Nunca inyecta comprobantes mock cuando viene [].
 */
export function normalizarVentasCliente(rawVentas, cuitCliente = '', nombreCliente = '') {
  if (!Array.isArray(rawVentas) || rawVentas.length === 0) {
    return { items: [], rechazadosPorCliente: 0 };
  }

  const cuitNorm = cleanCUIT(cuitCliente);
  const nombreNorm = normalizarTextoSinAcentos(nombreCliente);
  const camposCuitEmisorCliente = [
    'cuit',
    'CUIT',
    'Cuit',
    'cuitCliente',
    'cuit_cliente',
    'cuitEmisor',
    'emisorCuit'
  ];

  let rechazadosPorCliente = 0;
  const items = [];

  for (const row of rawVentas) {
    if (!row || typeof row !== 'object') continue;

    if (!coincidePropietarioFila(row, cuitNorm, nombreNorm, camposCuitEmisorCliente)) {
      rechazadosPorCliente += 1;
      continue;
    }

    const importe = parseMontoSeguro(row.importe ?? row.total ?? row.monto, 0);
    const cae = String(row.cae || '').trim();
    const nro = String(row.numeroComprobante || '').trim();
    const desc = String(row.descripcion || '').trim();
    const arch = String(row.archivoUrl || row.pdfUrl || '').trim();
    const nroSignificativo =
      Boolean(nro) && !/^(s\/n|s\/d|-|sin\s*n[uú]mero)$/i.test(nro);

    // Descartar filas fantasma completamente vacías de Google Sheets
    if (importe <= 0 && !cae && !nroSignificativo && !desc && !arch) {
      continue;
    }

    items.push({
      ...row,
      categoriaGasto: String(row.categoriaGasto || row.Categoria_Gasto || '').trim(),
      importe
    });
  }

  return { items, rechazadosPorCliente };
}

/**
 * Filtra y normaliza comprobantes de compras/gastos asegurando aislamiento por CUIT/cliente
 * (sin confundir `cuitEmisor`, que en compras pertenece al proveedor).
 */
export function normalizarComprasCliente(rawCompras, cuitCliente = '', nombreCliente = '') {
  if (!Array.isArray(rawCompras) || rawCompras.length === 0) {
    return { items: [], rechazadosPorCliente: 0 };
  }

  const cuitNorm = cleanCUIT(cuitCliente);
  const nombreNorm = normalizarTextoSinAcentos(nombreCliente);
  const camposCuitCompradorCliente = [
    'cuit',
    'CUIT',
    'Cuit',
    'cuitCliente',
    'cuit_cliente',
    'cuitReceptor'
  ];

  let rechazadosPorCliente = 0;
  const items = [];

  for (const row of rawCompras) {
    if (!row || typeof row !== 'object') continue;

    // Anulación lógica (A3): excluir comprobantes marcados como ANULADO (p.ej. HON-MMYYYY revertido)
    const estadoRowNorm = normalizarTextoSinAcentos(
      String(row.estado ?? row.control ?? row.Control ?? row.estadoFiscal ?? '')
    ).toUpperCase();
    if (estadoRowNorm.includes('ANULAD')) {
      continue;
    }

    if (!coincidePropietarioFila(row, cuitNorm, nombreNorm, camposCuitCompradorCliente)) {
      rechazadosPorCliente += 1;
      continue;
    }

    const importe = parseMontoSeguro(row.importe ?? row.total ?? row.monto, 0);
    const cae = String(row.cae || '').trim();
    const proveedor = String(row.proveedor || row.entidad || '').trim();
    const obs = String(row.observacion || '').trim();
    const arch = String(row.archivoUrl || row.archivoNombre || '').trim();
    const esConciliacion = String(row.tipoOperacion || '').toUpperCase() === 'CONCILIACION';

    if (importe <= 0 && !cae && !proveedor && !obs && !arch && !esConciliacion) {
      continue;
    }

    items.push({
      ...row,
      categoriaGasto: String(row.categoriaGasto || row.Categoria_Gasto || '').trim(),
      importe
    });
  }

  return { items, rechazadosPorCliente };
}

/**
 * Normaliza cualquier respuesta del backend (nuevo contrato getPortalData o legacy array)
 */
export function normalizarRespuestaPortal(data, cuitBuscado = '', pinBuscado = '') {
  // 0. Bloqueo centralizado si la respuesta raíz o cliente indica Suspensión / Baja
  if (data && !Array.isArray(data)) {
    const suspRaiz = detectarSuspensionAcceso(data, data.cliente || null);
    if (suspRaiz) return suspRaiz;
  }

  // 1. Nuevo formato estructurado: { cliente, resumen12Meses, ventas, comprasGastos, alertasArca }
  if (data && !Array.isArray(data) && data.cliente) {
    const suspCliente = detectarSuspensionAcceso(data, data.cliente);
    if (suspCliente) return suspCliente;

    const clienteConModalidad = {
      ...data.cliente,
      Modalidad_ARCA:
        data.cliente.Modalidad_ARCA ??
        data.cliente.modalidad_arca ??
        data.cliente.modalidadArca ??
        data.Modalidad_ARCA ??
        data.modalidad_arca ??
        data.modalidadArca,
      Modo_Facturacion:
        data.cliente.Modo_Facturacion ??
        data.cliente.modoFacturacion ??
        data.Modo_Facturacion ??
        data.modoFacturacion,
      facturacionAutomatica:
        data.cliente.facturacionAutomatica ?? data.facturacionAutomatica,
      arcaModo:
        data.cliente.arcaModo ??
        data.cliente.ARCA_MODO ??
        data.arcaModo ??
        data.ARCA_MODO ??
        'COLA_ESTUDIO',
      planInfo: data.cliente.planInfo ?? data.planInfo ?? null,
      periodoActual:
        data.cliente.periodoActual ??
        data.cliente.honorariosPeriodoActual ??
        data.periodoActual ??
        '',
      honorariosPeriodoActual:
        data.cliente.honorariosPeriodoActual ??
        data.cliente.periodoActual ??
        data.periodoActual ??
        '',
      honorariosPeriodosImpagos:
        data.cliente.honorariosPeriodosImpagos ??
        data.cliente.honorariosUltimoPago?.periodosImpagos ??
        data.honorariosPeriodosImpagos ??
        [],
      planEfectivo: data.cliente.planEfectivo ?? data.planEfectivo ?? null,
      moraInfo:
        data.cliente.moraInfo ??
        data.moraInfo ??
        data.cliente.planInfo?.moraInfo ??
        data.planInfo?.moraInfo ??
        null,
      moraEstado:
        data.cliente.moraEstado ??
        data.moraEstado ??
        data.cliente.planEfectivo?.moraEstado ??
        data.planEfectivo?.moraEstado ??
        data.cliente.planInfo?.moraEstado ??
        data.planInfo?.moraEstado ??
        null,
      soloLecturaMora: Boolean(
        data.cliente.soloLecturaMora ||
          data.soloLecturaMora ||
          data.cliente.planEfectivo?.soloLecturaMora ||
          data.planEfectivo?.soloLecturaMora ||
          data.cliente.planInfo?.soloLecturaMora ||
          data.planInfo?.soloLecturaMora ||
          data.cliente.moraInfo?.soloLecturaMora ||
          data.moraInfo?.soloLecturaMora
      ),
      planConfig:
        data.cliente.planConfig ??
        data.planConfig ??
        data.cliente.planInfo?.planConfig ??
        data.planInfo?.planConfig ??
        null,
      planesComparativa:
        data.cliente.planesComparativa ??
        data.planesComparativa ??
        data.cliente.planInfo?.planesComparativa ??
        data.planInfo?.planesComparativa ??
        null,
      honorarioOrigen:
        data.cliente.honorarioOrigen ??
        data.honorarioOrigen ??
        data.cliente.planInfo?.honorarioOrigen ??
        data.planInfo?.honorarioOrigen ??
        'PLAN_MONO',
      honorarioDescripcion:
        data.cliente.honorarioDescripcion ??
        data.honorarioDescripcion ??
        data.cliente.planInfo?.honorarioDescripcion ??
        data.planInfo?.honorarioDescripcion ??
        '',
      plan:
        data.cliente.plan ??
        data.cliente.Plan ??
        data.plan ??
        data.Plan,
      planPortal:
        data.cliente.planPortal ??
        data.cliente.Plan_Portal ??
        data.cliente.plan_portal ??
        data.cliente['Plan Portal'] ??
        data.planPortal ??
        data.Plan_Portal ??
        data.plan_portal,
      Alias:
        data.cliente.Alias ??
        data.cliente.alias ??
        data.Alias ??
        data.alias,
      CBU:
        data.cliente.CBU ??
        data.cliente.cbu ??
        data.cliente.CVU ??
        data.cliente.cvu ??
        data.CBU ??
        data.cbu,
      Alias_CBU:
        data.cliente.Alias_CBU ??
        data.cliente.aliasCbu ??
        data.cliente['Alias / CBU'] ??
        data.Alias_CBU ??
        data.aliasCbu,
      condicionPrevisionalFiscal:
        data.cliente.condicionPrevisionalFiscal ??
        data.condicionPrevisionalFiscal ??
        data.cliente.Condicion_Previsional_Fiscal,
      aplicaIibbUnificado:
        data.cliente.aplicaIibbUnificado ??
        data.aplicaIibbUnificado ??
        data.cliente.Aplica_IIBB_Unificado,
      cuotaDesglose:
        data.cliente.cuotaDesglose ?? data.cuotaDesglose,
      exencionesActivas:
        data.cliente.exencionesActivas ?? data.exencionesActivas,
      aplicaLimitePrecioUnitario:
        data.cliente.aplicaLimitePrecioUnitario ?? data.aplicaLimitePrecioUnitario,
      tablaCategoriasDesglose:
        data.cliente.tablaCategoriasDesglose ?? data.tablaCategoriasDesglose,
      Punto_Venta:
        data.cliente.Punto_Venta ??
        data.cliente.puntoVenta ??
        data.cliente.Punto_Venta_WS ??
        data.puntoVenta,
      unidadesExplotacion:
        data.cliente.unidadesExplotacion ??
        data.cliente.Unidades_Explotacion ??
        data.unidadesExplotacion ??
        null,
      vepDisponible:
        data.cliente.vepDisponible !== undefined ? data.cliente.vepDisponible : data.vepDisponible,
      vepSolicitadoPendiente:
        data.cliente.vepSolicitadoPendiente !== undefined
          ? data.cliente.vepSolicitadoPendiente
          : data.vepSolicitadoPendiente,
      solicitudVepPendiente:
        data.cliente.solicitudVepPendiente !== undefined
          ? data.cliente.solicitudVepPendiente
          : data.solicitudVepPendiente,
      vepUltimoPago:
        data.cliente.vepUltimoPago !== undefined ? data.cliente.vepUltimoPago : data.vepUltimoPago,
      honorarioMensual:
        data.cliente.honorarioMensual !== undefined
          ? data.cliente.honorarioMensual
          : (data.honorarioMensual ?? data.cliente.Honorario_Mensual),
      diaVtoHonorario:
        data.cliente.diaVtoHonorario !== undefined
          ? data.cliente.diaVtoHonorario
          : (data.diaVtoHonorario ?? data.cliente.Dia_Vto_Honorario),
      estadoHonorarios:
        data.cliente.estadoHonorarios !== undefined
          ? data.cliente.estadoHonorarios
          : (data.estadoHonorarios ?? data.cliente.estadoHonorariosMes),
      honorariosUltimoPago:
        data.cliente.honorariosUltimoPago !== undefined
          ? data.cliente.honorariosUltimoPago
          : data.honorariosUltimoPago,
      constanciaDisponible:
        data.cliente.constanciaDisponible !== undefined
          ? data.cliente.constanciaDisponible
          : data.constanciaDisponible,
      constanciaSolicitadaPendiente:
        data.cliente.constanciaSolicitadaPendiente !== undefined
          ? data.cliente.constanciaSolicitadaPendiente
          : data.constanciaSolicitadaPendiente,
      solicitudConstanciaPendiente:
        data.cliente.solicitudConstanciaPendiente !== undefined
          ? data.cliente.solicitudConstanciaPendiente
          : data.solicitudConstanciaPendiente,
      documentosVigentes:
        data.cliente.documentosVigentes !== undefined
          ? data.cliente.documentosVigentes
          : data.documentosVigentes || null,
      historialVep: Array.isArray(data.cliente.historialVep)
        ? data.cliente.historialVep
        : Array.isArray(data.historialVep)
          ? data.historialVep
          : [],
      ultimaConstanciaPago:
        data.cliente.ultimaConstanciaPago !== undefined
          ? data.cliente.ultimaConstanciaPago
          : data.ultimaConstanciaPago || null,
      vencimientoPlan:
        data.cliente.vencimientoPlan !== undefined
          ? data.cliente.vencimientoPlan
          : data.vencimientoPlan,
      Medio_Pago_Mono:
        data.cliente.Medio_Pago_Mono ??
        data.cliente.medioPagoMono ??
        data.Medio_Pago_Mono ??
        data.medioPagoMono ??
        'VEP',
      medioPagoMono:
        data.cliente.medioPagoMono ??
        data.cliente.Medio_Pago_Mono ??
        data.medioPagoMono ??
        data.Medio_Pago_Mono ??
        'VEP',
      Debito_Rechazado_Mes:
        data.cliente.Debito_Rechazado_Mes ??
        data.cliente.debitoRechazadoMes ??
        data.Debito_Rechazado_Mes ??
        data.debitoRechazadoMes ??
        false,
      debitoRechazadoMes:
        data.cliente.debitoRechazadoMes ??
        data.cliente.Debito_Rechazado_Mes ??
        data.debitoRechazadoMes ??
        data.Debito_Rechazado_Mes ??
        false
    };
    const cli = normalizarCliente(clienteConModalidad);
    const cuitBuscadoNorm = cleanCUIT(cuitBuscado);
    const cuitClienteNorm = cleanCUIT(cli.CUIT);
    if (!/^\d{11}$/.test(cuitClienteNorm)) {
      return null;
    }
    if (/^\d{11}$/.test(cuitBuscadoNorm) && cuitClienteNorm !== cuitBuscadoNorm) {
      return null;
    }

    const ventasNorm = normalizarVentasCliente(data.ventas, cuitClienteNorm, cli.Cliente);
    const comprasNorm = normalizarComprasCliente(data.comprasGastos, cuitClienteNorm, cli.Cliente);

    const resumen =
      data.resumen12Meses && typeof data.resumen12Meses === 'object'
        ? { ...data.resumen12Meses }
        : {
            ventasAcumuladas: cli.Total_Ventas_Facturadas,
            comprasGastosAcumulados: cli.Total_Compras_Gastos,
            ultimaActualizacion: new Date().toLocaleTimeString('es-AR', {
              hour: '2-digit',
              minute: '2-digit'
            })
          };

    if (resumen.ventasAcumuladas !== undefined && cli.Total_Ventas_Facturadas === 0) {
      cli.Total_Ventas_Facturadas = parseMontoSeguro(resumen.ventasAcumuladas, 0);
    }
    if (resumen.comprasGastosAcumulados !== undefined && cli.Total_Compras_Gastos === 0) {
      cli.Total_Compras_Gastos = parseMontoSeguro(resumen.comprasGastosAcumulados, 0);
    }
    if (resumen.gastosPersonalesAcumulados !== undefined && cli.Total_Gastos_Personales === 0) {
      cli.Total_Gastos_Personales = parseMontoSeguro(resumen.gastosPersonalesAcumulados, 0);
    }

    // Si la respuesta filtró comprobantes ajenos y el cliente quedó con 0 comprobantes propios,
    // evitar arrastrar acumulados contaminados de otro CUIT.
    if (ventasNorm.rechazadosPorCliente > 0 && ventasNorm.items.length === 0) {
      cli.Total_Ventas_Facturadas = 0;
      resumen.ventasAcumuladas = 0;
    }
    if (comprasNorm.rechazadosPorCliente > 0 && comprasNorm.items.length === 0) {
      cli.Total_Compras_Gastos = 0;
      resumen.comprasGastosAcumulados = 0;
    }

    const solicitudesNorm = normalizarSolicitudesDocumentos(data, cli.CUIT || cuitBuscado);

    // Respaldo inteligente: si el backend todavía no pobló vepDisponible / vepSolicitadoPendiente, derivarlo de Solicitudes App PWA
    const vepTieneLinkReal = Boolean(
      cli.vepDisponible &&
        (cli.vepDisponible.urlDescarga ||
          cli.vepDisponible.downloadUrl ||
          cli.vepDisponible.urlVista ||
          cli.vepDisponible.urlPdf)
    );
    const derivado = derivarEstadoVepDesdeSolicitudes(solicitudesNorm, cli.Importe_Cuota);
    if (!vepTieneLinkReal) {
      cli.vepDisponible = derivado.ultimoEnviado || null;
    }
    if (!cli.vepSolicitadoPendiente && derivado.ultimoPendiente) {
      cli.vepSolicitadoPendiente = true;
      cli.solicitudVepPendiente = derivado.ultimoPendiente;
    }

    // Respaldo inteligente para documentosVigentes (F. 184/F y F. 152/F. 1520) si el backend aún no los pobló
    if (!cli.documentosVigentes || typeof cli.documentosVigentes !== 'object') {
      const f184Hit = solicitudesNorm.find(
        (s) =>
          (String(s.tipoDocumento || '').toUpperCase() === 'F184' || /184/.test(String(s.tipo || ''))) &&
          String(s.urlPdf || s.pdfUrl || '').startsWith('http')
      );
      const f152Hit = solicitudesNorm.find(
        (s) =>
          (String(s.tipoDocumento || '').toUpperCase() === 'F152' || /152|credencial/i.test(String(s.tipo || ''))) &&
          String(s.urlPdf || s.pdfUrl || '').startsWith('http')
      );
      cli.documentosVigentes = {
        constanciaInscripcion: cli.constanciaDisponible || null,
        f184: f184Hit
          ? {
              vigente: true,
              fileId: f184Hit.fileId || '',
              url: f184Hit.urlPdf || f184Hit.pdfUrl,
              urlPdf: f184Hit.urlPdf || f184Hit.pdfUrl,
              downloadUrl: f184Hit.urlDescarga || f184Hit.urlPdf || f184Hit.pdfUrl,
              fechaActualizacion: f184Hit.fechaEmision || f184Hit.fechaSolicitudTexto || '',
              motivo: f184Hit.motivoActualizacion || 'Alta',
              codigoCorrelativo: f184Hit.codigoCorrelativo || '',
              solicitudPendiente: false
            }
          : {
              vigente: false,
              fileId: '',
              url: '',
              urlPdf: '',
              downloadUrl: '',
              fechaActualizacion: '',
              motivo: '',
              solicitudPendiente: false
            },
        f152: f152Hit
          ? {
              vigente: true,
              fileId: f152Hit.fileId || '',
              url: f152Hit.urlPdf || f152Hit.pdfUrl,
              urlPdf: f152Hit.urlPdf || f152Hit.pdfUrl,
              downloadUrl: f152Hit.urlDescarga || f152Hit.urlPdf || f152Hit.pdfUrl,
              fechaActualizacion: f152Hit.fechaEmision || f152Hit.fechaSolicitudTexto || '',
              tipoCredencial: String(f152Hit.tipoCredencial || '').includes('1520') ? 'F1520' : 'F152',
              cur: String(f152Hit.cur || '').replace(/\D/g, ''),
              codigoCorrelativo: f152Hit.codigoCorrelativo || '',
              solicitudPendiente: false
            }
          : {
              vigente: false,
              fileId: '',
              url: '',
              urlPdf: '',
              downloadUrl: '',
              fechaActualizacion: '',
              tipoCredencial: 'F152',
              cur: '',
              solicitudPendiente: false
            }
      };
    }

    const consentimientoNorm = normalizarConsentimientoBackend(
      data.consentimiento || data.cliente?.consentimiento || null
    );

    const alertasNorm = Array.isArray(data.alertasArca)
      ? data.alertasArca.filter((a) => {
          if (!a || typeof a !== 'object') return false;
          const aCuit = cleanCUIT(a.cuit || a.CUIT || '');
          return !aCuit || aCuit === cuitClienteNorm;
        })
      : [];

    return {
      cliente: cli,
      planInfo: cli.planInfo || null,
      planEfectivo: cli.planEfectivo || data.planEfectivo || null,
      moraInfo: cli.moraInfo || data.moraInfo || cli.planInfo?.moraInfo || null,
      moraEstado:
        cli.moraEstado ||
        data.moraEstado ||
        cli.planInfo?.moraEstado ||
        cli.planEfectivo?.moraEstado ||
        'AL_DIA',
      soloLecturaMora: Boolean(
        cli.soloLecturaMora ||
          data.soloLecturaMora ||
          cli.planInfo?.soloLecturaMora ||
          cli.planEfectivo?.soloLecturaMora
      ),
      planConfig: cli.planConfig || null,
      planesComparativa: cli.planesComparativa || null,
      medioPagoMono: cli.medioPagoMono,
      debitoRechazadoMes: cli.debitoRechazadoMes,
      consentimiento: consentimientoNorm,
      resumen12Meses: resumen,
      ventas: ventasNorm.items,
      comprasGastos: comprasNorm.items,
      alertasArca: alertasNorm,
      solicitudesTramites: solicitudesNorm,
      documentosVigentes: cli.documentosVigentes,
      historialVep: cli.historialVep || [],
      ultimaConstanciaPago: cli.ultimaConstanciaPago || null,
      novedades: normalizarNovedades(data.novedades || data.banners)
    };
  }

  // 2. Formato legacy del portal original: array de clientes desde Google Sheets
  if (Array.isArray(data) && data.length > 0) {
    const limpios = data
      .filter((r) => r && (r.Cliente || r['Cliente (Telegram)'] || r.CUIT || r.Chat_ID || r['Chat ID']))
      .map((r, idx) => normalizarCliente(r, idx));

    if (limpios.length === 0) return null;

    const cuitNorm = cleanCUIT(cuitBuscado);
    const pinNorm = String(pinBuscado || '').trim().toLowerCase();

    // Seguridad estricta: exigir CUIT de 11 dígitos, PIN no vacío y coincidencia exacta de ambos
    if (!/^\d{11}$/.test(cuitNorm) || !pinNorm) {
      return null;
    }

    const encontrado = limpios.find((c) => {
      const matchCuit = cleanCUIT(c.CUIT) === cuitNorm;
      const chatIdNorm = String(c.Chat_ID || '').trim().toLowerCase();
      const pinCliNorm = String(c.PIN || '').trim().toLowerCase();
      const matchPin =
        (chatIdNorm && chatIdNorm !== 's/d' && chatIdNorm === pinNorm) ||
        (pinCliNorm && pinCliNorm !== 's/d' && pinCliNorm === pinNorm);
      return matchCuit && matchPin;
    });

    if (!encontrado) {
      return null;
    }

    const suspLegacy = detectarSuspensionAcceso(null, encontrado);
    if (suspLegacy) {
      return suspLegacy;
    }

    return {
      cliente: encontrado,
      consentimiento: normalizarConsentimientoBackend(encontrado.consentimiento || null),
      resumen12Meses: {
        ventasAcumuladas: encontrado.Total_Ventas_Facturadas,
        comprasGastosAcumulados: encontrado.Total_Compras_Gastos,
        ultimaActualizacion: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
      },
      ventas: [],
      comprasGastos: [],
      alertasArca: [],
      solicitudesTramites: [],
      novedades: [],
      _legacyClientes: limpios
    };
  }

  return null;
}

/**
 * GET ?action=getPortalData&cuit={cuit}&pin={pin}
 * (Con respaldo automático para el Apps Script original durante la transición)
 */
export async function getPortalData({ cuit, pin, urlParams = null, urlManual = null, consentimiento = null }) {
  const cuitLimpio = cleanCUIT(cuit);
  const pinLimpio = String(pin || '').trim();
  const esLinkFirmado = Boolean(urlParams?.sigParam && urlParams?.chatIdParam && urlParams?.expParam);

  // Validación estricta antes de consultar el backend o modo demo:
  // NUNCA permitir CUIT distinto de 11 dígitos numéricos ni PIN vacío o solo espacios.
  if (!esLinkFirmado) {
    if (!/^\d{11}$/.test(cuitLimpio)) {
      throw new Error('Ingresá un CUIT válido de exactamente 11 dígitos numéricos.');
    }
    if (!pinLimpio) {
      throw new Error('Ingresá tu PIN o clave de acceso. No puede estar vacío.');
    }
  } else {
    const cuitLink = cleanCUIT(urlParams.cuitParam || cuitLimpio);
    const pinLink = String(urlParams.chatIdParam || '').trim();
    if (!/^\d{11}$/.test(cuitLink) || !pinLink) {
      throw new Error('El enlace privado no contiene un CUIT y PIN válidos.');
    }
  }

  if (esLinkFirmado && !USE_MOCK_DATA) {
    desactivarSesionDemoSessionStorage();
  }

  const esCredDemoReservada = !esLinkFirmado && esCredencialDemoReservada(cuitLimpio, pinLimpio);
  const forzarRealRuntime =
    leerStorageSeguro('gr_force_real_mode', '') === 'true' &&
    obtenerAppsScriptUrl().startsWith('https://script.google.com/');
  const mockGlobalActivo = Boolean(USE_MOCK_DATA && !forzarRealRuntime);

  // Nunca permitir que un flag residual de Modo Demo en sessionStorage intercepte un login real.
  if (!esCredDemoReservada && !mockGlobalActivo) {
    desactivarSesionDemoSessionStorage();
    limpiarCacheDemoResidual();
  }

  // MODO DEMO (por usuario demo reservado 20000000000/0000 en sessionStorage o USE_MOCK_DATA)
  if (esCredDemoReservada || mockGlobalActivo) {
    await esperar(240);
    if (esCredDemoReservada) {
      activarSesionDemoSessionStorage();
    }
    const db = obtenerDbDemo();

    const esDemoValido =
      esCredDemoReservada ||
      (cuitLimpio === DEMO_RESERVED_CREDENTIALS.cuit && pinLimpio === DEMO_RESERVED_CREDENTIALS.pin);

    if (!esDemoValido) {
      throw new Error(
        `Credenciales inválidas. En modo demo ingresá CUIT ${DEMO_RESERVED_CREDENTIALS.cuitFormateado} y PIN ${DEMO_RESERVED_CREDENTIALS.pin}.`
      );
    }

    const clienteDemoNorm = normalizarCliente(db.cliente);
    const suspDemo = detectarSuspensionAcceso(db, clienteDemoNorm);
    if (suspDemo) return suspDemo;

    return {
      ...db,
      cliente: clienteDemoNorm,
      consentimiento: normalizarConsentimientoBackend(db.consentimiento || null),
      solicitudesTramites: normalizarSolicitudesDocumentos(db, db.cliente?.CUIT || cuitLimpio),
      novedades: normalizarNovedades(db.novedades),
      isDemo: true,
      _demo: true
    };
  }

  // MODO PRODUCCIÓN — Bootstrap unificado 100% GR Estudio Core (Supabase SSOT, cero GAS en login/refresh)
  limpiarCacheDemoResidual();
  const cuitEfectivo = esLinkFirmado ? cleanCUIT(urlParams.cuitParam || cuitLimpio) : cuitLimpio;
  const pinEfectivo = esLinkFirmado ? String(urlParams.chatIdParam || '').trim() : pinLimpio;

  if (CORE_API_URL) {
    const bootRes = await fetchBootstrapCore({
      cuit: cuitEfectivo,
      pin: pinEfectivo,
      coreApiUrl: CORE_API_URL
    });

    if (bootRes?.ok && bootRes.data) {
      if (bootRes.data.estado?.cliente?.acceso_pwa_suspendido) {
        return {
          suspendido: true,
          estado: 'Suspendido',
          titulo: TITULO_SUSPENSION_CLIENTES,
          motivo: '',
          cuit: cuitEfectivo
        };
      }
      const portalCore = construirPortalDataDesdeBootstrapCore(bootRes.data);
      if (portalCore) {
        const bloqueoPlanCore = detectarPlanNoHabilitado(portalCore, portalCore.cliente);
        if (bloqueoPlanCore) return bloqueoPlanCore;
        return portalCore;
      }
    }

    // Fail-closed: ante rechazo de credenciales, cuenta suspendida o rate-limit en Core,
    // jamás degradar a Google Apps Script.
    if (bootRes && (bootRes.status === 401 || bootRes.status === 403 || bootRes.status === 429)) {
      if (String(bootRes.errorCode || '').toUpperCase() === 'CUENTA_SUSPENDIDA') {
        return {
          suspendido: true,
          estado: 'Suspendido',
          titulo: TITULO_SUSPENSION_CLIENTES,
          motivo: bootRes.error || '',
          cuit: cuitEfectivo
        };
      }
      throw new Error(
        bootRes.error ||
          'No encontramos un contribuyente donde coincidan ese CUIT y PIN de acceso. Verificá tus datos con el estudio.'
      );
    }
  }

  // Fallback transicional legacy (solo si Core no está configurado o respondió 5xx/offline)
  const urlBase = (urlManual || obtenerAppsScriptUrl()).trim();
  if (!urlBase || !urlBase.startsWith('https://script.google.com/')) {
    throw new Error('No pudimos conectar con GR Estudio Core. Verificá tu conexión e intentá nuevamente.');
  }

  const sep = urlBase.includes('?') ? '&' : '?';

  // Caso A: Link privado firmado desde Telegram (?cuit=...&chat_id=...&exp=...&sig=...)
  if (urlParams?.sigParam && urlParams?.chatIdParam && urlParams?.expParam) {
    const cuitObj = urlParams.cuitParam || cuitLimpio;
    const pinObj = urlParams.chatIdParam;
    const qFirmado = new URLSearchParams({
      action: 'getPortalData',
      cuit: cuitObj,
      pin: pinObj,
      chat_id: pinObj,
      exp: urlParams.expParam,
      sig: urlParams.sigParam
    });
    const [res, coreRes, pedCoreRes, gasCoreRes, cajaCoreRes, unidCoreRes, docsCoreRes] = await Promise.all([
      fetch(`${urlBase}${sep}${qFirmado.toString()}`, {
        redirect: 'follow',
        cache: 'no-store'
      }),
      fetchEstadoCoreCliente({ cuit: cuitObj, pin: pinObj, coreApiUrl: CORE_API_URL }),
      fetchPedidosCore({ cuit: cuitObj, pin: pinObj, coreApiUrl: CORE_API_URL }),
      fetchGastosCore({ cuit: cuitObj, pin: pinObj, coreApiUrl: CORE_API_URL }),
      fetchCajaCore({ cuit: cuitObj, pin: pinObj, coreApiUrl: CORE_API_URL }),
      fetchUnidadesCore({ cuit: cuitObj, pin: pinObj, coreApiUrl: CORE_API_URL }),
      fetchDocumentosCore({ cuit: cuitObj, pin: pinObj, coreApiUrl: CORE_API_URL })
    ]);
    const json = await res.json();
    if (coreRes?.ok && coreRes.data?.cliente?.acceso_pwa_suspendido) {
      return {
        suspendido: true,
        estado: 'Suspendido',
        titulo: TITULO_SUSPENSION_CLIENTES,
        motivo: '',
        cuit: cleanCUIT(cuitObj)
      };
    }
    const suspFirmado = detectarSuspensionAcceso(json, json?.cliente || null);
    if (suspFirmado) return suspFirmado;
    const normalizado = normalizarRespuestaPortal(json, urlParams.cuitParam, urlParams.chatIdParam);
    if (normalizado) {
      let fusionado = coreRes?.ok
        ? aplicarEstadoCoreAPortalData(normalizado, coreRes.data)
        : normalizado;
      if (pedCoreRes?.ok && Array.isArray(pedCoreRes.data?.pedidos)) {
        fusionado = aplicarPedidosCoreAPortalData(fusionado, pedCoreRes.data.pedidos);
      }
      if (gasCoreRes?.ok && Array.isArray(gasCoreRes.data?.gastos)) {
        fusionado = aplicarGastosCoreAPortalData(fusionado, gasCoreRes.data);
      }
      if (cajaCoreRes?.ok && Array.isArray(cajaCoreRes.data?.movimientos)) {
        fusionado = {
          ...fusionado,
          cajaCoreMovimientos: mapearCajaCoreAMovimientosCuaderno(cajaCoreRes.data.movimientos),
          cajaCoreResumen: cajaCoreRes.data.resumen || null
        };
      }
      if (unidCoreRes?.ok && Array.isArray(unidCoreRes.data?.unidades)) {
        fusionado = {
          ...fusionado,
          unidadesCore: mapearUnidadesCoreAPwa(unidCoreRes.data.unidades),
          unidadesCoreMeta: {
            usadas: unidCoreRes.data.usadas,
            maxUnidades: unidCoreRes.data.max_unidades,
            puedeAgregar: unidCoreRes.data.puede_agregar,
            planSugerido: unidCoreRes.data.plan_sugerido
          }
        };
      }
      if (docsCoreRes?.ok && docsCoreRes.data) {
        fusionado = aplicarDocumentosCoreAPortalData(fusionado, docsCoreRes.data);
      }
      fusionado._pendienteValidacionCore = false;
      const bloqueoPlanFirmado = detectarPlanNoHabilitado(fusionado, fusionado.cliente);
      if (bloqueoPlanFirmado) return bloqueoPlanFirmado;
      return fusionado;
    }
    throw new Error(json?.error || 'El enlace privado expiró o no es válido.');
  }

  // Caso B: Contrato nuevo + parámetros de transición (cuit, pin y chat_id)
  // Importante: NO enviar privacy_accepted por GET para evitar auto-aceptación legacy;
  // la aceptación oficial v2.1 se registra exclusivamente vía POST action='registrarConsentimiento'.
  const qNuevo = new URLSearchParams({
    action: 'getPortalData',
    modo: 'login_cliente',
    cuit: cuitLimpio,
    pin: pinLimpio,
    chat_id: pinLimpio
  });

  const [res, coreRes, pedCoreRes, gasCoreRes, cajaCoreRes, unidCoreRes, docsCoreRes] = await Promise.all([
    fetch(`${urlBase}${sep}${qNuevo.toString()}`, {
      redirect: 'follow',
      cache: 'no-store'
    }),
    fetchEstadoCoreCliente({ cuit: cuitLimpio, pin: pinLimpio, coreApiUrl: CORE_API_URL }),
    fetchPedidosCore({ cuit: cuitLimpio, pin: pinLimpio, coreApiUrl: CORE_API_URL }),
    fetchGastosCore({ cuit: cuitLimpio, pin: pinLimpio, coreApiUrl: CORE_API_URL }),
    fetchCajaCore({ cuit: cuitLimpio, pin: pinLimpio, coreApiUrl: CORE_API_URL }),
    fetchUnidadesCore({ cuit: cuitLimpio, pin: pinLimpio, coreApiUrl: CORE_API_URL }),
    fetchDocumentosCore({ cuit: cuitLimpio, pin: pinLimpio, coreApiUrl: CORE_API_URL })
  ]);
  const data = await res.json();

  if (coreRes?.ok && coreRes.data?.cliente?.acceso_pwa_suspendido) {
    return {
      suspendido: true,
      estado: 'Suspendido',
      titulo: TITULO_SUSPENSION_CLIENTES,
      motivo: '',
      cuit: cuitLimpio
    };
  }

  // Verificar suspensión/baja ANTES de evaluar errores genéricos
  const suspServidor = detectarSuspensionAcceso(data, data?.cliente || null);
  if (suspServidor) return suspServidor;

  // Si el backend devuelve explícitamente CUENTA_INACTIVA o SIN_PLAN (incluso con ok: false / error)
  const codigoErrBackend = normalizarCodigoPlanStrict(
    data?.errorCode || data?.codigo || data?.code || ''
  );
  if (
    (!coreRes?.ok || coreRes.data?.cliente?.plan_codigo === 'SIN_PLAN') &&
    (codigoErrBackend === 'INACTIVO' || codigoErrBackend === 'SIN_PLAN')
  ) {
    const bloqueoErr = detectarPlanNoHabilitado(data, data?.cliente || { CUIT: cuitLimpio });
    if (bloqueoErr) return bloqueoErr;
  }

  if (data && data.error) {
    throw new Error(data.error);
  }

  const normalizado = normalizarRespuestaPortal(data, cuitLimpio, pinLimpio);
  if (normalizado) {
    let fusionado = coreRes?.ok
      ? aplicarEstadoCoreAPortalData(normalizado, coreRes.data)
      : normalizado;
    if (pedCoreRes?.ok && Array.isArray(pedCoreRes.data?.pedidos)) {
      fusionado = aplicarPedidosCoreAPortalData(fusionado, pedCoreRes.data.pedidos);
    }
    if (gasCoreRes?.ok && Array.isArray(gasCoreRes.data?.gastos)) {
      fusionado = aplicarGastosCoreAPortalData(fusionado, gasCoreRes.data);
    }
    if (cajaCoreRes?.ok && Array.isArray(cajaCoreRes.data?.movimientos)) {
      fusionado = {
        ...fusionado,
        cajaCoreMovimientos: mapearCajaCoreAMovimientosCuaderno(cajaCoreRes.data.movimientos),
        cajaCoreResumen: cajaCoreRes.data.resumen || null
      };
    }
    if (unidCoreRes?.ok && Array.isArray(unidCoreRes.data?.unidades)) {
      fusionado = {
        ...fusionado,
        unidadesCore: mapearUnidadesCoreAPwa(unidCoreRes.data.unidades),
        unidadesCoreMeta: {
          usadas: unidCoreRes.data.usadas,
          maxUnidades: unidCoreRes.data.max_unidades,
          puedeAgregar: unidCoreRes.data.puede_agregar,
          planSugerido: unidCoreRes.data.plan_sugerido
        }
      };
    }
    if (docsCoreRes?.ok && docsCoreRes.data) {
      fusionado = aplicarDocumentosCoreAPortalData(fusionado, docsCoreRes.data);
    }
    fusionado._pendienteValidacionCore = false;
    const bloqueoPlan = detectarPlanNoHabilitado(fusionado, fusionado.cliente);
    if (bloqueoPlan) return bloqueoPlan;
    return fusionado;
  }

  throw new Error('No encontramos un contribuyente donde coincidan ese CUIT y PIN de acceso. Verificá tus datos con el estudio.');
}

export async function obtenerEstadoCoreCliente({ cuit, pin, token = '' }) {
  if (estaEnModoDemo()) {
    return { ok: false, skipped: true, demo: true };
  }
  return fetchEstadoCoreCliente({ cuit, pin, token, coreApiUrl: CORE_API_URL });
}

export {
  actualizarCajaMovimientoCore,
  anularGastoCore,
  construirPortalDataDesdeBootstrapCore,
  crearCajaMovimientoCore,
  crearGastoCore,
  crearPedidoCore,
  fetchBootstrapCore,
  fetchCajaCore,
  fetchConsentimientoCore,
  fetchGastosCore,
  fetchPdfRealPedidoCore,
  fetchPedidosCore,
  mapearCajaCoreAMovimientosCuaderno,
  mapearMedioCuadernoACore
};

/**
 * Envío genérico POST al Google Apps Script:
 * Body JSON: { action, cuit, pin, payload }
 * Se envía con text/plain;charset=utf-8 para evitar bloqueo CORS preflight de Google Apps Script.
 */
async function postAppsScript(action, cuit, pin, payload, extraRoot = null, options = null) {
  if (estaEnModoDemo()) {
    await esperar(220);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const urlBase = obtenerAppsScriptUrl();
  if (!urlBase || !urlBase.startsWith('https://script.google.com/')) {
    throw new Error('Falta configurar la URL de Google Apps Script en src/config.js.');
  }

  const bodyObj = {
    action,
    cuit: cleanCUIT(cuit),
    pin: String(pin || '').trim(),
    ...(extraRoot && typeof extraRoot === 'object' ? extraRoot : {}),
    payload
  };

  const timeoutMs = Number(options?.timeoutMs) || 0;
  const externalSignal = options?.signal || null;
  const controller = timeoutMs > 0 || externalSignal ? new AbortController() : null;
  let timedOut = false;
  let timerId = null;
  const onExternalAbort = () => controller?.abort();

  if (controller) {
    if (externalSignal) {
      if (externalSignal.aborted) {
        const abortErr = new Error('Solicitud cancelada.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    if (timeoutMs > 0) {
      timerId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }
  }

  let res;
  try {
    res = await fetch(urlBase, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      ...(controller ? { signal: controller.signal } : {}),
      body: JSON.stringify(bodyObj)
    });
  } catch (errNet) {
    if (timedOut) {
      const timeoutErr = new Error(
        `La lectura demoró más de ${Math.round(timeoutMs / 1000)} segundos.`
      );
      timeoutErr.code = 'OCR_TIMEOUT';
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    }
    if (errNet?.name === 'AbortError') {
      throw errNet;
    }
    throw new Error(
      `Error de red al enviar "${action}" al servidor del estudio: ${errNet?.message || 'sin conexión o bloqueado por el navegador'}.`
    );
  } finally {
    if (timerId) clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `El servidor Apps Script devolvió HTTP ${res.status} al ejecutar "${action}".`
    );
  }

  try {
    const json = JSON.parse(text);
    const suspPost = detectarSuspensionAcceso(json, json?.cliente || null);
    if (suspPost) {
      const suspErr = new Error(suspPost.titulo);
      suspErr.code = 'CLIENTE_SUSPENDIDO';
      suspErr.suspension = suspPost;
      throw suspErr;
    }
    if (json && json.ok === false) {
      const apiErr = new Error(
        json.mensaje || json.error || 'El servidor devolvió un error al procesar la solicitud.'
      );
      apiErr.code = json.errorCode || json.codigo || json.code || '';
      apiErr.errorCode = json.errorCode || json.codigo || json.code || '';
      apiErr.recurso = json.recurso || '';
      apiErr.planActual = json.planActual || '';
      apiErr.limite = json.limite ?? null;
      apiErr.mensaje = json.mensaje || json.error || '';
      apiErr.error = json.error || json.mensaje || '';
      apiErr.fromServerOkFalse = true;
      throw apiErr;
    }
    return json;
  } catch (err) {
    if (err instanceof SyntaxError) {
      return { ok: true, raw: text };
    }
    throw err;
  }
}

/**
 * 0. Analizar foto o PDF de comprobante con IA:
 * Prioriza el endpoint rápido en Vercel (VITE_FAST_ANALYZE_URL) con timeout de 15s
 * y hace fallback automático a Google Apps Script (postAppsScript('analyzeReceipt', ...)).
 * Sin ninguna API key en el frontend.
 */
export async function analyzeReceipt({
  cuit,
  pin,
  payload,
  isDemo = false,
  fastAnalyzeTimeoutMs = FAST_ANALYZE_TIMEOUT_MS
}) {
  const signal = payload?.signal || null;
  const timeoutMs = Number(payload?.timeoutMs) > 0 ? Number(payload.timeoutMs) : 25000;

  if (estaEnModoDemo() || isDemo === true || payload?.isDemo === true) {
    await esperar(450);
    if (signal?.aborted) {
      const abortErr = new Error('Solicitud cancelada.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    const demoRes = simularLecturaOcrDemo({
      archivoNombre: payload?.archivoNombre || '',
      archivoTipo: payload?.archivoTipo || payload?.mimeType || ''
    });
    return {
      ...demoRes,
      datosNormalizados: normalizarRespuestaOcr(demoRes)
    };
  }

  if (signal?.aborted) {
    const abortErr = new Error('Solicitud cancelada.');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  const cuitLimpio = cleanCUIT(cuit);
  const pinLimpio = String(pin || '').trim();
  const t0 = Date.now();

  // Limpiar prefijo data:...;base64, y saltos de línea del Base64 antes de enviar
  const base64Limpio = String(payload?.archivoBase64 || payload?.base64 || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '')
    .trim();

  const tipoRaw = String(payload?.mimeType || payload?.archivoTipo || '').trim().toLowerCase();
  const nombreRaw = String(payload?.archivoNombre || '').trim();
  const esPdf = tipoRaw === 'application/pdf' || nombreRaw.toLowerCase().endsWith('.pdf');
  const esCsv =
    tipoRaw === 'text/csv' ||
    tipoRaw === 'application/csv' ||
    nombreRaw.toLowerCase().endsWith('.csv');
  const mimeTypeFinal = esPdf ? 'application/pdf' : esCsv ? 'text/csv' : 'image/jpeg';

  const payloadAnalyze = {
    archivoBase64: base64Limpio,
    mimeType: mimeTypeFinal,
    archivoTipo: mimeTypeFinal,
    archivoNombre:
      nombreRaw || (esPdf ? 'comprobante.pdf' : esCsv ? 'extracto.csv' : 'comprobante.jpg'),
    observacion: payload?.observacion || ''
  };

  const fastUrl = obtenerFastAnalyzeUrl();
  const fastTimeoutMs =
    Number(payload?.fastAnalyzeTimeoutMs) > 0
      ? Number(payload.fastAnalyzeTimeoutMs)
      : Number(fastAnalyzeTimeoutMs) > 0
        ? Number(fastAnalyzeTimeoutMs)
        : FAST_ANALYZE_TIMEOUT_MS;

  const fastController = new AbortController();
  let fastTimedOut = false;
  const onExternalAbort = () => fastController.abort();
  if (signal) {
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const fastTimerId = setTimeout(() => {
    fastTimedOut = true;
    fastController.abort();
  }, fastTimeoutMs);

  const fastBody = {
    action: 'analyzeReceipt',
    cuit: cuitLimpio,
    pin: pinLimpio,
    ...payloadAnalyze,
    payload: payloadAnalyze
  };

  let motivoFallback = '';

  try {
    const resFast = await fetch(fastUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      signal: fastController.signal,
      body: JSON.stringify(fastBody)
    });

    const rawText =
      typeof resFast.text === 'function'
        ? await resFast.text()
        : JSON.stringify(typeof resFast.json === 'function' ? await resFast.json() : {});

    let jsonFast = null;
    try {
      jsonFast = rawText ? JSON.parse(rawText) : null;
    } catch {
      jsonFast = null;
    }

    if (jsonFast && typeof jsonFast === 'object') {
      const suspFast = detectarSuspensionAcceso(jsonFast, jsonFast?.cliente || null);
      if (suspFast) {
        const suspErr = new Error(suspFast.titulo);
        suspErr.code = 'CLIENTE_SUSPENDIDO';
        suspErr.suspension = suspFast;
        throw suspErr;
      }
    }

    if (resFast.ok && jsonFast && typeof jsonFast === 'object' && jsonFast.ok === true) {
      const ocrDuracionMs = Math.max(0, Date.now() - t0);
      return {
        ...jsonFast,
        ok: true,
        fastAnalyze: true,
        viaOcr: 'Vercel',
        ocrDuracionMs,
        fastAnalyzeFallbackReason: '',
        datosNormalizados: normalizarRespuestaOcr(jsonFast)
      };
    }

    const codeSuffixFast = jsonFast?.errorCode ? ` ${String(jsonFast.errorCode).trim()}` : '';
    motivoFallback = !resFast.ok
      ? `HTTP ${resFast.status}${codeSuffixFast}`
      : jsonFast && typeof jsonFast === 'object'
        ? String(jsonFast.error || jsonFast.mensaje || 'Respuesta ok !== true')
        : 'Respuesta no JSON del endpoint rápido';
  } catch (errFast) {
    if (errFast?.code === 'CLIENTE_SUSPENDIDO') {
      throw errFast;
    }
    if (!fastTimedOut && signal?.aborted) {
      const abortErr = new Error('Solicitud cancelada.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    motivoFallback =
      fastTimedOut || errFast?.name === 'AbortError'
        ? `Timeout superado (${fastTimeoutMs} ms)`
        : errFast?.message || 'Error de red';
  } finally {
    clearTimeout(fastTimerId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }

  console.warn('[analyzeReceipt] Falló endpoint rápido, ejecutando fallback a Apps Script:', motivoFallback);

  try {
    const res = await postAppsScript(
      'analyzeReceipt',
      cuitLimpio,
      pinLimpio,
      payloadAnalyze,
      null,
      { timeoutMs, signal }
    );

    const ocrDuracionMs = Math.max(0, Date.now() - t0);
    if (res && res.ok === false) {
      const detalle = String(res.error || res.mensaje || res.detalle || '').trim();
      return {
        ...res,
        ok: false,
        fallbackAppsScript: true,
        viaOcr: 'Apps Script',
        ocrDuracionMs,
        fastAnalyzeFallbackReason: motivoFallback,
        error: detalle || 'El servidor no pudo leer el comprobante.'
      };
    }

    return {
      ...res,
      ok: res?.ok !== false,
      fallbackAppsScript: true,
      viaOcr: 'Apps Script',
      ocrDuracionMs,
      fastAnalyzeFallbackReason: motivoFallback,
      datosNormalizados: normalizarRespuestaOcr(res)
    };
  } catch (err) {
    if (err?.fromServerOkFalse) {
      const detalle = String(err.error || err.mensaje || err.message || '').trim();
      return {
        ok: false,
        error: detalle || 'El servidor no pudo leer el comprobante.',
        mensaje: detalle || 'El servidor no pudo leer el comprobante.',
        errorCode: err.errorCode || err.code || ''
      };
    }
    throw err;
  }
}

/**
 * 1. Subir comprobante de Compra / Gasto / Resumen (o Extracto de Conciliación)
 * Intenta primero el endpoint rápido (VITE_FAST_UPLOAD_URL) con timeout de 15s y,
 * ante error de red, timeout o respuesta no satisfactoria, ejecuta fallback automático a Bot 1 PROD.
 */
export async function uploadReceipt({
  cuit,
  pin,
  payload,
  isDemo = false,
  fastUploadTimeoutMs = FAST_UPLOAD_TIMEOUT_MS
}) {
  const percepcionIIBBNum = parseMontoSeguro(payload?.percepcionIIBB, 0);
  const percepcionIVANum = parseMontoSeguro(payload?.percepcionIVA, 0);
  const jurisdiccionIIBBFinal =
    String(payload?.jurisdiccionIIBB || '917 - Salta').trim() || '917 - Salta';
  const retencionesDetectadasFinal = Array.isArray(payload?.retencionesDetectadas)
    ? payload.retencionesDetectadas
    : [];

  if (estaEnModoDemo() || isDemo === true || payload?.isDemo === true) {
    await esperar(420);
    const db = obtenerDbDemo();
    const esConciliacion =
      payload.clasificacion === 'Resumen Bancario / Mercado Pago' ||
      String(payload.tipoOperacion || '').toUpperCase() === 'CONCILIACION';

    const nuevo = {
      id: `C-${Date.now()}`,
      clasificacion: payload.clasificacion || 'Ticket / Otro',
      tipoComprobante: payload.tipoComprobante || '',
      tipoOperacion: payload.tipoOperacion || (esConciliacion ? 'CONCILIACION' : ''),
      fecha: payload.fecha || getHoyISO(),
      periodo: (payload.fecha || getHoyISO()).slice(0, 7),
      importe: Number(payload.importe) || 0,
      proveedor: payload.proveedor || (esConciliacion ? 'Mercado Pago' : 'Pendiente de lectura'),
      cuitEmisor: payload.cuitEmisor || '',
      numeroComprobante: payload.numeroComprobante || (esConciliacion ? `EXT-${getHoyISO().slice(0, 7)}` : 'S/N'),
      cae: payload.cae || '',
      netoGravado: Number(payload.netoGravado) || 0,
      iva21: Number(payload.iva21) || 0,
      iva105: Number(payload.iva105) || 0,
      otrosTributos: Number(payload.otrosTributos) || 0,
      percepcionIIBB: percepcionIIBBNum,
      percepcionIVA: percepcionIVANum,
      jurisdiccionIIBB: jurisdiccionIIBBFinal,
      retencionesDetectadas: retencionesDetectadasFinal,
      observacion: payload.observacion || '',
      categoriaGasto: payload.categoriaGasto || payload.clasificacion || '',
      unidadExplotacion: payload.unidadExplotacion || '',
      unidadId: payload.unidadId || '',
      tipoUnidad: payload.tipoUnidad || '',
      medioCobro: payload.medioCobro || '',
      estadoFiscal: payload.estadoFiscal || 'COMPROBANTE_GASTO',
      estadoPago: payload.estadoPago || 'Pagado',
      montoCancelado:
        payload.montoCancelado !== undefined
          ? Number(payload.montoCancelado) || 0
          : Number(payload.importe) || 0,
      estado: 'En revisión',
      motivoObservacion: '',
      archivoNombre: payload.archivoNombre || 'comprobante.jpg',
      archivoTamano: Number(payload.archivoTamano) || 0,
      archivoTipo: payload.archivoTipo || 'image/jpeg',
      archivoUrl: payload.archivoPreview || '',
      confirmadoDistinto: Boolean(payload.confirmadoDistinto),
      fechaCarga: new Date().toISOString()
    };

    db.comprasGastos = [nuevo, ...(db.comprasGastos || [])];
    if (!esConciliacion && nuevo.importe > 0) {
      if (esGastoPersonalArt20IncE(nuevo)) {
        db.cliente.Total_Gastos_Personales =
          (Number(db.cliente.Total_Gastos_Personales) || 0) + nuevo.importe;
        db.resumen12Meses.gastosPersonalesAcumulados = db.cliente.Total_Gastos_Personales;
      } else if (esGastoComputableArt20IncK(nuevo)) {
        db.cliente.Total_Compras_Gastos =
          (Number(db.cliente.Total_Compras_Gastos) || 0) + nuevo.importe;
        db.resumen12Meses.comprasGastosAcumulados = db.cliente.Total_Compras_Gastos;
      }
      if (db.cliente?.planInfo?.usoActual) {
        db.cliente.planInfo.usoActual.gastosMes =
          (Number(db.cliente.planInfo.usoActual.gastosMes) || 0) + 1;
      }
    }
    guardarDbDemo(db);

    if (esConciliacion) {
      return {
        ok: true,
        demo: true,
        isDemo: true,
        item: nuevo,
        portalData: db,
        mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
        resumenConciliacion: {
          entidad: nuevo.proveedor || 'Mercado Pago',
          periodo: nuevo.periodo,
          movimientosProcesados: 34,
          conciliadosOk: 29,
          totalHaber: 2370000,
          totalDebe: 612450,
          ingresosSinFacturar: 320000,
          egresosSinComprobante: 148200
        }
      };
    }

    return {
      ok: true,
      demo: true,
      isDemo: true,
      item: nuevo,
      portalData: db,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const cuitLimpio = cleanCUIT(cuit);
  const pinLimpio = String(pin || '').trim();
  const esGastoManualCore =
    String(payload?.origenGasto || '').toUpperCase() === 'MANUAL' &&
    String(payload?.tipoOperacion || '').toUpperCase() !== 'CONCILIACION' &&
    String(payload?.tipoOperacion || '').toUpperCase() !== 'PAGO_VEP' &&
    String(payload?.tipoOperacion || '').toUpperCase() !== 'PAGO_HONORARIOS';

  if (esGastoManualCore && CORE_API_URL) {
    const tCore0 = Date.now();
    const resCoreManual = await crearGastoCore({
      cuit: cuitLimpio,
      pin: pinLimpio,
      coreApiUrl: CORE_API_URL,
      payload: {
        origen: 'MANUAL',
        fecha: payload?.fecha || getHoyISO(),
        numero_comprobante: payload?.numeroComprobante || null,
        proveedor: String(payload?.proveedor || '').trim() || 'Gasto manual',
        categoria: String(payload?.categoriaGasto || payload?.clasificacion || 'Gastos operativos').trim(),
        imputacion: payload?.clasificacion || 'GASTO_NEGOCIO',
        importe: Number(payload?.importe) || 0,
        archivo_base64: payload?.archivoBase64 || null,
        archivo_nombre: payload?.archivoNombre || null,
        archivo_mime: payload?.archivoTipo || payload?.mimeType || null,
        metadata: {
          observacion: String(payload?.observacion || '').trim(),
          medioCobro: String(payload?.medioCobro || '').trim(),
          unidadId: String(payload?.unidadId || '').trim(),
          unidadExplotacion: String(payload?.unidadExplotacion || '').trim(),
          estadoPago: String(payload?.estadoPago || 'Pagado').trim()
        }
      }
    });
    if (resCoreManual?.ok) {
      return {
        ok: true,
        fastUpload: true,
        viaGuardado: 'GR Estudio Core',
        uploadDuracionMs: Math.max(0, Date.now() - tCore0),
        item: resCoreManual.data?.gasto || null,
        mensaje: resCoreManual.data?.message || 'Gasto manual registrado en GR Estudio Core.'
      };
    }
    if (resCoreManual?.status === 400 || resCoreManual?.status === 401 || resCoreManual?.status === 403) {
      const errManual = new Error(resCoreManual.error || 'No se pudo registrar el gasto manual.');
      errManual.errorCode = resCoreManual.errorCode || 'CORE_ERROR';
      throw errManual;
    }
  }

  const estadoPagoNorm = String(payload?.estadoPago || '').trim();
  const montoCanceladoNorm =
    payload?.montoCancelado !== undefined && payload?.montoCancelado !== null
      ? Number(payload.montoCancelado) || 0
      : undefined;

  const { archivoPreview: _omitArchivoPreview, base64: _omitBase64Alt, ...payloadSinPreview } =
    payload && typeof payload === 'object' ? payload : {};

  const base64Limpio = String(payload?.archivoBase64 || payload?.base64 || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '')
    .trim();
  const mimeTypeFinal =
    String(payload?.mimeType || payload?.archivoTipo || 'image/jpeg').trim() || 'image/jpeg';

  const payloadEnvio = {
    ...payloadSinPreview,
    archivoBase64: base64Limpio,
    mimeType: mimeTypeFinal,
    archivoTipo: String(payload?.archivoTipo || mimeTypeFinal).trim() || mimeTypeFinal,
    percepcionIIBB: percepcionIIBBNum,
    percepcionIVA: percepcionIVANum,
    jurisdiccionIIBB: jurisdiccionIIBBFinal,
    retencionesDetectadas: retencionesDetectadasFinal,
    unidadExplotacion: String(payload?.unidadExplotacion || '').trim(),
    tipoUnidad: String(payload?.tipoUnidad || '').trim(),
    medioCobro: String(payload?.medioCobro || '').trim(),
    estadoFiscal: String(payload?.estadoFiscal || 'COMPROBANTE_GASTO').trim(),
    ...(payload?.categoriaGasto ? { categoriaGasto: String(payload.categoriaGasto).trim() } : {}),
    ...(payload?.periodoPago ? { periodoPago: String(payload.periodoPago).trim() } : {}),
    ...(payload?.periodo ? { periodo: String(payload.periodo).trim() } : {}),
    ...(estadoPagoNorm ? { estadoPago: estadoPagoNorm } : {}),
    ...(montoCanceladoNorm !== undefined ? { montoCancelado: montoCanceladoNorm } : {})
  };

  const extraRoot = {
    percepcionIIBB: percepcionIIBBNum,
    percepcionIVA: percepcionIVANum,
    jurisdiccionIIBB: jurisdiccionIIBBFinal,
    unidadExplotacion: String(payload?.unidadExplotacion || '').trim(),
    tipoUnidad: String(payload?.tipoUnidad || '').trim(),
    medioCobro: String(payload?.medioCobro || '').trim(),
    estadoFiscal: String(payload?.estadoFiscal || 'COMPROBANTE_GASTO').trim(),
    ...(payload?.categoriaGasto ? { categoriaGasto: String(payload.categoriaGasto).trim() } : {}),
    ...(payload?.clasificacion ? { clasificacion: String(payload.clasificacion).trim() } : {}),
    ...(estadoPagoNorm ? { estadoPago: estadoPagoNorm } : {}),
    ...(montoCanceladoNorm !== undefined ? { montoCancelado: montoCanceladoNorm } : {})
  };

  const t0 = Date.now();
  const fastUrl = obtenerFastUploadUrl();
  const timeoutMs = Number(fastUploadTimeoutMs) > 0 ? Number(fastUploadTimeoutMs) : FAST_UPLOAD_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const fastBody = {
    action: 'uploadReceipt',
    cuit: cuitLimpio,
    pin: pinLimpio,
    ...payloadEnvio,
    payload: payloadEnvio
  };

  let motivoFallback = '';

  try {
    const res = await fetch(fastUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      signal: controller.signal,
      body: JSON.stringify(fastBody)
    });

    const rawText =
      typeof res.text === 'function'
        ? await res.text()
        : JSON.stringify(typeof res.json === 'function' ? await res.json() : {});

    let json = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      json = null;
    }

    if (json && typeof json === 'object') {
      const suspFast = detectarSuspensionAcceso(json, json?.cliente || null);
      if (suspFast) {
        const suspErr = new Error(suspFast.titulo);
        suspErr.code = 'CLIENTE_SUSPENDIDO';
        suspErr.suspension = suspFast;
        throw suspErr;
      }

      const codeUp = String(json.errorCode || json.codigo || json.code || '').trim().toUpperCase();
      if (codeUp === 'LIMITE_PLAN_ALCANZADO') {
        const limitErr = new Error(
          json.mensaje || json.error || 'Alcanzaste el límite mensual de carga de gastos de tu plan.'
        );
        limitErr.code = 'LIMITE_PLAN_ALCANZADO';
        limitErr.errorCode = 'LIMITE_PLAN_ALCANZADO';
        limitErr.recurso = json.recurso || '';
        limitErr.planActual = json.planActual || '';
        limitErr.limite = json.limite ?? null;
        limitErr.mensaje = json.mensaje || json.error || '';
        throw limitErr;
      }
    }

    if (res.ok && json && json.ok === true) {
      const uploadDuracionMs = Math.max(0, Date.now() - t0);
      return {
        ...json,
        ok: true,
        fastUpload: true,
        viaGuardado: '⚡ Registro rápido',
        uploadDuracionMs,
        fastUploadFallbackReason: ''
      };
    }

    const codeSuffixUpload = json?.errorCode ? ` ${String(json.errorCode).trim()}` : '';
    motivoFallback = !res.ok
      ? `HTTP ${res.status}${codeSuffixUpload}`
      : json && typeof json === 'object'
        ? String(json.error || json.mensaje || 'Respuesta ok !== true')
        : 'Respuesta no JSON del endpoint rápido';
  } catch (errFast) {
    if (errFast?.code === 'CLIENTE_SUSPENDIDO' || errFast?.errorCode === 'LIMITE_PLAN_ALCANZADO') {
      throw errFast;
    }
    motivoFallback =
      errFast?.name === 'AbortError'
        ? `Timeout superado (${timeoutMs} ms)`
        : errFast?.message || 'Error de red';
  } finally {
    clearTimeout(timeoutId);
  }

  console.warn('[uploadReceipt] Falló endpoint rápido, ejecutando fallback a Bot 1 PROD:', motivoFallback);
  const fallbackRes = await postAppsScript(
    'uploadReceipt',
    cuitLimpio,
    pinLimpio,
    payloadEnvio,
    extraRoot
  );
  const uploadDuracionMs = Math.max(0, Date.now() - t0);
  return {
    ...fallbackRes,
    fallbackAppsScript: true,
    viaGuardado: 'Respaldo Apps Script',
    uploadDuracionMs,
    fastUploadFallbackReason: motivoFallback
  };
}

/**
 * 2A. Consultar datos fiscales del receptor en Padrón ARCA (RG 5616)
 * GET https://centro-contro-lgr.vercel.app/api/portal/receptor?cuit=... (proxy autenticado server-side)
 * Nunca envía secretos de puente-arca-estudio desde el navegador.
 */
export async function consultarReceptorArca(cuitRaw, { signal, cuit, pin } = {}) {
  const cuitLimpio = cleanCUIT(cuitRaw);
  if (!/^\d{11}$/.test(cuitLimpio)) {
    return {
      ok: false,
      fallbackManual: true,
      error: 'Ingresá un CUIT de 11 dígitos para consultar el padrón.'
    };
  }

  if (estaEnModoDemo()) {
    await esperar(180);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      cuit: cuitLimpio,
      razonSocial: 'Comercio Demo del Norte S.R.L.',
      domicilio: 'Av. Belgrano 450, Salta',
      localidad: 'Salta',
      provincia: 'Salta',
      condicionIvaReceptorId: 1,
      condicionIvaDescripcion: 'IVA Responsable Inscripto',
      fallbackManual: false,
      error: ''
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 11000);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      return { ok: false, aborted: true, fallbackManual: false };
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const endpointBase = String(
    RECEPTOR_ARCA_URL || DEFAULT_RECEPTOR_ARCA_URL || `${PUENTE_ARCA_URL}/api/receptor`
  ).replace(/\/+$/, '');

  const msgFallbackAmigable =
    'No pudimos traer los datos automáticos de ARCA. Completá el nombre y la condición fiscal a mano y seguí sin problema.';

  const portalCuitHeader = cleanCUIT(cuit || '');
  const portalPinHeader = String(pin || '').trim();
  const reqHeaders = { Accept: 'application/json' };
  if (portalCuitHeader.length === 11 && portalPinHeader) {
    reqHeaders['X-Portal-Cuit'] = portalCuitHeader;
    reqHeaders['X-Portal-Pin'] = portalPinHeader;
  }

  try {
    const url = `${endpointBase}?cuit=${encodeURIComponent(cuitLimpio)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: reqHeaders,
      signal: controller.signal
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      const code = String(data?.code || data?.codigo || `HTTP_${res.status}`).trim();
      const entorno = String(data?.entorno || '').trim().toUpperCase();
      console.warn('[consultarReceptorArca] Fallback manual:', {
        cuit: cuitLimpio,
        httpStatus: res.status,
        code,
        entorno: entorno || undefined,
        motivo: String(data?.error || data?.mensaje || `HTTP ${res.status}`).slice(0, 220)
      });
      return {
        ok: false,
        cuit: cuitLimpio,
        code,
        ...(entorno ? { entorno } : {}),
        fallbackManual: true,
        error: msgFallbackAmigable
      };
    }

    const src =
      data?.receptor && typeof data.receptor === 'object'
        ? data.receptor
        : data?.datosGenerales && typeof data.datosGenerales === 'object'
          ? data.datosGenerales
          : data;

    const apellido = String(src?.apellido ?? data?.apellido ?? '').trim();
    const nombre = String(src?.nombre ?? data?.nombre ?? '').trim();
    const apellidoNombre =
      String(src?.apellidoNombre ?? data?.apellidoNombre ?? '').trim() ||
      [apellido, nombre].filter(Boolean).join(' ').trim();

    const razonSocial = String(
      src?.razonSocial ||
        src?.razon_social ||
        src?.denominacion ||
        src?.nombreCompleto ||
        data?.razonSocial ||
        data?.denominacion ||
        apellidoNombre ||
        ''
    ).trim();

    const domicilioObj = src?.domicilioFiscal || src?.domicilio || data?.domicilioFiscal || data?.domicilio;
    let domicilio = '';
    let localidad = String(src?.localidad || data?.localidad || '').trim();
    let provincia = String(src?.descripcionProvincia || src?.provincia || data?.provincia || '').trim();
    if (typeof domicilioObj === 'string') {
      domicilio = domicilioObj.trim();
    } else if (domicilioObj && typeof domicilioObj === 'object') {
      localidad = localidad || String(domicilioObj.localidad || '').trim();
      provincia =
        provincia ||
        String(domicilioObj.descripcionProvincia || domicilioObj.provincia || '').trim();
      domicilio = [
        domicilioObj.direccion,
        domicilioObj.calle,
        localidad,
        provincia
      ]
        .filter(Boolean)
        .join(', ')
        .trim();
    } else {
      domicilio = String(src?.direccion || src?.domicilio_fiscal || '').trim();
    }

    if (!provincia && domicilio) {
      const paren = domicilio.match(/\(([^()]+)\)\s*$/);
      if (paren && paren[1].trim()) {
        provincia = paren[1].trim();
      }
    }

    const idCandidato =
      src?.condicionIvaReceptorId ??
      src?.cond_iva_id ??
      src?.condicionIvaId ??
      src?.idCondicionIva ??
      data?.condicionIvaReceptorId ??
      data?.cond_iva_id ??
      null;

    const descCandidata = String(
      src?.condicionIvaTexto ||
        src?.condicionIvaDesc ||
        src?.condicionIvaDescripcion ||
        src?.condicionIva ||
        src?.condicion_iva ||
        src?.descripcionCondicionIva ||
        data?.condicionIvaTexto ||
        data?.condicionIvaDesc ||
        data?.condicionIvaDescripcion ||
        data?.condicionIva ||
        ''
    ).trim();

    const condResuelta = resolverCondicionIvaRG5616(idCandidato, descCandidata);
    const sinCondicion = !condResuelta;
    const entorno = String(data?.entorno || src?.entorno || '').trim().toUpperCase();
    const estadoClave = String(data?.estadoClave || src?.estadoClave || '').trim();

    if (sinCondicion) {
      console.warn('[consultarReceptorArca] Respuesta sin condición IVA reconocible:', {
        cuit: cuitLimpio,
        entorno: entorno || undefined,
        tieneRazonSocial: Boolean(razonSocial)
      });
    }

    return {
      ok: !sinCondicion || Boolean(razonSocial),
      cuit: cuitLimpio,
      razonSocial,
      domicilio,
      localidad,
      provincia,
      condicionIvaReceptorId: condResuelta?.id || null,
      condicionIvaDescripcion: condResuelta?.descripcion || '',
      ...(entorno ? { entorno } : {}),
      ...(estadoClave ? { estadoClave } : {}),
      fallbackManual: Boolean(sinCondicion || data?.fallbackManual || data?.modoPrueba),
      error: sinCondicion ? msgFallbackAmigable : ''
    };
  } catch (err) {
    if (err?.name === 'AbortError' && signal?.aborted) {
      return { ok: false, aborted: true, fallbackManual: false };
    }
    console.warn('[consultarReceptorArca] Error de red/timeout:', {
      cuit: cuitLimpio,
      motivo: String(err?.message || err?.name || 'error de red').slice(0, 200)
    });
    return {
      ok: false,
      fallbackManual: true,
      error: msgFallbackAmigable
    };
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * 2. Solicitar emisión de Factura C o Nota de Crédito C
 */
export async function requestInvoice({ cuit, pin, payload }) {
  if (estaEnModoDemo() || payload?.isDemo === true || esCredencialDemoReservada(cuit, pin)) {
    await esperar(380);
    const db = obtenerDbDemo();
    const cbteTipoDemo =
      Number(payload.cbteTipo) ||
      (String(payload.tipoComprobante || '').toLowerCase().includes('crédito') ? 13 : 11);
    const esNcDemo = cbteTipoDemo === 13;
    const forzarManualDemo = Boolean(payload?.forzarColaManual || payload?.forzarColaEstudio);
    const tieneVinculoMpDemo = Boolean(
      payload?.mpPaymentId ||
        (Array.isArray(payload?.mpPaymentIds) && payload.mpPaymentIds.length > 0)
    );
    const emitirAutoDemo = Boolean(
      !forzarManualDemo &&
        (payload?.arcaDirectMode || tieneVinculoMpDemo || payload?.emitirDemoConCae)
    );
    const pvDemo = Number(payload.puntoVenta) || db.cliente?.Punto_Venta || 1;
    const nroSeqDemo = String((db.ventas?.length || 0) + 1).padStart(8, '0');
    const nroDemoFmt = `${String(pvDemo).padStart(5, '0')}-${nroSeqDemo}`;
    const caeDemo = emitirAutoDemo ? `76${String(Date.now()).slice(-12)}` : '';
    const vtoCaeDemo = emitirAutoDemo
      ? toArDateIso(new Date(Date.now() + 10 * 24 * 60 * 60 * 1000))
      : '';

    const nueva = {
      id: `V-${Date.now()}`,
      tipoComprobante: payload.tipoComprobante || (esNcDemo ? 'Nota de Crédito C' : 'Factura C'),
      cbteTipo: cbteTipoDemo,
      facturaAsociada: payload.facturaAsociada || '',
      numeroComprobante: emitirAutoDemo ? nroDemoFmt : 'Pendiente de emisión',
      cae: caeDemo,
      vtoCae: vtoCaeDemo,
      fecha: payload.fecha || getHoyISO(),
      periodo: (payload.fecha || getHoyISO()).slice(0, 7),
      concepto: payload.concepto,
      fechaDesde: payload.fechaDesde || '',
      fechaHasta: payload.fechaHasta || '',
      receptorTipo: payload.receptorTipo,
      receptorDocumento: payload.receptorDocumento || '',
      receptorNombre: payload.receptorNombre || (payload.receptorTipo === 'Consumidor Final' ? 'Consumidor Final' : payload.receptorDocumento),
      receptorDomicilio: payload.receptorDomicilio || '',
      condicionIvaReceptorId:
        Number(payload.CondicionIVAReceptorId ?? payload.condicionIvaReceptorId) || 5,
      condicionIva: payload.condicionIva || payload.condicionIvaDescripcion || 'Consumidor Final',
      docTipo: payload.docTipo ?? 99,
      docNro: payload.docNro ?? 0,
      condicionVenta: payload.condicionVenta,
      medioCobro: payload.medioCobro || payload.condicionVenta || '',
      unidadExplotacion: payload.unidadExplotacion || '',
      tipoUnidad: payload.tipoUnidad || '',
      estadoFiscal: emitirAutoDemo ? 'FACTURADO_ARCA' : 'FACTURA_PEDIDA',
      puntoVenta: pvDemo,
      descripcion: payload.descripcion,
      importe: Number(payload.importe) || 0,
      estadoPago: payload.estadoPago || 'Cobrada',
      montoCancelado:
        payload.montoCancelado !== undefined
          ? Number(payload.montoCancelado) || 0
          : Number(payload.importe) || 0,
      estado: emitirAutoDemo
        ? esNcDemo
          ? 'NC EMITIDA ✅'
          : 'Emitida'
        : 'Pendiente de Emisión (Estudio)',
      motivoObservacion: payload.motivoAnulacion || '',
      archivoUrl: ''
    };

    let ventasActualizadas = [nueva, ...(db.ventas || [])];
    if (esNcDemo && emitirAutoDemo && payload.facturaAsociada) {
      ventasActualizadas = ventasActualizadas.map((v) => {
        if (v.id === nueva.id) return v;
        if (String(v.numeroComprobante || '').trim() === String(payload.facturaAsociada).trim()) {
          return { ...v, estado: 'Anulada', ncNumero: nroDemoFmt };
        }
        return v;
      });
    }
    db.ventas = ventasActualizadas;

    // Registrar en Ventas › Cobros (pendientesDemo) si es Factura con seña / pago parcial o pendiente de cobro
    if (!esNcDemo) {
      const impTotDemo = Math.round((Number(payload.importe) || 0) * 100) / 100;
      const estPagoDemo = String(payload.estadoPago || 'Cobrada').trim();
      const canceladoDemo =
        payload.montoCancelado !== undefined
          ? Math.max(0, Math.min(impTotDemo, Math.round((Number(payload.montoCancelado) || 0) * 100) / 100))
          : estPagoDemo === 'Pendiente de Cobro'
            ? 0
            : impTotDemo;
      const saldoDemo = Math.max(0, Math.round((impTotDemo - canceladoDemo) * 100) / 100);
      if (
        saldoDemo > 0.009 &&
        (estPagoDemo === 'Pago Parcial' || estPagoDemo === 'Pendiente de Cobro')
      ) {
        const listaPend = asegurarPendientesDemo(db);
        const maxFila = listaPend.reduce((m, it) => Math.max(m, Number(it.fila) || 0), 25);
        db.pendientesDemo = [
          {
            id: `PEND-DEMO-${Date.now()}`,
            origen: emitirAutoDemo ? 'MOVIMIENTO_CLIENTE' : 'PEDIDO_PENDIENTE',
            fila: maxFila + 1,
            tipoMovimiento: 'HABER',
            razonSocial: nueva.receptorNombre || 'Consumidor Final',
            cuitContraparte: nueva.receptorDocumento || '',
            tipoComp: nueva.tipoComprobante || 'Factura C',
            nroComp: emitirAutoDemo ? nroDemoFmt : `Pendiente emisión (#${maxFila + 1})`,
            fechaComp: nueva.fecha || getHoyISO(),
            importeTotal: impTotDemo,
            importeCancelado: canceladoDemo,
            saldoPendiente: saldoDemo,
            estadoPago: estPagoDemo,
            medioCobro: nueva.medioCobro || nueva.condicionVenta || '',
            linkPdf: ''
          },
          ...listaPend
        ];
      }
    }

    // REGLA FISCAL: Las Notas de Crédito C (COD. 013) NUNCA incrementan facturasMes
    if (!esNcDemo && db.cliente?.planInfo?.usoActual) {
      db.cliente.planInfo.usoActual.facturasMes =
        (Number(db.cliente.planInfo.usoActual.facturasMes) || 0) + 1;
    }
    guardarDbDemo(db);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      modo: emitirAutoDemo ? 'HOMO' : 'COLA_ESTUDIO',
      derivadoAEstudio: forzarManualDemo,
      requestId: String(payload?.requestId || '').trim(),
      cae: caeDemo,
      vtoCae: vtoCaeDemo,
      nroFormateado: emitirAutoDemo ? nroDemoFmt : '',
      ncFormateada: esNcDemo && emitirAutoDemo ? nroDemoFmt : '',
      item: nueva,
      portalData: db,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const docDigitos = String(payload.receptorDocumento || payload.docNro || '').replace(/\D/g, '');
  const docTipoFinal =
    Number(payload.docTipo) > 0
      ? Number(payload.docTipo)
      : docDigitos.length === 11
        ? 80
        : docDigitos.length >= 7 && docDigitos.length <= 8
          ? 96
          : 99;
  const docNroFinal = docTipoFinal === 99 ? 0 : Number(docDigitos || payload.docNro || 0);
  const condIvaSolicitada = Number(
    payload.CondicionIVAReceptorId ?? payload.condicionIvaReceptorId ?? payload.cond_iva_id
  );
  const condIvaIdFinal =
    Number.isInteger(condIvaSolicitada) && condIvaSolicitada > 0
      ? condIvaSolicitada
      : docTipoFinal === 80
        ? null
        : 5;
  if (docTipoFinal === 80 && !condIvaIdFinal) {
    throw new Error(
      'Falta validar CondicionIVAReceptorId (RG 5616) para el CUIT de 11 dígitos del receptor.'
    );
  }
  const condIvaTextoFinal = String(
    payload.condicionIvaTexto ||
      payload.condicionIvaDescripcion ||
      payload.condicionIva ||
      (condIvaIdFinal === 5 ? 'Consumidor Final' : '')
  ).trim();
  const cbteTipoFinal =
    Number(payload.cbteTipo) ||
    (String(payload.tipoComprobante || '').toLowerCase().includes('crédito') ? 13 : 11);

  const estadoPagoInv = String(payload.estadoPago || '').trim();
  const montoCanceladoInv =
    payload.montoCancelado !== undefined && payload.montoCancelado !== null
      ? Number(payload.montoCancelado) || 0
      : undefined;
  const unidadExplotacionInv = String(payload.unidadExplotacion || '').trim();
  const tipoUnidadInv = String(payload.tipoUnidad || '').trim();
  const medioCobroInv = String(payload.medioCobro || payload.condicionVenta || '').trim();
  const estadoFiscalInv = String(payload.estadoFiscal || 'FACTURADO_ARCA').trim();
  const requestIdInv = String(payload.requestId || '').trim();
  const forzarColaManualInv = Boolean(payload.forzarColaManual || payload.forzarColaEstudio);
  const presupuestoOrigenIdInv = String(payload.presupuestoOrigenId || '').trim();
  const presupuestoOrigenNumeroInv = String(payload.presupuestoOrigenNumero || '').trim();

  const rawCajaIds =
    payload.caja_movimiento_ids ||
    payload.cajaMovimientoIds ||
    payload.cuadernoIds ||
    payload.movimientosCajaOrigenIds ||
    payload.movimientosAgrupados;
  const cajaMovIdsInv = Array.isArray(rawCajaIds)
    ? Array.from(
        new Set(
          rawCajaIds
            .map((id) => String(id || '').trim())
            .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
        )
      )
    : [];

  // Fase 3 SSOT: Pedidos manuales (Plan B) van directo a POST /api/portal/core/pedidos
  const esPedidoManualCore = Boolean(
    forzarColaManualInv ||
      estadoFiscalInv === 'FACTURA_PEDIDA' ||
      payload.usarCorePedidos === true
  );
  if (esPedidoManualCore) {
    const unidadIdPayload = String(payload.coreUnidadId || payload.unidadId || '').trim() || null;
    const ptoVtaPayload = Number(payload.puntoVenta || payload.ptoVta || 0) || null;
    const corePedRes = await crearPedidoCore({
      cuit,
      pin,
      coreApiUrl: CORE_API_URL,
      payload: {
        origen: 'MANUAL_PLAN_B',
        tipo_comprobante: cbteTipoFinal === 13 ? 'NC_C' : 'FC_C',
        fecha: payload.fecha || getHoyISO(),
        unidad_id: unidadIdPayload,
        pto_vta: ptoVtaPayload,
        receptor_doc: docDigitos || null,
        receptor_nombre:
          payload.receptorNombre ||
          (payload.receptorTipo === 'Consumidor Final' ? 'Consumidor Final' : docDigitos || 'Consumidor Final'),
        receptor_condicion_iva: condIvaTextoFinal || 'Consumidor Final',
        concepto: payload.descripcion || payload.concepto || 'Venta / Servicio',
        importe: Number(payload.importe) || 0,
        medio_cobro: medioCobroInv || null,
        factura_asociada: payload.facturaAsociada || null,
        mp_payment_id: payload.mpPaymentId ? String(payload.mpPaymentId) : null,
        caja_movimiento_ids: cajaMovIdsInv
      }
    });

    if (corePedRes.ok && corePedRes.data?.pedido) {
      return {
        ok: true,
        modo: 'COLA_ESTUDIO',
        derivadoAEstudio: true,
        pedidoCoreId: corePedRes.data.pedido.id,
        duplicate: Boolean(corePedRes.data.duplicate),
        cajaVinculados: corePedRes.data.movimientos_vinculados ?? corePedRes.data.caja_vinculados ?? 0,
        movimientosVinculados: corePedRes.data.movimientos_vinculados ?? corePedRes.data.caja_vinculados ?? 0,
        requestId: requestIdInv,
        mensaje: corePedRes.data.message || 'Pedido enviado al estudio y registrado en GR Estudio Core.'
      };
    }
    if (corePedRes.status === 403 || corePedRes.status === 401 || corePedRes.status === 400) {
      throw new Error(corePedRes.error || 'No tenés permiso para enviar este pedido en este momento.');
    }
  }

  try {
    const gasRes = await postAppsScript(
      'requestInvoice',
      cuit,
      pin,
      {
        ...payload,
        cbteTipo: cbteTipoFinal,
        cbte_tipo: cbteTipoFinal,
        puntoVenta: Number(payload.puntoVenta) || 1,
        conceptoCodigo:
          Number(payload.conceptoCodigo) || (payload.concepto === 'Productos' ? 1 : 2),
        docTipo: docTipoFinal,
        doc_tipo: docTipoFinal,
        docNro: docNroFinal,
        doc_nro: docNroFinal,
        receptorDocumento: docNroFinal > 0 ? String(docNroFinal) : '',
        receptorNombre: String(payload.receptorNombre || '').trim(),
        CondicionIVAReceptorId: condIvaIdFinal,
        condicionIvaReceptorId: condIvaIdFinal,
        cond_iva_id: condIvaIdFinal,
        condicionIvaTexto: condIvaTextoFinal,
        condicionIva: condIvaTextoFinal,
        condicionIvaDescripcion: condIvaTextoFinal,
        unidadExplotacion: unidadExplotacionInv,
        tipoUnidad: tipoUnidadInv,
        medioCobro: medioCobroInv,
        estadoFiscal: estadoFiscalInv,
        ...(requestIdInv ? { requestId: requestIdInv } : {}),
        ...(forzarColaManualInv ? { forzarColaManual: true, forzarColaEstudio: true } : {}),
        ...(presupuestoOrigenIdInv ? { presupuestoOrigenId: presupuestoOrigenIdInv } : {}),
        ...(presupuestoOrigenNumeroInv ? { presupuestoOrigenNumero: presupuestoOrigenNumeroInv } : {}),
        ...(Array.isArray(payload.movimientosAgrupados)
          ? { movimientosAgrupados: payload.movimientosAgrupados }
          : {}),
        ...(estadoPagoInv ? { estadoPago: estadoPagoInv } : {}),
        ...(montoCanceladoInv !== undefined ? { montoCancelado: montoCanceladoInv } : {}),
        estado: 'Solicitada'
      },
      {
        unidadExplotacion: unidadExplotacionInv,
        tipoUnidad: tipoUnidadInv,
        medioCobro: medioCobroInv,
        estadoFiscal: estadoFiscalInv,
        ...(requestIdInv ? { requestId: requestIdInv } : {}),
        ...(forzarColaManualInv ? { forzarColaManual: true, forzarColaEstudio: true } : {}),
        ...(presupuestoOrigenIdInv ? { presupuestoOrigenId: presupuestoOrigenIdInv } : {}),
        ...(presupuestoOrigenNumeroInv ? { presupuestoOrigenNumero: presupuestoOrigenNumeroInv } : {}),
        ...(estadoPagoInv ? { estadoPago: estadoPagoInv } : {}),
        ...(montoCanceladoInv !== undefined ? { montoCancelado: montoCanceladoInv } : {})
      },
      { timeoutMs: forzarColaManualInv ? 25000 : 45000 }
    );
    if (gasRes?.ok && gasRes?.cae && (gasRes?.nroFormateado || gasRes?.ncFormateada)) {
      const nroRaw = String(gasRes.ncFormateada || gasRes.nroFormateado || '');
      const mNro = nroRaw.match(/(\d{1,5})-(\d{1,8})/);
      void crearPedidoCore({
        cuit,
        pin,
        coreApiUrl: CORE_API_URL,
        payload: {
          origen: 'WSFE_AUTO',
          tipo_comprobante: cbteTipoFinal === 13 ? 'NC_C' : 'FC_C',
          fecha: payload.fecha || getHoyISO(),
          unidad_id: String(payload.coreUnidadId || payload.unidadId || '').trim() || null,
          receptor_doc: docDigitos || null,
          receptor_nombre: payload.receptorNombre || 'Consumidor Final',
          receptor_condicion_iva: condIvaTextoFinal || 'Consumidor Final',
          concepto: payload.descripcion || payload.concepto || 'Venta / Servicio',
          importe: Number(payload.importe) || 0,
          medio_cobro: medioCobroInv || null,
          factura_asociada: payload.facturaAsociada || null,
          pto_vta: mNro ? Number(mNro[1]) : Number(payload.puntoVenta) || 1,
          nro_comprobante: mNro ? Number(mNro[2]) : null,
          cae: String(gasRes.cae),
          cae_vto: gasRes.vtoCae || null,
          mp_payment_id: payload.mpPaymentId ? String(payload.mpPaymentId) : null,
          caja_movimiento_ids: cajaMovIdsInv
        }
      }).catch(() => {});
    }
    return gasRes;
  } catch (err) {
    if (err && typeof err === 'object') {
      const esRedOTimeout =
        err.name === 'AbortError' ||
        err.name === 'TimeoutError' ||
        err.code === 'OCR_TIMEOUT' ||
        /error de red|failed to fetch|networkerror|timeout|demor[oó] m[aá]s|http 50[234]/i.test(
          String(err.message || '')
        );
      if (err.fromServerOkFalse) {
        err.confirmadoSinEmision = true;
      } else if (esRedOTimeout && !err.suspension) {
        err.isTimeoutOrNetworkUncertainty = true;
      }
    }
    throw err;
  }
}

/**
 * 3. Solicitar generación de nuevo VEP
 */
export async function requestVep({ cuit, pin, payload }) {
  if (estaEnModoDemo()) {
    await esperar(350);
    const db = obtenerDbDemo();
    const solicitud = {
      id: `VEP-${Date.now()}`,
      tipo: 'VEP',
      ...payload,
      fechaSolicitud: new Date().toISOString(),
      estado: 'Solicitado'
    };
    db.solicitudesTramites = [solicitud, ...(db.solicitudesTramites || [])];
    db.cliente.vepSolicitadoPendiente = true;
    db.cliente.solicitudVepPendiente = {
      fecha: getHoyISO(),
      impuesto: payload.impuesto,
      periodo: payload.periodo,
      redPago: payload.redPago,
      estado: 'Solicitado'
    };
    db.alertasArca = [
      {
        id: `AL-${Date.now()}`,
        fecha: getHoyISO(),
        origen: 'GR Estudio Impositivo Digital',
        titulo: `Solicitud de VEP recibida (${payload.impuesto})`,
        detalle: `Recibimos tu pedido de VEP para ${payload.impuesto} (Período ${payload.periodo}) por red ${payload.redPago}. Te avisaremos apenas esté disponible para descargar.`,
        prioridad: 'Normal',
        leida: false
      },
      ...(db.alertasArca || [])
    ];
    guardarDbDemo(db);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      item: solicitud,
      portalData: db,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  // Fase 4 SSOT: registrar solicitud de VEP en GR Estudio Core
  const coreVepRes = await solicitarDocumentoCore({
    cuit,
    pin,
    coreApiUrl: CORE_API_URL,
    payload: {
      tipo: 'VEP',
      periodo: payload?.periodo || null,
      impuesto_detalle: payload?.impuesto || 'Monotributo',
      red_pago: payload?.redPago || null,
      nota: payload?.nota || null
    }
  });
  if (coreVepRes.ok) {
    return {
      ok: true,
      item: coreVepRes.data?.solicitud || null,
      mensaje: coreVepRes.data?.message || 'Solicitud de VEP registrada en GR Estudio Core.'
    };
  }
  if (coreVepRes.status === 403 || coreVepRes.status === 401 || coreVepRes.status === 400) {
    throw new Error(coreVepRes.error || 'No tenés permiso para solicitar un VEP en este momento.');
  }

  return postAppsScript('requestVep', cuit, pin, payload);
}

/**
 * 4. Solicitar Constancia de Monotributo / Inscripción actualizada
 */
export async function requestConstancia({ cuit, pin, payload = {} }) {
  if (estaEnModoDemo()) {
    await esperar(320);
    const db = obtenerDbDemo();
    const solicitud = {
      id: `CONST-${Date.now()}`,
      tipo: 'Constancia',
      ...payload,
      fechaSolicitud: new Date().toISOString(),
      estado: 'Solicitada'
    };
    db.solicitudesTramites = [solicitud, ...(db.solicitudesTramites || [])];
    db.alertasArca = [
      {
        id: `AL-${Date.now()}`,
        fecha: getHoyISO(),
        origen: 'GR Estudio Impositivo Digital',
        titulo: 'Constancia actualizada solicitada',
        detalle: 'El estudio recibió tu pedido de Constancia de Monotributo / Inscripción actualizada. En breve quedará disponible en tu inicio.',
        prioridad: 'Normal',
        leida: false
      },
      ...(db.alertasArca || [])
    ];
    guardarDbDemo(db);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      item: solicitud,
      portalData: db,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  // Fase 4 SSOT: registrar solicitud de constancia en GR Estudio Core (valida plan + mora fail-closed)
  const coreConstRes = await solicitarDocumentoCore({
    cuit,
    pin,
    coreApiUrl: CORE_API_URL,
    payload: {
      tipo: payload?.tipoDocumento || payload?.tipo || 'CONSTANCIA_INSCRIPCION',
      nota: payload?.observacion || payload?.detalle || null
    }
  });
  if (coreConstRes.ok) {
    return {
      ok: true,
      item: coreConstRes.data?.solicitud || null,
      mensaje: coreConstRes.data?.message || 'Solicitud de constancia registrada en GR Estudio Core.'
    };
  }
  if (coreConstRes.status === 403 || coreConstRes.status === 401 || coreConstRes.status === 400) {
    throw new Error(coreConstRes.error || 'Tu plan actual no habilita solicitudes de constancias.');
  }

  return postAppsScript('requestConstancia', cuit, pin, payload);
}

/**
 * 4b. Solicitar actualización de documento vigente (CONSTANCIA_MT, F184 o F152)
 */
export async function solicitarActualizacionDocumento({ cuit, pin, tipoDocumento = 'F184', detalle = '' }) {
  const tipoNorm = String(tipoDocumento || 'F184').trim().toUpperCase();
  const payload = {
    tipoDocumento: tipoNorm,
    tipo: tipoNorm,
    observacion: detalle || `Solicitud de actualización de ${tipoNorm}`
  };

  if (estaEnModoDemo()) {
    await esperar(300);
    const db = obtenerDbDemo();
    const solicitud = {
      id: `${tipoNorm}-${Date.now()}`,
      tipo: tipoNorm,
      tipoDocumento: tipoNorm,
      detalle: payload.observacion,
      fechaSolicitud: new Date().toISOString(),
      estado: 'Pendiente de emisión'
    };
    db.solicitudesTramites = [solicitud, ...(db.solicitudesTramites || [])];
    if (db.documentosVigentes && tipoNorm === 'F184' && db.documentosVigentes.f184) {
      db.documentosVigentes.f184.solicitudPendiente = true;
    }
    if (db.documentosVigentes && tipoNorm === 'F152' && db.documentosVigentes.f152) {
      db.documentosVigentes.f152.solicitudPendiente = true;
    }
    guardarDbDemo(db);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      item: solicitud,
      portalData: db,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const coreDocRes = await solicitarDocumentoCore({
    cuit,
    pin,
    coreApiUrl: CORE_API_URL,
    payload: {
      tipo: tipoNorm,
      nota: payload.observacion
    }
  });
  if (coreDocRes.ok) {
    return {
      ok: true,
      item: coreDocRes.data?.solicitud || null,
      mensaje: coreDocRes.data?.message || `Solicitud de ${tipoNorm} registrada en GR Estudio Core.`
    };
  }
  if (coreDocRes.status === 403 || coreDocRes.status === 401 || coreDocRes.status === 400) {
    throw new Error(coreDocRes.error || 'Tu plan actual no habilita la solicitud de este documento.');
  }

  return postAppsScript('requestConstancia', cuit, pin, payload);
}

export async function crearUnidadExplotacionCore({ cuit, pin, payload }) {
  if (estaEnModoDemo()) {
    return { ok: true, demo: true, unidad: { id: `DEMO-U-${Date.now()}`, ...payload } };
  }
  const res = await crearUnidadCore({ cuit, pin, payload, coreApiUrl: CORE_API_URL });
  if (!res.ok) {
    const err = new Error(res.error || 'No se pudo agregar la unidad de explotación.');
    err.errorCode = res.errorCode || 'CORE_ERROR';
    err.status = res.status;
    err.planSugerido = res.data?.plan_sugerido || null;
    throw err;
  }
  return {
    ok: true,
    unidad: res.data?.unidad || null,
    unidades: mapearUnidadesCoreAPwa(res.data?.unidades || []),
    usadas: res.data?.usadas,
    maxUnidades: res.data?.max_unidades,
    mensaje: res.data?.message || 'Unidad agregada.'
  };
}

export async function actualizarUnidadExplotacionCore({ cuit, pin, payload }) {
  if (estaEnModoDemo()) {
    return { ok: true, demo: true };
  }
  const res = await actualizarUnidadCore({ cuit, pin, payload, coreApiUrl: CORE_API_URL });
  if (!res.ok) {
    const err = new Error(res.error || 'No se pudo actualizar la unidad de explotación.');
    err.errorCode = res.errorCode || 'CORE_ERROR';
    err.status = res.status;
    throw err;
  }
  return {
    ok: true,
    unidad: res.data?.unidad || null,
    unidades: mapearUnidadesCoreAPwa(res.data?.unidades || []),
    mensaje: res.data?.message || 'Unidad actualizada.'
  };
}

export async function eliminarUnidadExplotacionCore({ cuit, pin, unidadId }) {
  if (estaEnModoDemo()) {
    return { ok: true, demo: true };
  }
  const res = await eliminarUnidadCore({ cuit, pin, unidadId, coreApiUrl: CORE_API_URL });
  if (!res.ok) {
    const err = new Error(res.error || 'No se pudo eliminar la unidad de explotación.');
    err.errorCode = res.errorCode || 'CORE_ERROR';
    err.status = res.status;
    throw err;
  }
  return {
    ok: true,
    unidades: mapearUnidadesCoreAPwa(res.data?.unidades || []),
    usadas: res.data?.usadas,
    maxUnidades: res.data?.max_unidades,
    mensaje: res.data?.message || 'Unidad eliminada.'
  };
}

export async function descargarArchivoDocumentoCore({
  docId,
  cuit,
  pin,
  download = true,
  fallbackFilename = ''
}) {
  return fetchArchivoDocumentoCore({
    docId,
    cuit,
    pin,
    download,
    fallbackFilename,
    coreApiUrl: CORE_API_URL
  });
}

/**
 * 5. Guardar/actualizar suscripción Web Push del celular del cliente
 * Guarda en la pestaña "Suscripciones_Push" de la planilla del estudio:
 * { cuit, endpoint, keys: { p256dh, auth }, p256dh, auth }
 */
export async function savePushSubscription({ cuit, pin, payload }) {
  const cuitLimpio = cleanCUIT(cuit || payload?.cuit);
  const p256dh = payload?.keys?.p256dh || payload?.p256dh || '';
  const auth = payload?.keys?.auth || payload?.auth || '';
  const endpoint = payload?.endpoint || '';

  if (estaEnModoDemo()) {
    await esperar(300);
    return { ok: true, demo: true, isDemo: true, mensaje: DEMO_SIMULATED_ACTION_MESSAGE };
  }

  return postAppsScript('savePushSubscription', cuitLimpio, pin, {
    cuit: cuitLimpio,
    endpoint,
    ...(payload?.soloPreferencia
      ? { soloPreferencia: true }
      : {
          keys: {
            p256dh,
            auth
          },
          p256dh,
          auth
        }),
    ...(typeof payload?.aceptaPromos === 'boolean'
      ? { aceptaPromos: payload.aceptaPromos }
      : {}),
    hoja: 'Suscripciones_Push',
    dispositivo: payload?.dispositivo || ''
  });
}

/**
 * 6. Respaldar en Google Drive (carpeta del cliente) el PDF estilizado de una Factura ARCA
 * generado por el motor unificado en el navegador con el logotipo y color del cliente.
 */
export async function guardarPdfFacturaEstilizada({
  cuit,
  pin,
  puntoVenta = 1,
  numeroComprobante = '',
  cae = '',
  pdfBase64 = '',
  fileName = 'Factura_ARCA.pdf'
}) {
  const cuitLimpio = cleanCUIT(cuit);
  if (!pdfBase64) {
    throw new Error('No se recibió el contenido Base64 del PDF.');
  }

  if (estaEnModoDemo()) {
    await esperar(300);
    return { ok: true, demo: true, isDemo: true, fileName, mensaje: DEMO_SIMULATED_ACTION_MESSAGE };
  }

  return postAppsScript('guardarPdfFacturaEstilizada', cuitLimpio, pin, {
    cuit: cuitLimpio,
    puntoVenta: Number(puntoVenta) || 1,
    numeroComprobante: String(numeroComprobante || '').trim(),
    cae: String(cae || '').trim(),
    pdfBase64: String(pdfBase64).trim(),
    fileName: String(fileName || 'Factura_ARCA.pdf').trim()
  });
}

/**
 * 6B. Registrar aceptación obligatoria de Consentimiento Legal v2.1 (App Android / Portal PWA)
 */
export async function registrarConsentimiento({
  cuit,
  pin,
  nombre = '',
  canal = 'Portal PWA',
  userAgent = '',
  aceptoTerminos = true,
  aceptoPrivacidad = true,
  aceptoAutorizacion = true
}) {
  const cuitLimpio = cleanCUIT(cuit);
  if (!aceptoTerminos || !aceptoPrivacidad || !aceptoAutorizacion) {
    throw new Error('Debés confirmar los 3 documentos legales v2.1 antes de continuar.');
  }

  if (estaEnModoDemo()) {
    await esperar(450);
    const db = obtenerDbDemo();
    const fechaAhora = new Date().toLocaleString('es-AR');
    const consentimientoDemo = {
      requerido: false,
      aceptado: true,
      estado: 'ACEPTADO',
      versionVigente: VERSION_TERMINOS_VIGENTE,
      versionAceptada: VERSION_TERMINOS_VIGENTE,
      fechaAceptacion: fechaAhora,
      fechaRevocacion: null,
      pdfUrl: null
    };
    db.consentimiento = consentimientoDemo;
    guardarDbDemo(db);
    return { ok: true, consentimiento: consentimientoDemo };
  }

  if (CORE_API_URL) {
    const coreRes = await registrarConsentimientoCoreApi({
      cuit: cuitLimpio,
      pin,
      coreApiUrl: CORE_API_URL,
      payload: {
        estado: 'ACEPTADO',
        nombre: String(nombre || '').trim(),
        canal: String(canal || 'Portal PWA').trim(),
        userAgent: String(userAgent || '').trim(),
        versionTerminos: VERSION_TERMINOS_VIGENTE,
        versionPrivacidad: VERSION_TERMINOS_VIGENTE,
        aceptoTerminos: true,
        aceptoPrivacidad: true,
        aceptoAutorizacion: true,
        aceptoComunicaciones: true
      }
    });
    if (coreRes?.ok && coreRes.data?.consentimiento) {
      return {
        ok: true,
        source: 'gr-estudio-core',
        consentimiento: normalizarConsentimientoBackend(coreRes.data.consentimiento)
      };
    }
    if (coreRes && (coreRes.status === 400 || coreRes.status === 401 || coreRes.status === 403)) {
      throw new Error(coreRes.error || 'No se pudo registrar el consentimiento legal.');
    }
  }

  const res = await postAppsScript('registrarConsentimiento', cuitLimpio, pin, {
    cuit: cuitLimpio,
    nombre: String(nombre || '').trim(),
    canal: String(canal || 'Portal PWA').trim(),
    userAgent: String(userAgent || '').trim(),
    versionTerminos: VERSION_TERMINOS_VIGENTE,
    versionPrivacidad: VERSION_TERMINOS_VIGENTE,
    aceptoTerminos: true,
    aceptoPrivacidad: true,
    aceptoAutorizacion: true,
    confirmado: true
  });

  if (res && typeof res.raw === 'string' && !res.consentimiento) {
    throw new Error(
      'El servidor Apps Script devolvió una respuesta no JSON al registrar el consentimiento. Verificá que la URL /exec corresponda al despliegue vigente (Versión 39).'
    );
  }

  return {
    ...res,
    consentimiento: normalizarConsentimientoBackend(res?.consentimiento || null)
  };
}

/**
 * 6C. Revocar consentimiento legal desde Perfil / Legal y Privacidad
 */
export async function revocarConsentimiento({
  cuit,
  pin,
  canal = 'Portal PWA',
  userAgent = '',
  motivo = 'Revocado desde Portal PWA / App Android'
}) {
  const cuitLimpio = cleanCUIT(cuit);

  if (estaEnModoDemo()) {
    await esperar(380);
    const db = obtenerDbDemo();
    const fechaAhora = new Date().toLocaleString('es-AR');
    const consentimientoRev = {
      requerido: true,
      aceptado: false,
      estado: 'REVOCADO',
      versionVigente: VERSION_TERMINOS_VIGENTE,
      versionAceptada: null,
      fechaAceptacion: null,
      fechaRevocacion: fechaAhora,
      pdfUrl: null
    };
    db.consentimiento = consentimientoRev;
    guardarDbDemo(db);
    return { ok: true, consentimiento: consentimientoRev };
  }

  if (CORE_API_URL) {
    const coreRes = await registrarConsentimientoCoreApi({
      cuit: cuitLimpio,
      pin,
      coreApiUrl: CORE_API_URL,
      payload: {
        estado: 'REVOCADO',
        canal: String(canal || 'Portal PWA').trim(),
        userAgent: String(userAgent || '').trim(),
        motivo: String(motivo || '').trim()
      }
    });
    if (coreRes?.ok && coreRes.data?.consentimiento) {
      return {
        ok: true,
        source: 'gr-estudio-core',
        consentimiento: normalizarConsentimientoBackend(coreRes.data.consentimiento)
      };
    }
    if (coreRes && (coreRes.status === 400 || coreRes.status === 401 || coreRes.status === 403)) {
      throw new Error(coreRes.error || 'No se pudo revocar el consentimiento legal.');
    }
  }

  const res = await postAppsScript('revocarConsentimiento', cuitLimpio, pin, {
    cuit: cuitLimpio,
    canal: String(canal || 'Portal PWA').trim(),
    userAgent: String(userAgent || '').trim(),
    motivo: String(motivo || '').trim()
  });

  if (res && typeof res.raw === 'string' && !res.consentimiento) {
    throw new Error(
      'El servidor Apps Script devolvió una respuesta no JSON al revocar el consentimiento. Verificá el despliegue vigente (Versión 39).'
    );
  }

  return {
    ...res,
    consentimiento: normalizarConsentimientoBackend(res?.consentimiento || { estado: 'REVOCADO' })
  };
}

// ============================================================================
// COBROS Y PAGOS PENDIENTES + AGENDA DE CLIENTES FRECUENTES (BACKEND @52)
// ============================================================================
const AGENDA_CACHE_PREFIX = 'gr_agenda_facturas_v1_';

function normalizarItemPendiente(raw = {}, idx = 0) {
  const tipoMovRaw = String(
    raw.tipoMovimiento || raw.tipo_movimiento || raw.movimiento || raw.tipo || ''
  )
    .trim()
    .toUpperCase();
  const tipoMovimiento = tipoMovRaw === 'DEBE' || tipoMovRaw === 'EGRESO' || tipoMovRaw === 'COMPRA'
    ? 'DEBE'
    : 'HABER';

  const importeTotal = parseMontoSeguro(
    raw.importeTotal ?? raw.importe ?? raw.total ?? raw.montoTotal,
    0
  );
  const importeCancelado = parseMontoSeguro(
    raw.importeCancelado ?? raw.montoCancelado ?? raw.cancelado ?? raw.pagado,
    0
  );
  const saldoRaw = raw.saldoPendiente ?? raw.saldo ?? raw.pendiente;
  const saldoPendiente =
    saldoRaw !== undefined && saldoRaw !== null && String(saldoRaw).trim() !== ''
      ? parseMontoSeguro(saldoRaw, Math.max(0, importeTotal - importeCancelado))
      : Math.max(0, Math.round((importeTotal - importeCancelado) * 100) / 100);

  return {
    id: String(raw.id || `PEND-${raw.origen || 'MC'}-${raw.fila || idx + 1}`),
    origen: String(raw.origen || 'MOVIMIENTO_CLIENTE').trim(),
    fila: Number(raw.fila || raw.row || raw.numeroFila || 0),
    tipoMovimiento,
    razonSocial: String(
      raw.razonSocial ||
        raw.razon_social ||
        raw.cliente ||
        raw.proveedor ||
        raw.contraparte ||
        'Sin razón social'
    ).trim(),
    cuitContraparte: cleanCUIT(
      raw.cuitContraparte || raw.cuitReceptor || raw.cuitEmisor || raw.documento || ''
    ),
    telefono: String(raw.telefono || raw.whatsapp || raw.celular || '').trim(),
    tipoComp: String(raw.tipoComp || raw.tipoComprobante || raw.tipo_comp || 'Comprobante').trim(),
    nroComp: String(raw.nroComp || raw.numeroComprobante || raw.nro_comp || '').trim(),
    fechaComp: limpiarFechasLargasEnTexto(
      String(raw.fechaComp || raw.fecha || raw.fechaEmision || '').trim()
    ),
    importeTotal,
    importeCancelado,
    saldoPendiente,
    estadoPago: String(raw.estadoPago || raw.estado || '').trim(),
    medioCobro: String(raw.medioCobro || raw.condicionVenta || '').trim(),
    linkPdf: String(raw.linkPdf || raw.pdfUrl || raw.urlPdf || raw.archivoUrl || '').trim()
  };
}

function normalizarRespuestaPendientes(data = {}) {
  const listaBruta = Array.isArray(data?.pendientes)
    ? data.pendientes
    : Array.isArray(data?.items)
      ? data.items
      : [];
  const pendientes = listaBruta
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => normalizarItemPendiente(item, idx))
    .filter((item) => item.saldoPendiente > 0.009);

  const sumaCobrar = Math.round(
    pendientes
      .filter((p) => p.tipoMovimiento === 'HABER')
      .reduce((acc, p) => acc + p.saldoPendiente, 0) * 100
  ) / 100;
  const sumaPagar = Math.round(
    pendientes
      .filter((p) => p.tipoMovimiento === 'DEBE')
      .reduce((acc, p) => acc + p.saldoPendiente, 0) * 100
  ) / 100;

  const totalACobrar =
    data?.totalACobrar !== undefined && data?.totalACobrar !== null
      ? parseMontoSeguro(data.totalACobrar, sumaCobrar)
      : sumaCobrar;
  const totalAPagar =
    data?.totalAPagar !== undefined && data?.totalAPagar !== null
      ? parseMontoSeguro(data.totalAPagar, sumaPagar)
      : sumaPagar;
  const saldoNetoPendiente =
    data?.saldoNetoPendiente !== undefined && data?.saldoNetoPendiente !== null
      ? parseMontoSeguro(data.saldoNetoPendiente, totalACobrar - totalAPagar)
      : Math.round((totalACobrar - totalAPagar) * 100) / 100;

  return {
    ok: true,
    totalACobrar,
    totalAPagar,
    saldoNetoPendiente,
    pendientes
  };
}

function asegurarPendientesDemo(db) {
  if (!Array.isArray(db.pendientesDemo)) {
    db.pendientesDemo = [
      {
        fila: 14,
        tipoMovimiento: 'HABER',
        razonSocial: 'Bodega Valle Calchaquí S.R.L.',
        cuitContraparte: '30715482912',
        tipoComp: 'Factura C',
        nroComp: '0002-00000419',
        fechaComp: '2026-11-22',
        importeTotal: 950000,
        importeCancelado: 350000,
        saldoPendiente: 600000,
        estadoPago: 'Pago Parcial',
        linkPdf: ''
      },
      {
        fila: 12,
        tipoMovimiento: 'HABER',
        razonSocial: 'Hotel Colonial Salta S.A.',
        cuitContraparte: '30709845129',
        tipoComp: 'Factura C',
        nroComp: '0002-00000418',
        fechaComp: '2026-11-14',
        importeTotal: 1420000,
        importeCancelado: 0,
        saldoPendiente: 1420000,
        estadoPago: 'Pendiente de Cobro',
        linkPdf: ''
      },
      {
        fila: 21,
        tipoMovimiento: 'DEBE',
        razonSocial: 'TELECOM ARGENTINA S.A.',
        cuitContraparte: '30639453738',
        tipoComp: 'Factura A',
        nroComp: '0144-09124877',
        fechaComp: '2026-11-18',
        importeTotal: 78650,
        importeCancelado: 0,
        saldoPendiente: 78650,
        estadoPago: 'Pendiente de Pago',
        linkPdf: ''
      }
    ];
    guardarDbDemo(db);
  }
  return db.pendientesDemo;
}

/**
 * 7A. Obtener bandeja de Cobros y Pagos Pendientes del cliente
 * POST/GET action: "obtenerPendientesCliente" con { cuit }
 */
export async function obtenerPendientesCliente({ cuit, pin = '' }) {
  const cuitLimpio = cleanCUIT(cuit);
  if (!/^\d{11}$/.test(cuitLimpio)) {
    throw new Error('CUIT inválido para consultar pendientes.');
  }

  if (estaEnModoDemo()) {
    await esperar(260);
    const db = obtenerDbDemo();
    const lista = asegurarPendientesDemo(db);
    return normalizarRespuestaPendientes({ pendientes: lista });
  }

  // Corte definitivo de GAS en navegación normal: derivar pendientes desde GR Estudio Core
  if (CORE_API_URL) {
    const [cajaRes, gastosRes] = await Promise.all([
      fetchCajaCore({ cuit: cuitLimpio, pin, coreApiUrl: CORE_API_URL }),
      fetchGastosCore({ cuit: cuitLimpio, pin, coreApiUrl: CORE_API_URL })
    ]);
    const pendientesCore = [];
    if (cajaRes?.ok && Array.isArray(cajaRes.data?.movimientos)) {
      for (const m of cajaRes.data.movimientos) {
        if (!m || m.anulado === true) continue;
        if (String(m.medio_cobro || '').toUpperCase() !== 'FIADO') continue;
        const imp = Math.max(0, parseMontoSeguro(m.importe, 0));
        if (imp <= 0) continue;
        pendientesCore.push({
          id: `CORE-CAJA-${m.id}`,
          origen: 'CORE_CAJA',
          fila: 0,
          tipoMovimiento: 'HABER',
          razonSocial: String(m.descripcion || 'Fiado en Caja').trim(),
          cuitContraparte: '',
          tipoComp: 'Fiado / A cobrar',
          nroComp: '',
          fechaComp: m.fecha_hora ? toArDateIso(m.fecha_hora) : getHoyISO(),
          importeTotal: imp,
          importeCancelado: 0,
          saldoPendiente: imp,
          estadoPago: 'Pendiente de Cobro',
          linkPdf: ''
        });
      }
    }
    if (gastosRes?.ok && Array.isArray(gastosRes.data?.gastos)) {
      for (const g of gastosRes.data.gastos) {
        if (!g || String(g.estado || '').toUpperCase() !== 'ACTIVO') continue;
        const estPago = String(g.metadata?.estadoPago || '').toLowerCase();
        if (!estPago.includes('pendiente') && !estPago.includes('parcial')) continue;
        const imp = Math.max(0, parseMontoSeguro(g.importe, 0));
        const canc = Math.max(0, parseMontoSeguro(g.metadata?.montoCancelado, 0));
        const saldo = Math.max(0, Math.round((imp - canc) * 100) / 100);
        if (saldo <= 0) continue;
        pendientesCore.push({
          id: `CORE-GASTO-${g.id}`,
          origen: 'CORE_GASTO',
          fila: 0,
          tipoMovimiento: 'DEBE',
          razonSocial: String(g.proveedor || 'Proveedor').trim(),
          cuitContraparte: '',
          tipoComp: String(g.categoria || 'Comprobante de Gasto').trim(),
          nroComp: String(g.numero_comprobante || '').trim(),
          fechaComp: g.fecha || getHoyISO(),
          importeTotal: imp,
          importeCancelado: canc,
          saldoPendiente: saldo,
          estadoPago: canc > 0 ? 'Pago Parcial' : 'Pendiente de Pago',
          linkPdf: g.pdf_url || ''
        });
      }
    }
    return normalizarRespuestaPendientes({ pendientes: pendientesCore });
  }

  const res = await postAppsScript(
    'obtenerPendientesCliente',
    cuitLimpio,
    pin,
    { cuit: cuitLimpio },
    { cuit: cuitLimpio }
  );
  return normalizarRespuestaPendientes(res);
}

/**
 * 7B. Registrar cobro o pago total/parcial de un comprobante pendiente
 * POST action: "registrarCancelacionComprobante"
 * { cuit, fila, nuevoImporteCancelado, fechaCancelacion, sumar: true }
 */
export async function registrarCancelacionComprobante({
  cuit,
  pin = '',
  fila,
  origen = '',
  nuevoImporteCancelado,
  fechaCancelacion = getHoyISO(),
  sumar = true
}) {
  const cuitLimpio = cleanCUIT(cuit);
  const filaNum = Number(fila);
  const montoNum = Math.round(parseMontoSeguro(nuevoImporteCancelado, 0) * 100) / 100;

  if (!/^\d{11}$/.test(cuitLimpio)) {
    throw new Error('CUIT inválido.');
  }
  if (!filaNum || filaNum < 1) {
    throw new Error('Falta el número de fila del comprobante a cancelar.');
  }
  if (!(montoNum > 0)) {
    throw new Error('Ingresá un importe mayor a $ 0.');
  }

  const fechaFinal = String(fechaCancelacion || getHoyISO()).trim();

  if (estaEnModoDemo()) {
    await esperar(260);
    const db = obtenerDbDemo();
    const lista = asegurarPendientesDemo(db);
    db.pendientesDemo = lista
      .map((item) => {
        if (Number(item.fila) !== filaNum) return item;
        const nuevoCancelado = sumar
          ? Math.round((Number(item.importeCancelado || 0) + montoNum) * 100) / 100
          : montoNum;
        const saldo = Math.max(
          0,
          Math.round((Number(item.importeTotal || 0) - nuevoCancelado) * 100) / 100
        );
        return {
          ...item,
          importeCancelado: Math.min(Number(item.importeTotal || 0), nuevoCancelado),
          saldoPendiente: saldo,
          estadoPago: saldo <= 0.009 ? (item.tipoMovimiento === 'HABER' ? 'Cobrada' : 'Pagado') : 'Pago Parcial'
        };
      })
      .filter((item) => Number(item.saldoPendiente || 0) > 0.009);
    guardarDbDemo(db);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      fila: filaNum,
      nuevoImporteCancelado: montoNum,
      fechaCancelacion: fechaFinal,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const params = {
    cuit: cuitLimpio,
    fila: filaNum,
    ...(origen ? { origen: String(origen).trim() } : {}),
    nuevoImporteCancelado: montoNum,
    fechaCancelacion: fechaFinal,
    sumar: Boolean(sumar)
  };

  return postAppsScript('registrarCancelacionComprobante', cuitLimpio, pin, params, params);
}

function normalizarRespuestaAgenda(data = {}) {
  const clientesBrutos = Array.isArray(data?.clientesFrecuentes) ? data.clientesFrecuentes : [];
  const facturasBrutas = Array.isArray(data?.ultimasFacturas) ? data.ultimasFacturas : [];

  const clientesFrecuentes = clientesBrutos
    .filter((c) => c && typeof c === 'object')
    .map((c, idx) => {
      const docRaw = String(c.cuit || c.dni || c.documento || c.docNro || '').replace(/\D/g, '');
      const razonSocial = String(
        c.razonSocial || c.razon_social || c.nombre || c.receptorNombre || ''
      ).trim();
      return {
        id: String(c.id || docRaw || `${razonSocial}-${idx}`),
        razonSocial: razonSocial || (docRaw ? `Doc. ${docRaw}` : 'Consumidor Final'),
        cuit: docRaw.length === 11 ? docRaw : '',
        dni: docRaw.length >= 7 && docRaw.length <= 8 ? docRaw : '',
        documento: docRaw,
        docTipo: Number(c.docTipo) || (docRaw.length === 11 ? 80 : docRaw.length >= 7 ? 96 : 99),
        condicionIva: String(c.condicionIva || c.condicionIvaDescripcion || '').trim(),
        condicionIvaReceptorId: Number(c.condicionIvaReceptorId || c.cond_iva_id || 0) || null,
        domicilio: String(c.domicilio || c.receptorDomicilio || '').trim(),
        whatsapp: String(c.whatsapp || c.telefono || c.celular || '').trim(),
        email: String(c.email || c.correo || '').trim(),
        cantidadFacturas: Number(c.cantidadFacturas || c.cantidad || c.veces || 1),
        totalFacturado: parseMontoSeguro(
          c.totalFacturado ?? c.montoTotal ?? c.importeTotal ?? c.total ?? 0,
          0
        )
      };
    });

  const ultimasFacturas = facturasBrutas
    .filter((f) => f && typeof f === 'object')
    .map((f, idx) => {
      const docRaw = String(
        f.cuit || f.dni || f.documento || f.receptorDocumento || f.docNro || ''
      ).replace(/\D/g, '');
      return {
        id: String(f.id || `UF-${idx + 1}`),
        fecha: limpiarFechasLargasEnTexto(String(f.fecha || f.fechaComp || '').trim()),
        tipoComp: String(f.tipoComp || f.tipoComprobante || 'Factura C').trim(),
        nroComp: String(f.nroComp || f.numeroComprobante || '').trim(),
        razonSocial: String(
          f.razonSocial || f.razon_social || f.receptorNombre || 'Consumidor Final'
        ).trim(),
        cuit: docRaw.length === 11 ? docRaw : '',
        documento: docRaw,
        docTipo: Number(f.docTipo) || (docRaw.length === 11 ? 80 : docRaw.length >= 7 ? 96 : 99),
        condicionIva: String(f.condicionIva || f.condicionIvaDescripcion || '').trim(),
        condicionIvaReceptorId: Number(f.condicionIvaReceptorId || f.cond_iva_id || 0) || null,
        domicilio: String(f.domicilio || f.receptorDomicilio || '').trim(),
        concepto: String(f.concepto || 'Servicios').trim(),
        condicionPago: String(f.condicionPago || f.condicionVenta || 'Transferencia / Mercado Pago').trim(),
        descripcion: String(f.descripcion || f.detalle || '').trim(),
        importeTotal: parseMontoSeguro(f.importeTotal ?? f.importe ?? f.total, 0)
      };
    });

  return {
    clientesFrecuentes,
    ultimasFacturas,
    actualizadoEn: Date.now()
  };
}

export function leerAgendaCacheLocal(cuit) {
  const cuitLimpio = cleanCUIT(cuit);
  if (!cuitLimpio) return { clientesFrecuentes: [], ultimasFacturas: [], actualizadoEn: 0 };
  const cached = leerJsonSeguro(`${AGENDA_CACHE_PREFIX}${cuitLimpio}`, null);
  if (!cached || typeof cached !== 'object') {
    return { clientesFrecuentes: [], ultimasFacturas: [], actualizadoEn: 0 };
  }
  return {
    clientesFrecuentes: Array.isArray(cached.clientesFrecuentes) ? cached.clientesFrecuentes : [],
    ultimasFacturas: Array.isArray(cached.ultimasFacturas) ? cached.ultimasFacturas : [],
    actualizadoEn: Number(cached.actualizadoEn || 0)
  };
}

export function guardarAgendaCacheLocal(cuit, data) {
  const cuitLimpio = cleanCUIT(cuit);
  if (!cuitLimpio || !data) return;
  guardarJsonSeguro(`${AGENDA_CACHE_PREFIX}${cuitLimpio}`, data);
}

/**
 * 7C. Obtener Agenda de Clientes Frecuentes y Últimas Facturas
 * action: "obtenerAgendaYUltimasFacturas" + persistencia en localStorage
 */
export async function obtenerAgendaYUltimasFacturas({ cuit, pin = '' }) {
  const cuitLimpio = cleanCUIT(cuit);
  if (!/^\d{11}$/.test(cuitLimpio)) {
    return { clientesFrecuentes: [], ultimasFacturas: [], actualizadoEn: Date.now() };
  }

  if (estaEnModoDemo()) {
    await esperar(220);
    const db = obtenerDbDemo();
    const ventasDemo = Array.isArray(db.ventas) ? db.ventas : [];
    const facturas = ventasDemo.filter(
      (v) => !String(v.tipoComprobante || '').toLowerCase().includes('crédito')
    );

    const mapaClientes = new Map();
    for (const v of facturas) {
      const doc = String(v.receptorDocumento || '').replace(/\D/g, '');
      const nombre = String(v.receptorNombre || 'Consumidor Final').trim();
      const key = doc || nombre.toLowerCase();
      if (!mapaClientes.has(key)) {
        mapaClientes.set(key, {
          razonSocial: nombre,
          cuit: doc.length === 11 ? doc : '',
          documento: doc,
          condicionIva: v.condicionIva || '',
          condicionIvaReceptorId: v.condicionIvaReceptorId || null,
          domicilio: v.receptorDomicilio || '',
          cantidadFacturas: 1,
          totalFacturado: parseMontoSeguro(v.importe, 0)
        });
      } else {
        const entry = mapaClientes.get(key);
        entry.cantidadFacturas += 1;
        entry.totalFacturado =
          Math.round((entry.totalFacturado + parseMontoSeguro(v.importe, 0)) * 100) / 100;
      }
    }

    const normalizadoDemo = normalizarRespuestaAgenda({
      clientesFrecuentes: Array.from(mapaClientes.values()),
      ultimasFacturas: facturas.slice(0, 8).map((v) => ({
        fecha: v.fecha,
        tipoComp: v.tipoComprobante,
        nroComp: v.numeroComprobante,
        razonSocial: v.receptorNombre,
        documento: v.receptorDocumento,
        condicionIva: v.condicionIva,
        condicionIvaReceptorId: v.condicionIvaReceptorId,
        domicilio: v.receptorDomicilio,
        concepto: v.concepto,
        condicionPago: v.condicionVenta,
        descripcion: v.descripcion,
        importeTotal: v.importe
      }))
    });
    guardarAgendaCacheLocal(cuitLimpio, normalizadoDemo);
    return normalizadoDemo;
  }

  // Corte definitivo de GAS en navegación normal: derivar agenda y últimas facturas desde GR Estudio Core
  if (CORE_API_URL) {
    const pedRes = await fetchPedidosCore({ cuit: cuitLimpio, pin, coreApiUrl: CORE_API_URL });
    const pedidos = pedRes?.ok && Array.isArray(pedRes.data?.pedidos) ? pedRes.data.pedidos : [];
    const facturas = pedidos.filter(
      (p) =>
        p &&
        String(p.tipo_comprobante || 'FC_C').toUpperCase() !== 'NC_C' &&
        String(p.estado || '').toUpperCase() !== 'RECHAZADA' &&
        String(p.estado || '').toUpperCase() !== 'ANULADA'
    );
    const mapaClientes = new Map();
    for (const p of facturas) {
      const doc = String(p.receptor_cuit || '').replace(/\D/g, '');
      const nombre = String(p.receptor_nombre || 'Consumidor Final').trim();
      const key = doc || nombre.toLowerCase();
      const imp = parseMontoSeguro(p.importe, 0);
      if (!mapaClientes.has(key)) {
        mapaClientes.set(key, {
          razonSocial: nombre,
          cuit: doc.length === 11 ? doc : '',
          documento: doc,
          condicionIva: String(p.metadata?.condicionIvaDescripcion || 'Consumidor Final'),
          condicionIvaReceptorId: p.metadata?.condicionIvaReceptorId || 5,
          domicilio: String(p.metadata?.receptorDomicilio || ''),
          cantidadFacturas: 1,
          totalFacturado: imp
        });
      } else {
        const entry = mapaClientes.get(key);
        entry.cantidadFacturas += 1;
        entry.totalFacturado = Math.round((entry.totalFacturado + imp) * 100) / 100;
      }
    }
    const normalizadoCore = normalizarRespuestaAgenda({
      clientesFrecuentes: Array.from(mapaClientes.values()),
      ultimasFacturas: facturas.slice(0, 8).map((p) => ({
        fecha: p.created_at ? toArDateIso(p.created_at) : getHoyISO(),
        tipoComp: 'Factura C',
        nroComp:
          p.pto_vta && p.nro_comprobante
            ? `${String(p.pto_vta).padStart(5, '0')}-${String(p.nro_comprobante).padStart(8, '0')}`
            : '',
        razonSocial: String(p.receptor_nombre || 'Consumidor Final').trim(),
        documento: String(p.receptor_cuit || '').replace(/\D/g, ''),
        condicionIva: String(p.metadata?.condicionIvaDescripcion || 'Consumidor Final'),
        condicionIvaReceptorId: p.metadata?.condicionIvaReceptorId || 5,
        domicilio: String(p.metadata?.receptorDomicilio || ''),
        concepto: p.concepto || 'Servicios',
        condicionPago: String(p.metadata?.condicionVenta || 'Contado'),
        descripcion: p.concepto || '',
        importeTotal: parseMontoSeguro(p.importe, 0)
      }))
    });
    guardarAgendaCacheLocal(cuitLimpio, normalizadoCore);
    return normalizadoCore;
  }

  const res = await postAppsScript(
    'obtenerAgendaYUltimasFacturas',
    cuitLimpio,
    pin,
    { cuit: cuitLimpio },
    { cuit: cuitLimpio }
  );
  const normalizado = normalizarRespuestaAgenda(res);
  guardarAgendaCacheLocal(cuitLimpio, normalizado);
  return normalizado;
}

// ============================================================================
// GR CEREBRO CENTRAL DE IA — ETAPA 1: ENDPOINTS EXCLUSIVOS DE ADMINISTRADOR
// (Aislados por completo de la sesión y endpoints de clientes)
// ============================================================================
async function postAppsScriptAdmin(action, payload = {}) {
  const urlBase = obtenerAppsScriptUrl();
  if (!urlBase || !urlBase.startsWith('https://script.google.com/')) {
    throw new Error('No está configurada la URL de Google Apps Script en el portal.');
  }

  const res = await fetch(urlBase, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action,
      payload
    })
  });

  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('El servidor respondió en un formato inesperado.');
  }
  return json;
}

export async function adminLogin({ masterKey }) {
  const claveLimpia = String(masterKey || '').trim();
  if (!claveLimpia) {
    throw new Error('Ingresá tu Clave Maestra de Administrador.');
  }
  const data = await postAppsScriptAdmin('admin_login', { masterKey: claveLimpia });
  if (!data || data.ok !== true || !data.sessionToken) {
    throw new Error(data?.error || 'Credenciales inválidas');
  }
  return data;
}

export async function adminVerifySession({ sessionToken }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    return { ok: false, valid: false, error: 'Sin sesión activa.' };
  }
  return postAppsScriptAdmin('admin_verify_session', { sessionToken: token });
}

export async function adminLogout({ sessionToken }) {
  const token = String(sessionToken || '').trim();
  if (!token) return { ok: true };
  try {
    return await postAppsScriptAdmin('admin_logout', { sessionToken: token });
  } catch {
    return { ok: true };
  }
}

export async function adminHealthcheck({ sessionToken }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  const data = await postAppsScriptAdmin('admin_healthcheck', { sessionToken: token });
  if (!data || data.ok !== true) {
    const msg = data?.error || 'No se pudo ejecutar el diagnóstico del estudio.';
    const err = new Error(msg);
    if (/sesi[oó]n\s+expirada/i.test(msg)) {
      err.sessionExpired = true;
    }
    throw err;
  }
  return data;
}

export async function adminCerebroChat({ message, sessionToken, history = [] }) {
  const token = String(sessionToken || '').trim();
  const texto = String(message || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  if (!texto) {
    throw new Error('Escribí una consulta antes de enviar.');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);

  let res;
  try {
    res = await fetch('/api/cerebro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        message: texto,
        sessionToken: token,
        history: Array.isArray(history) ? history.slice(-6) : []
      })
    });
  } catch (errFetch) {
    if (errFetch?.name === 'AbortError') {
      throw new Error(
        'La consulta excedió los 25 segundos. Probá tocar "Sincronizar 7 Planillas" o reintentar.'
      );
    }
    throw new Error(errFetch?.message || 'Error de conexión con /api/cerebro.');
  } finally {
    clearTimeout(timeoutId);
  }

  const rawText = await res.text();
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error(`El servidor devolvió una respuesta no JSON (HTTP ${res.status}).`);
  }

  if (res.status === 401 || /sesi[oó]n\s+expirada/i.test(data?.error || '')) {
    const err = new Error(data?.error || 'Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  if (!res.ok || !data || data.ok !== true) {
    throw new Error(data?.error || `Error en /api/cerebro (HTTP ${res.status})`);
  }
  return data;
}

export async function adminForzarReindexado({ sessionToken }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  const data = await postAppsScriptAdmin('admin_forzar_reindexado', { sessionToken: token });
  if (!data || data.ok !== true) {
    const msg = data?.error || 'No se pudo sincronizar el Índice Unificado de las 7 Planillas.';
    const err = new Error(msg);
    if (/sesi[oó]n\s+expirada/i.test(msg)) err.sessionExpired = true;
    throw err;
  }
  return data;
}

export async function adminAnalizarDocumento({ fileBase64, mimeType, fileName, sessionToken }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }

  const res = await fetch('/api/analizar-documento', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileBase64,
      mimeType,
      fileName,
      sessionToken: token
    })
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || /sesi[oó]n\s+expirada/i.test(data?.error || '')) {
    const err = new Error(data?.error || 'Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  if (!res.ok || !data || data.ok !== true) {
    throw new Error(data?.error || `Error en /api/analizar-documento (HTTP ${res.status})`);
  }
  return data;
}

export async function adminEjecutarAccionNivel2({ sessionToken, tipoAccion, datos = {} }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }

  const data = await postAppsScriptAdmin('admin_ejecutar_accion_nivel2', {
    sessionToken: token,
    tipoAccion,
    confirmadoPorAdmin: true,
    ...datos
  });

  if (!data || data.ok !== true) {
    const msg = data?.error || 'No se pudo ejecutar la acción Nivel 2.';
    const err = new Error(msg);
    if (/sesi[oó]n\s+expirada/i.test(msg)) {
      err.sessionExpired = true;
    }
    throw err;
  }
  return data;
}

export async function adminObtenerConfigNivel3({ sessionToken }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  const data = await postAppsScriptAdmin('admin_obtener_config_nivel3', { sessionToken: token });
  if (!data || data.ok !== true) {
    const msg = data?.error || 'No se pudo leer la configuración de Nivel 3.';
    const err = new Error(msg);
    if (/sesi[oó]n\s+expirada/i.test(msg)) err.sessionExpired = true;
    throw err;
  }
  return data;
}

export async function adminGuardarConfigNivel3({ sessionToken, config }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  const data = await postAppsScriptAdmin('admin_guardar_config_nivel3', {
    sessionToken: token,
    config
  });
  if (!data || data.ok !== true) {
    const msg = data?.error || 'No se pudo guardar la configuración de Nivel 3.';
    const err = new Error(msg);
    if (/sesi[oó]n\s+expirada/i.test(msg)) err.sessionExpired = true;
    throw err;
  }
  return data;
}

export async function adminEjecutarRutinaNivel3({ sessionToken, rutina }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  const data = await postAppsScriptAdmin('admin_ejecutar_rutina_nivel3', {
    sessionToken: token,
    rutina,
    origen: 'manual_admin'
  });
  if (!data || data.ok !== true) {
    const msg = data?.error || 'No se pudo ejecutar la rutina supervisada Nivel 3.';
    const err = new Error(msg);
    if (/sesi[oó]n\s+expirada/i.test(msg)) err.sessionExpired = true;
    throw err;
  }
  return data;
}

export async function adminExportarLogs({ sessionToken }) {
  const token = String(sessionToken || '').trim();
  if (!token) {
    const err = new Error('Sesión expirada');
    err.sessionExpired = true;
    throw err;
  }
  const data = await postAppsScriptAdmin('admin_exportar_logs', { sessionToken: token });
  if (!data || data.ok !== true) {
    const msg = data?.error || 'No se pudo exportar la bitácora Log_Cerebro_IA.';
    const err = new Error(msg);
    if (/sesi[oó]n\s+expirada/i.test(msg)) err.sessionExpired = true;
    throw err;
  }
  return data;
}

/**
 * Compatibilidad Modo Contador (directorio de clientes desde Google Sheets)
 */
export async function getAdminDirectory({ adminKey, urlManual }) {
  const urlBase = (urlManual || obtenerAppsScriptUrl()).trim();
  if (!urlBase || !urlBase.startsWith('https://script.google.com/')) {
    throw new Error('Ingresá una URL válida de Google Apps Script (/exec).');
  }
  const sep = urlBase.includes('?') ? '&' : '?';
  const query = new URLSearchParams({ modo: 'contador', admin_key: String(adminKey || '').trim() });
  const res = await fetch(`${urlBase}${sep}${query.toString()}`, { redirect: 'follow' });
  const data = await res.json();
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Clave de estudio incorrecta o respuesta vacía.');
  }
  guardarAppsScriptUrl(urlBase);
  return data.map((r, idx) => normalizarCliente(r, idx));
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 8A. Registrar movimiento del Cuaderno de Caja Rápida en Google Apps Script
 * (con compatibilidad de campos unidadExplotacion, tipoUnidad, medioCobro y estadoFiscal).
 */
export async function registrarMovimientoCuaderno({
  cuit,
  pin = '',
  payload = {},
  isDemo = false,
  usarCoreCaja = false
}) {
  if (estaEnModoDemo() || isDemo === true || payload?.isDemo === true) {
    await esperar(180);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const cuerpo = {
    ...payload,
    unidadExplotacion: String(payload?.unidadExplotacion || '').trim(),
    tipoUnidad: String(payload?.tipoUnidad || 'COMERCIO').trim().toUpperCase(),
    medioCobro: String(payload?.medioCobro || 'Efectivo').trim(),
    estadoFiscal: String(payload?.estadoFiscal || 'ANOTADO_CUADERNO').trim()
  };

  // Fase 3 / Sprint 2 SSOT: persistir movimientos de Caja Rápida directamente en /api/portal/core/caja
  if (usarCoreCaja) {
    const esAjuste =
      cuerpo.tipoMovimiento === 'AJUSTE_EFECTIVO' ||
      cuerpo.subtipoAjuste === 'INGRESO_CAMBIO' ||
      cuerpo.subtipoAjuste === 'RETIRO_CAJA';
    const tipoCore = esAjuste
      ? cuerpo.subtipoAjuste === 'RETIRO_CAJA'
        ? 'RETIRO_EFECTIVO'
        : 'INGRESO_CAMBIO'
      : 'VENTA';
    const descripcionUnificada = String(cuerpo.descripcion || cuerpo.detalle || '').trim();
    const coreMovId = String(cuerpo.coreId || cuerpo.coreCajaId || cuerpo.id || '').trim();
    const tieneUuidCore = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(coreMovId);

    if (tieneUuidCore && (cuerpo.accionCuaderno === 'EDITAR' || cuerpo.accionCuaderno === 'ELIMINAR' || cuerpo.coreId)) {
      const patchRes = await actualizarCajaMovimientoCore({
        movId: coreMovId,
        cuit: cleanCUIT(cuit),
        pin,
        coreApiUrl: CORE_API_URL,
        patch: {
          ...(descripcionUnificada ? { descripcion: descripcionUnificada } : {}),
          ...(cuerpo.medioCobro ? { medio_cobro: esAjuste ? 'CAJA' : mapearMedioCuadernoACore(cuerpo.medioCobro) } : {}),
          ...(Number(cuerpo.importe) > 0 ? { importe: Number(cuerpo.importe) } : {}),
          ...(cuerpo.accionCuaderno === 'ELIMINAR' ? { anular: true } : {})
        }
      });
      if (patchRes.ok) {
        return { ok: true, movimiento: patchRes.data?.movimiento, source: 'gr-estudio-core' };
      }
      if (patchRes.status === 403 || patchRes.status === 409) {
        throw new Error(patchRes.error || 'Operación bloqueada en Caja Rápida.');
      }
      if (cuerpo.accionCuaderno === 'ELIMINAR' || cuerpo.accionCuaderno === 'EDITAR') {
        throw new Error(patchRes.error || 'No se pudo actualizar el movimiento en GR Estudio Core.');
      }
    }

    // Nunca caer a crear un registro nuevo si la acción era ELIMINAR o EDITAR un registro sin UUID
    if (cuerpo.accionCuaderno === 'ELIMINAR') {
      return { ok: true, localOnly: true, source: 'gr-estudio-core' };
    }

    const createRes = await crearCajaMovimientoCore({
      cuit: cleanCUIT(cuit),
      pin,
      coreApiUrl: CORE_API_URL,
      payload: {
        tipo: tipoCore,
        medio_cobro: esAjuste ? 'CAJA' : mapearMedioCuadernoACore(cuerpo.medioCobro),
        descripcion:
          descripcionUnificada ||
          (esAjuste
            ? cuerpo.subtipoAjuste === 'RETIRO_CAJA'
              ? 'Retiro de efectivo'
              : 'Ingreso de cambio'
            : 'Venta en caja'),
        importe: Number(cuerpo.importe) || 0,
        unidad_id:
          cuerpo.unidadId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(cuerpo.unidadId))
            ? cuerpo.unidadId
            : null,
        fecha_hora: cuerpo.creadoEn || new Date().toISOString()
      }
    });
    if (createRes.ok) {
      return { ok: true, movimiento: createRes.data?.movimiento, source: 'gr-estudio-core' };
    }
    if (createRes.status === 403) {
      throw new Error(createRes.error || 'Tu cuenta está en modo solo lectura.');
    }
    throw new Error(createRes.error || 'No se pudo guardar el movimiento en GR Estudio Core.');
  }

  return postAppsScript('registrarMovimientoCuaderno', cleanCUIT(cuit), pin, cuerpo, {
    unidadExplotacion: cuerpo.unidadExplotacion,
    tipoUnidad: cuerpo.tipoUnidad,
    medioCobro: cuerpo.medioCobro,
    estadoFiscal: cuerpo.estadoFiscal
  });
}

/**
 * 8B. Enviar Cierre Diario de Caja Rápida al estudio
 */
export async function cerrarCajaDiaria({
  cuit,
  pin = '',
  payload = {},
  isDemo = false
}) {
  if (estaEnModoDemo() || isDemo === true || payload?.isDemo === true) {
    await esperar(220);
    return {
      ok: true,
      demo: true,
      isDemo: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const cuerpo = {
    ...payload,
    unidadExplotacion: String(payload?.unidadExplotacion || '').trim(),
    tipoUnidad: String(payload?.tipoUnidad || 'COMERCIO').trim().toUpperCase(),
    medioCobro: String(payload?.medioCobro || 'MIXTO').trim(),
    estadoFiscal: 'CIERRE_CAJA'
  };

  return postAppsScript('cerrarCajaDiaria', cleanCUIT(cuit), pin, cuerpo, {
    unidadExplotacion: cuerpo.unidadExplotacion,
    tipoUnidad: cuerpo.tipoUnidad,
    medioCobro: cuerpo.medioCobro,
    estadoFiscal: cuerpo.estadoFiscal
  });
}

/**
 * 8C. Notificar alerta fiscal al estudio (tope precio unitario o actividad secundaria dominante)
 */
export async function notificarAlertaEstudio({
  cuit,
  pin = '',
  payload = {},
  isDemo = false
}) {
  if (estaEnModoDemo() || isDemo === true || payload?.isDemo === true) {
    return {
      ok: true,
      demo: true,
      isDemo: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const cuerpo = {
    ...payload,
    unidadExplotacion: String(payload?.unidadExplotacion || '').trim(),
    tipoUnidad: String(payload?.tipoUnidad || '').trim(),
    medioCobro: String(payload?.medioCobro || '').trim(),
    estadoFiscal: String(payload?.estadoFiscal || 'ALERTA_ESTUDIO').trim()
  };

  return postAppsScript('notificarAlertaEstudio', cleanCUIT(cuit), pin, cuerpo, {
    unidadExplotacion: cuerpo.unidadExplotacion,
    tipoUnidad: cuerpo.tipoUnidad,
    estadoFiscal: cuerpo.estadoFiscal
  });
}

/**
 * 8D. Guardar Unidades de Explotación (1..3) en el perfil del contribuyente
 */
export async function guardarUnidadesExplotacionBackend({
  cuit,
  pin = '',
  unidades = [],
  isDemo = false
}) {
  if (estaEnModoDemo() || isDemo === true) {
    return {
      ok: true,
      demo: true,
      isDemo: true,
      unidades,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const cuerpo = {
    cuit: cleanCUIT(cuit),
    unidadesExplotacion: Array.isArray(unidades) ? unidades : []
  };

  return postAppsScript('guardarUnidadesExplotacion', cleanCUIT(cuit), pin, cuerpo, {
    unidadesExplotacion: cuerpo.unidadesExplotacion
  });
}

/**
 * 9. Consulta al Asistente GR vía GR Estudio Core (`POST /api/portal/core/asistente`).
 * Valida credenciales, plan (`habilita_asistente_ia`) y mora fail-closed en servidor sin pasar por GAS.
 */
export async function consultarAsistenteGR({
  cuit = '',
  pin = '',
  pregunta = '',
  historial = [],
  contextoApp = null,
  isDemo = false,
  timeoutMs = 20000
} = {}) {
  if (estaEnModoDemo() || isDemo === true) {
    return {
      ok: false,
      demoLocal: true,
      error: 'Modo Demo activo: usando motor local instantáneo.'
    };
  }

  const cuitLimpio = cleanCUIT(cuit);
  const pinLimpio = String(pin || '').trim();
  const base = String(CORE_API_URL || '').trim().replace(/\/+$/, '');
  if (!base) {
    return {
      ok: false,
      error: 'URL de GR Estudio Core no configurada.'
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          try {
            controller.abort();
          } catch {
            // Ignorar
          }
        }, timeoutMs)
      : null;

  try {
    const historialCorto = Array.isArray(historial)
      ? historial
          .slice(-4)
          .map((h) => ({
            rol: h?.rol === 'usuario' ? 'usuario' : 'asistente',
            texto: String(h?.texto || '').slice(0, 260)
          }))
      : [];

    const res = await fetch(`${base}/api/portal/core/asistente`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Portal-Cuit': cuitLimpio,
        'X-Portal-Pin': pinLimpio
      },
      cache: 'no-store',
      body: JSON.stringify({
        pregunta: String(pregunta || '').trim().slice(0, 600),
        historial: historialCorto,
        contextoApp: contextoApp && typeof contextoApp === 'object' ? contextoApp : null
      }),
      ...(controller ? { signal: controller.signal } : {})
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        errorCode: json?.errorCode || `HTTP_${res.status}`,
        error: json?.error || `HTTP ${res.status}`
      };
    }
    if (!json || typeof json !== 'object') {
      return { ok: false, error: 'Respuesta inválida del servidor.' };
    }
    return json;
  } catch (err) {
    return {
      ok: false,
      timeout: err?.name === 'AbortError',
      error: err?.message || 'Error consultando Asistente GR.'
    };
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

/**
 * ============================================================================
 * MERCADO PAGO OAUTH (OPCIÓN 2: CUENTA DEL CLIENTE) Y BANDEJA DE COBROS
 * ============================================================================
 * Los tokens OAuth viven únicamente cifrados en el servidor (Upstash Redis).
 * En Modo Demo nunca realiza peticiones HTTP externas.
 */
export function obtenerMpApiBaseUrl() {
  const metaEnv = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  const envUrl = String(metaEnv.VITE_MP_API_BASE_URL || '').trim();
  return (
    envUrl ||
    MP_API_BASE_URL ||
    DEFAULT_MP_API_BASE_URL ||
    'https://centro-contro-lgr.vercel.app/api/mp'
  ).replace(/\/+$/, '');
}

function crearCobrosInicialesMpDemo() {
  const base = crearCobrosDemoMercadoPago();
  const hace50Min = new Date(Date.now() - 50 * 60 * 1000).toISOString();
  return [
    base[0],
    {
      id: 'demo-mp-1004',
      dateCreated: hace50Min,
      dateApproved: hace50Min,
      status: 'approved',
      montoFacturable: 14000,
      montoNetoAcreditado: 13888,
      comisionesMp: 112,
      moneda: 'ARS',
      descripcion: 'Insumos — QR local',
      metodoLegible: 'QR',
      paymentTypeId: 'account_money',
      paymentMethodId: 'account_money',
      pointOfInteractionType: 'INSTORE',
      origenMercadoLibre: false,
      etiquetaOrigen: '',
      excluirPorDefectoFacturacion: false,
      estado: 'PENDIENTE'
    },
    ...base.slice(1)
  ];
}

function leerEstadoMpDemo() {
  try {
    const raw =
      typeof window !== 'undefined' && window.sessionStorage
        ? window.sessionStorage.getItem(MP_DEMO_STATE_KEY)
        : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignorar error de storage
  }
  return {
    connected: false,
    sandbox: true,
    payments: crearCobrosInicialesMpDemo()
  };
}

function guardarEstadoMpDemo(state) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(MP_DEMO_STATE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignorar error de storage
  }
}

function resumirCobrosMpLocal(payments = []) {
  const list = Array.isArray(payments) ? payments.map(normalizarCobroMpFrontend) : [];
  let pendientes = 0;
  let facturados = 0;
  let yaFacturados = 0;
  let descartados = 0;
  let mercadoLibrePendientes = 0;
  for (const p of list) {
    if (p.estado === 'FACTURADO') facturados += 1;
    else if (p.estado === 'YA_FACTURADO') yaFacturados += 1;
    else if (p.estado === 'DESCARTADO') descartados += 1;
    else {
      pendientes += 1;
      if (p.origenMercadoLibre) mercadoLibrePendientes += 1;
    }
  }
  return { pendientes, facturados, yaFacturados, descartados, mercadoLibrePendientes };
}

export async function getMpStatus({ cuit = '', pin = '', isDemo = false } = {}) {
  if (estaEnModoDemo() || isDemo === true) {
    const demo = leerEstadoMpDemo();
    return {
      ok: true,
      demo: true,
      connected: Boolean(demo.connected),
      sandbox: true,
      liveMode: false,
      status: demo.connected ? 'CONNECTED' : 'DISCONNECTED',
      mpUserId: demo.connected ? 'DEMO-USER-901' : null,
      connectedAt: demo.connected ? demo.connectedAt || new Date().toISOString() : null
    };
  }

  const res = await fetch(`${obtenerMpApiBaseUrl()}/status`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'X-Portal-Cuit': cleanCUIT(cuit),
      'X-Portal-Pin': String(pin || '').trim()
    }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    return {
      ok: false,
      connected: false,
      error: json?.error || `HTTP ${res.status}`,
      errorCode: json?.errorCode || 'MP_STATUS_ERROR'
    };
  }
  return json;
}

export async function startMpOAuth({ cuit = '', pin = '', unidadId = '', isDemo = false } = {}) {
  if (estaEnModoDemo() || isDemo === true) {
    const demo = leerEstadoMpDemo();
    const next = {
      ...demo,
      connected: true,
      sandbox: true,
      connectedAt: new Date().toISOString(),
      payments:
        Array.isArray(demo.payments) && demo.payments.length > 0
          ? demo.payments
          : crearCobrosInicialesMpDemo()
    };
    guardarEstadoMpDemo(next);
    return {
      ok: true,
      demo: true,
      simulated: true,
      sandbox: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE
    };
  }

  const res = await fetch(`${obtenerMpApiBaseUrl()}/oauth/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      unidadId: unidadId || undefined
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    return {
      ok: false,
      error: json?.error || `No se pudo iniciar la conexión (HTTP ${res.status}).`,
      errorCode: json?.errorCode || 'MP_OAUTH_START_ERROR'
    };
  }
  return json;
}

export async function disconnectMp({ cuit = '', pin = '', isDemo = false } = {}) {
  if (estaEnModoDemo() || isDemo === true) {
    const demo = leerEstadoMpDemo();
    guardarEstadoMpDemo({ ...demo, connected: false });
    return { ok: true, demo: true, disconnected: true, mensaje: DEMO_SIMULATED_ACTION_MESSAGE };
  }

  const res = await fetch(`${obtenerMpApiBaseUrl()}/disconnect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim()
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    return {
      ok: false,
      error: json?.error || `No se pudo desconectar Mercado Pago (HTTP ${res.status}).`
    };
  }
  return json;
}

export async function fetchMpPayments({
  cuit = '',
  pin = '',
  refresh = false,
  days = 7,
  isDemo = false
} = {}) {
  if (estaEnModoDemo() || isDemo === true) {
    const demo = leerEstadoMpDemo();
    if (!demo.connected) {
      return { ok: true, demo: true, connected: false, payments: [], summary: resumirCobrosMpLocal([]) };
    }
    const payments = (Array.isArray(demo.payments) ? demo.payments : crearCobrosDemoMercadoPago()).map(
      normalizarCobroMpFrontend
    );
    return {
      ok: true,
      demo: true,
      connected: true,
      sandbox: true,
      payments,
      summary: resumirCobrosMpLocal(payments)
    };
  }

  const params = new URLSearchParams();
  if (refresh) params.set('refresh', '1');
  if (days) params.set('days', String(days));

  const res = await fetch(`${obtenerMpApiBaseUrl()}/payments?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'X-Portal-Cuit': cleanCUIT(cuit),
      'X-Portal-Pin': String(pin || '').trim()
    }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    return {
      ok: false,
      payments: [],
      error: json?.error || `No se pudieron leer los cobros (HTTP ${res.status}).`,
      errorCode: json?.errorCode || 'MP_PAYMENTS_ERROR'
    };
  }
  return {
    ...json,
    payments: (Array.isArray(json.payments) ? json.payments : []).map(normalizarCobroMpFrontend)
  };
}

export async function updateMpPaymentState({
  cuit = '',
  pin = '',
  paymentId = '',
  paymentIds = [],
  state = 'PENDIENTE',
  action = 'SET_STATE',
  cae = '',
  cbteNro = '',
  facturaAsociada = '',
  caeFactura = '',
  requestId = '',
  motivo = '',
  referenciaComprobante = '',
  reopenOnCreditNote = false,
  invoice = null,
  creditNote = null,
  isDemo = false
} = {}) {
  const actionUp = String(action || 'SET_STATE').trim().toUpperCase();
  const normalizedIds = Array.from(
    new Set(
      (Array.isArray(paymentIds) && paymentIds.length > 0 ? paymentIds : [paymentId])
        .map((x) => String(x || '').trim())
        .filter(Boolean)
    )
  );
  const targetId = normalizedIds[0] || String(paymentId || '').trim();
  const hasBatch = Array.isArray(paymentIds) && paymentIds.length > 0;
  const facturaAsociadaClean = String(
    facturaAsociada || creditNote?.facturaAsociada || ''
  ).trim();
  const caeFacturaClean = String(caeFactura || '').trim();

  if (estaEnModoDemo() || isDemo === true) {
    const demo = leerEstadoMpDemo();
    const list = Array.isArray(demo.payments) ? demo.payments : crearCobrosInicialesMpDemo();
    // Si llega REGISTER_CREDIT_NOTE desde Historial/Facturar sin paymentIds, resolver por índice inverso simulado
    let demoTargetIds = [...normalizedIds];
    if (
      actionUp === 'REGISTER_CREDIT_NOTE' &&
      demoTargetIds.length === 0 &&
      (facturaAsociadaClean || caeFacturaClean)
    ) {
      demoTargetIds = list
        .filter(
          (p) =>
            p.estado === 'FACTURADO' &&
            ((facturaAsociadaClean &&
              (String(p.cbteNro || '').trim() === facturaAsociadaClean ||
                String(p.invoice?.cbteNro || '').trim() === facturaAsociadaClean)) ||
              (caeFacturaClean &&
                (String(p.cae || '').trim() === caeFacturaClean ||
                  String(p.invoice?.cae || '').trim() === caeFacturaClean)))
        )
        .map((p) => String(p.id));
      if (demoTargetIds.length === 0) {
        return { ok: true, demo: true, count: 0, paymentStates: [] };
      }
    }
    const demoTargetId = demoTargetIds[0] || targetId;
    const existing = list.find((p) => String(p.id) === demoTargetId);

    if (actionUp === 'REGISTER_CREDIT_NOTE') {
      if (!existing || existing.estado !== 'FACTURADO') {
        return {
          ok: false,
          demo: true,
          errorCode: 'NOT_INVOICED',
          error: 'El cobro no tiene una Factura C activa.'
        };
      }
      // Expandir hermanos si la factura era agrupada
      const groupSet = new Set(demoTargetIds);
      for (const idItem of Array.from(groupSet)) {
        const found = list.find((p) => String(p.id) === idItem);
        if (Array.isArray(found?.invoice?.mpPaymentIds)) {
          for (const sib of found.invoice.mpPaymentIds) {
            const cleanSib = String(sib || '').trim();
            if (cleanSib) groupSet.add(cleanSib);
          }
        }
      }
      const groupIds = Array.from(groupSet);
      const shouldReopen =
        (reopenOnCreditNote === true || groupIds.length >= 2) &&
        creditNote?.estado !== 'PEDIDA';

      if (existing.creditNote?.estado === 'EMITIDA' && !shouldReopen) {
        const sameNc =
          (creditNote?.cae && existing.creditNote.cae === creditNote.cae) ||
          (creditNote?.cbteNro && existing.creditNote.cbteNro === creditNote.cbteNro);
        if (sameNc) {
          return { ok: true, demo: true, idempotent: true, paymentState: existing };
        }
        return {
          ok: false,
          demo: true,
          alreadyAnnulled: true,
          errorCode: 'ALREADY_ANNULLED',
          error: 'Esta factura ya fue anulada con una Nota de Crédito C.'
        };
      }
      const ncObj = {
        cbteTipo: 13,
        tipoComprobante: 'Nota de Crédito C',
        ...(creditNote || {}),
        estado: creditNote?.estado === 'PEDIDA' ? 'PEDIDA' : 'EMITIDA',
        facturaAsociada:
          creditNote?.facturaAsociada || existing.invoice?.cbteNro || existing.cbteNro || '',
        emitidaEn: new Date().toISOString()
      };
      const nowIso = new Date().toISOString();
      const updated = list.map((p) => {
        if (!groupSet.has(String(p.id))) return p;
        if (shouldReopen) {
          const prevEntry = {
            invoice: p.invoice || {
              cbteTipo: 11,
              cbteNro: p.cbteNro || '',
              cae: p.cae || ''
            },
            creditNote: ncObj,
            reopenedAt: nowIso
          };
          return {
            ...p,
            estado: 'PENDIENTE',
            cae: '',
            cbteNro: '',
            requestId: '',
            invoice: null,
            creditNote: null,
            previousInvoices: [...(p.previousInvoices || []), prevEntry]
          };
        }
        return { ...p, creditNote: ncObj };
      });
      guardarEstadoMpDemo({ ...demo, payments: updated });
      return {
        ok: true,
        demo: true,
        reopened: shouldReopen,
        count: groupIds.length,
        mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
        paymentState: {
          paymentId: targetId,
          state: shouldReopen ? 'PENDIENTE' : 'FACTURADO',
          creditNote: shouldReopen ? null : ncObj
        }
      };
    }

    if (actionUp === 'REOPEN_TO_PENDING') {
      if (existing?.estado === 'YA_FACTURADO' || existing?.estado === 'DESCARTADO') {
        const updated = list.map((p) =>
          String(p.id) === targetId
            ? {
                ...p,
                estado: 'PENDIENTE',
                referenciaComprobante: '',
                marcadoYaFacturadoEn: '',
                motivoDescarte: ''
              }
            : p
        );
        guardarEstadoMpDemo({ ...demo, payments: updated });
        return {
          ok: true,
          demo: true,
          mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
          paymentState: { paymentId: targetId, state: 'PENDIENTE' }
        };
      }

      if (
        !existing ||
        existing.estado !== 'FACTURADO' ||
        existing.creditNote?.estado !== 'EMITIDA'
      ) {
        return {
          ok: false,
          demo: true,
          errorCode: 'REOPEN_REQUIRES_CREDIT_NOTE',
          error:
            'Solo se puede devolver a pendientes un cobro cuya Factura C ya fue anulada con Nota de Crédito C.'
        };
      }
      const groupSet = new Set(normalizedIds);
      if (Array.isArray(existing.invoice?.mpPaymentIds)) {
        for (const sib of existing.invoice.mpPaymentIds) {
          const cleanSib = String(sib || '').trim();
          if (cleanSib) groupSet.add(cleanSib);
        }
      }
      const nowIso = new Date().toISOString();
      let lastPrevious = [];
      const updated = list.map((p) => {
        if (!groupSet.has(String(p.id))) return p;
        const historyEntry = {
          invoice: p.invoice || {
            cbteTipo: 11,
            cbteNro: p.cbteNro || '',
            cae: p.cae || ''
          },
          creditNote: p.creditNote || existing.creditNote,
          reopenedAt: nowIso
        };
        const previousInvoices = [...(p.previousInvoices || []), historyEntry];
        if (String(p.id) === targetId) lastPrevious = previousInvoices;
        return {
          ...p,
          estado: 'PENDIENTE',
          cae: '',
          cbteNro: '',
          requestId: '',
          invoice: null,
          creditNote: null,
          previousInvoices
        };
      });
      guardarEstadoMpDemo({ ...demo, payments: updated });
      return {
        ok: true,
        demo: true,
        mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
        paymentState: { paymentId: targetId, state: 'PENDIENTE', previousInvoices: lastPrevious }
      };
    }

    // Validación atómica para todos los IDs del lote antes de mutar
    const idSet = new Set(normalizedIds);
    for (const idItem of normalizedIds) {
      const cur = list.find((p) => String(p.id) === idItem);
      if (cur?.estado === 'FACTURADO' && state !== 'FACTURADO') {
        return {
          ok: false,
          demo: true,
          alreadyInvoiced: true,
          errorCode: 'ALREADY_INVOICED',
          error: 'Este cobro de Mercado Pago ya fue facturado anteriormente.'
        };
      }
      if (cur?.estado === 'FACTURADO' && state === 'FACTURADO') {
        const sameInvDemo =
          (cae && cur.cae && cae === cur.cae) ||
          (requestId && cur.requestId && requestId === cur.requestId) ||
          (!cae && !requestId);
        if (!sameInvDemo && cur.creditNote?.estado !== 'EMITIDA') {
          return {
            ok: false,
            demo: true,
            alreadyInvoiced: true,
            errorCode: 'ALREADY_INVOICED',
            error: `El cobro ${idItem} de Mercado Pago ya fue facturado anteriormente.`
          };
        }
      }
    }

    const nowIso = new Date().toISOString();
    const refClean =
      state === 'YA_FACTURADO' ? String(referenciaComprobante || '').trim().slice(0, 80) : '';
    const invoiceGroup =
      state === 'FACTURADO'
        ? { ...(invoice || {}), mpPaymentIds: normalizedIds }
        : null;

    const updated = list.map((p) => {
      if (!idSet.has(String(p.id))) return p;
      let carriedPrevDemo = Array.isArray(p.previousInvoices) ? [...p.previousInvoices] : [];
      if (p.estado === 'FACTURADO' && state === 'FACTURADO' && p.creditNote?.estado === 'EMITIDA') {
        const sameInv =
          (cae && p.cae && cae === p.cae) ||
          (requestId && p.requestId && requestId === p.requestId);
        if (!sameInv) {
          carriedPrevDemo = [
            ...carriedPrevDemo,
            {
              invoice: p.invoice || {
                cbteTipo: 11,
                cbteNro: p.cbteNro || '',
                cae: p.cae || ''
              },
              creditNote: p.creditNote,
              reopenedAt: nowIso
            }
          ];
        }
      }
      return {
        ...p,
        estado: state,
        cae: state === 'FACTURADO' ? cae || invoice?.cae || p.cae || '' : '',
        cbteNro: state === 'FACTURADO' ? cbteNro || invoice?.cbteNro || p.cbteNro || '' : '',
        requestId:
          state === 'FACTURADO' ? requestId || invoice?.requestId || p.requestId || '' : '',
        motivoDescarte: state === 'DESCARTADO' ? motivo || p.motivoDescarte || '' : '',
        referenciaComprobante: refClean,
        marcadoYaFacturadoEn: state === 'YA_FACTURADO' ? nowIso : '',
        invoice: state === 'FACTURADO' ? invoiceGroup : null,
        creditNote: state === 'FACTURADO' ? null : null,
        previousInvoices: carriedPrevDemo
      };
    });
    guardarEstadoMpDemo({ ...demo, payments: updated });
    return {
      ok: true,
      demo: true,
      count: normalizedIds.length,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
      paymentState: {
        paymentId: targetId,
        state,
        cae,
        cbteNro,
        requestId,
        referenciaComprobante: refClean,
        marcadoYaFacturadoEn: state === 'YA_FACTURADO' ? nowIso : '',
        invoice: invoiceGroup
      }
    };
  }

  const res = await fetch(`${obtenerMpApiBaseUrl()}/payments/state`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      paymentId: targetId || String(paymentId || '').trim(),
      ...(hasBatch ? { paymentIds: normalizedIds } : {}),
      action: actionUp,
      ...(actionUp === 'SET_STATE' ? { state } : {}),
      cae: cae || undefined,
      cbteNro: cbteNro || undefined,
      ...(facturaAsociadaClean ? { facturaAsociada: facturaAsociadaClean } : {}),
      ...(caeFacturaClean ? { caeFactura: caeFacturaClean } : {}),
      requestId: requestId || undefined,
      motivo: motivo || undefined,
      referenciaComprobante: referenciaComprobante || undefined,
      reopenOnCreditNote: reopenOnCreditNote || undefined,
      invoice: invoice || undefined,
      creditNote: creditNote || undefined
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    return {
      ok: false,
      alreadyInvoiced: Boolean(json?.alreadyInvoiced || json?.errorCode === 'ALREADY_INVOICED'),
      alreadyAnnulled: Boolean(json?.alreadyAnnulled || json?.errorCode === 'ALREADY_ANNULLED'),
      error: json?.error || `No se pudo actualizar el estado del cobro (HTTP ${res.status}).`,
      errorCode: json?.errorCode || 'MP_PAYMENT_STATE_ERROR'
    };
  }
  return json;
}

/* ========================================================================== */
/* BORRADORES Y COLA ANTI-CAÍDAS ARCA (CentroControlGR Redis / Modo Demo)     */
/* ========================================================================== */

function obtenerFacturasApiBaseUrl() {
  return String(PORTAL_FACTURAS_API_BASE_URL || DEFAULT_PORTAL_FACTURAS_API_BASE_URL).replace(
    /\/+$/,
    ''
  );
}

function esModoDemoFacturas(cuit, pin, isDemo) {
  return Boolean(isDemo || estaEnModoDemo() || esCredencialDemoReservada(cuit, pin));
}

function headersPortalFacturas(cuit, pin) {
  return {
    'Content-Type': 'application/json',
    'X-Portal-Cuit': cleanCUIT(cuit),
    'X-Portal-Pin': String(pin || '').trim()
  };
}

export async function listarBorradoresYColaFacturas({ cuit, pin, isDemo = false }) {
  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    const drafts = leerBorradoresDemo();
    const queue = leerColaArcaDemo().filter(
      (it) => it && it.status !== 'EMITIDA' && it.status !== 'CANCELADA'
    );
    return { ok: true, demo: true, drafts, queue };
  }

  try {
    const res = await fetch(`${obtenerFacturasApiBaseUrl()}/drafts`, {
      method: 'GET',
      headers: headersPortalFacturas(cuit, pin)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        drafts: [],
        queue: [],
        error: json?.error || `No se pudieron leer borradores/cola (HTTP ${res.status}).`
      };
    }
    return {
      ok: true,
      drafts: Array.isArray(json.drafts) ? json.drafts : [],
      queue: Array.isArray(json.queue) ? json.queue : []
    };
  } catch (err) {
    return {
      ok: false,
      drafts: [],
      queue: [],
      error: err?.message || 'Error de red consultando borradores y cola.'
    };
  }
}

export async function guardarBorradorFactura({ cuit, pin, id = '', payload = {}, isDemo = false }) {
  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    const nowIso = new Date().toISOString();
    const drafts = leerBorradoresDemo();
    const idFinal = String(id || '').trim() || `DRF-DEMO-${Date.now()}`;
    const idx = drafts.findIndex((d) => d.id === idFinal);
    const record = {
      id: idFinal,
      cuit: cleanCUIT(cuit) || DEMO_RESERVED_CREDENTIALS.cuit,
      payload,
      createdAt: idx >= 0 ? drafts[idx].createdAt : nowIso,
      updatedAt: nowIso
    };
    const next = idx >= 0 ? drafts.map((d, i) => (i === idx ? record : d)) : [record, ...drafts];
    guardarBorradoresDemo(next);
    return { ok: true, demo: true, draft: record, mensaje: DEMO_SIMULATED_ACTION_MESSAGE };
  }

  const res = await fetch(`${obtenerFacturasApiBaseUrl()}/drafts`, {
    method: 'POST',
    headers: headersPortalFacturas(cuit, pin),
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      id: id || undefined,
      payload
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || `No se pudo guardar el borrador (HTTP ${res.status}).`);
  }
  return json;
}

export async function eliminarBorradorFactura({ cuit, pin, id, isDemo = false }) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Falta id de borrador.' };

  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    const next = leerBorradoresDemo().filter((d) => d.id !== targetId);
    guardarBorradoresDemo(next);
    return { ok: true, demo: true, deleted: true, id: targetId };
  }

  const res = await fetch(
    `${obtenerFacturasApiBaseUrl()}/drafts?id=${encodeURIComponent(targetId)}`,
    {
      method: 'DELETE',
      headers: headersPortalFacturas(cuit, pin),
      body: JSON.stringify({
        cuit: cleanCUIT(cuit),
        pin: String(pin || '').trim(),
        id: targetId
      })
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || `No se pudo eliminar el borrador (HTTP ${res.status}).`);
  }
  return json;
}

export async function encolarFacturaArca({
  cuit,
  pin,
  clientRequestId = '',
  payload = {},
  lastError = '',
  isDemo = false
}) {
  const reqId = String(clientRequestId || '').trim() || generarClientRequestId();

  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    const nowIso = new Date().toISOString();
    const queue = leerColaArcaDemo();
    const existing = queue.find((it) => it.clientRequestId === reqId);
    const record = {
      clientRequestId: reqId,
      cuit: cleanCUIT(cuit) || DEMO_RESERVED_CREDENTIALS.cuit,
      status: 'EN_COLA_ARCA',
      payload,
      attempts: existing ? Number(existing.attempts || 0) + 1 : 1,
      maxAttempts: 20,
      createdAt: existing ? existing.createdAt : nowIso,
      updatedAt: nowIso,
      lastAttemptAt: nowIso,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      lastError:
        lastError || 'ARCA no respondió en este momento (simulación Demo).',
      hadAmbiguousTimeout: true,
      result: null
    };
    const next = [record, ...queue.filter((it) => it.clientRequestId !== reqId)];
    guardarColaArcaDemo(next);
    return { ok: true, demo: true, queueItem: record };
  }

  const res = await fetch(`${obtenerFacturasApiBaseUrl()}/queue`, {
    method: 'POST',
    headers: headersPortalFacturas(cuit, pin),
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      action: 'ENQUEUE',
      clientRequestId: reqId,
      payload,
      lastError: lastError || undefined,
      hadAmbiguousTimeout: true
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || `No se pudo encolar la factura (HTTP ${res.status}).`);
  }
  return json;
}

export async function reintentarFacturaColaArca({
  cuit,
  pin,
  clientRequestId,
  isDemo = false
}) {
  const reqId = String(clientRequestId || '').trim();
  if (!reqId) throw new Error('Falta clientRequestId.');

  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    const queue = leerColaArcaDemo();
    const item = queue.find((it) => it.clientRequestId === reqId);
    if (!item) {
      return { ok: false, demo: true, status: 'VALIDATION_ERROR', message: 'Ítem no encontrado en cola Demo.' };
    }
    if (item.status === 'EMITIDA' && item.result) {
      return {
        ok: true,
        demo: true,
        status: 'EMITIDA',
        idempotent: true,
        clientRequestId: reqId,
        ...item.result,
        queueItem: item
      };
    }

    const resInv = await requestInvoice({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      payload: {
        ...(item.payload || {}),
        isDemo: true,
        emitirDemoConCae: true,
        requestId: reqId
      }
    });

    const result = {
      cbteTipo: 11,
      ptoVta: Number(item.payload?.puntoVenta) || 2,
      nroComprobante: Number((String(resInv.nroFormateado || '').split('-')[1] || 1)),
      nroFormateado: resInv.nroFormateado || '00002-00000099',
      cae: resInv.cae || '',
      caeVto: resInv.vtoCae || '',
      emittedAt: new Date().toISOString()
    };

    const nextQueue = queue.map((it) =>
      it.clientRequestId === reqId
        ? {
            ...it,
            status: 'EMITIDA',
            attempts: Number(it.attempts || 0) + 1,
            lastAttemptAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            lastError: '',
            result
          }
        : it
    );
    guardarColaArcaDemo(nextQueue);

    if (item.payload?.mpPaymentId) {
      await updateMpPaymentState({
        cuit: DEMO_RESERVED_CREDENTIALS.cuit,
        pin: DEMO_RESERVED_CREDENTIALS.pin,
        paymentId: item.payload.mpPaymentId,
        state: 'FACTURADO',
        cae: result.cae,
        cbteNro: result.nroFormateado,
        requestId: reqId,
        isDemo: true
      }).catch(() => {});
    }

    return {
      ok: true,
      demo: true,
      status: 'EMITIDA',
      clientRequestId: reqId,
      ...result,
      portalData: resInv.portalData,
      item: resInv.item,
      message: `Modo Demo: factura emitida desde cola con CAE simulado ${result.cae}.`
    };
  }

  const res = await fetch(`${obtenerFacturasApiBaseUrl()}/queue`, {
    method: 'POST',
    headers: headersPortalFacturas(cuit, pin),
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      action: 'RETRY',
      clientRequestId: reqId
    })
  });
  const json = await res.json().catch(() => ({}));
  return json;
}

export async function cancelarFacturaColaArca({ cuit, pin, clientRequestId, isDemo = false }) {
  const reqId = String(clientRequestId || '').trim();
  if (!reqId) throw new Error('Falta clientRequestId.');

  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    const queue = leerColaArcaDemo();
    const next = queue.map((it) =>
      it.clientRequestId === reqId
        ? { ...it, status: 'CANCELADA', updatedAt: new Date().toISOString() }
        : it
    );
    guardarColaArcaDemo(next);
    return { ok: true, demo: true, clientRequestId: reqId };
  }

  const res = await fetch(`${obtenerFacturasApiBaseUrl()}/queue`, {
    method: 'POST',
    headers: headersPortalFacturas(cuit, pin),
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      action: 'CANCEL',
      clientRequestId: reqId
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || `No se pudo cancelar de la cola (HTTP ${res.status}).`);
  }
  return json;
}

// ---------------------------------------------------------------------------
// Importación y consulta de Historial ARCA (últimos 12 meses, sin Clave Fiscal)
// ---------------------------------------------------------------------------

export async function obtenerHistorialArcaFacturas({ cuit, pin, isDemo = false }) {
  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    const demo = leerHistorialArcaDemo();
    return {
      ok: true,
      demo: true,
      comprobantes: demo.comprobantes,
      ultimaImportacion: demo.meta,
      resumen12Meses: null
    };
  }

  try {
    const res = await fetch(`${obtenerFacturasApiBaseUrl()}/history`, {
      method: 'GET',
      headers: headersPortalFacturas(cuit, pin),
      cache: 'no-store'
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        comprobantes: [],
        ultimaImportacion: null,
        error: json?.error || `HTTP ${res.status}`
      };
    }
    return {
      ok: true,
      comprobantes: Array.isArray(json.comprobantes) ? json.comprobantes : [],
      resumen12Meses: json.resumen12Meses || null,
      ultimaImportacion: json.ultimaImportacion || null
    };
  } catch (err) {
    return {
      ok: false,
      comprobantes: [],
      ultimaImportacion: null,
      error: err?.message || 'Error de red leyendo historial ARCA.'
    };
  }
}

export async function sincronizarHistorialArcaWsfe({
  cuit,
  pin,
  ptoVta = null,
  cbteTipos = [11, 12, 13],
  cursor = null,
  maxPorLote = 15,
  isDemo = false,
  ventasApp = []
}) {
  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    await esperar(450);
    return simularImportacionArcaDemo({
      modo: 'WSFE_SYNC',
      ventasApp,
      cuit
    });
  }

  const res = await fetch(`${obtenerFacturasApiBaseUrl()}/import/wsfe`, {
    method: 'POST',
    headers: headersPortalFacturas(cuit, pin),
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      ...(ptoVta ? { ptoVta: Number(ptoVta) } : {}),
      cbteTipos,
      cursor,
      maxPorLote
    })
  });
  const json = await res.json().catch(() => ({}));
  return {
    ...json,
    httpStatus: res.status
  };
}

export async function importarArchivoHistorialArca({
  cuit,
  pin,
  file = null,
  isDemo = false,
  ventasApp = []
}) {
  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    await esperar(400);
    return simularImportacionArcaDemo({
      modo: 'ARCA_CSV',
      ventasApp,
      cuit
    });
  }

  if (!file) {
    return { ok: false, error: 'Seleccioná un archivo CSV o XLSX de ARCA.' };
  }

  const fd = new FormData();
  fd.append('file', file);
  fd.append('cuit', cleanCUIT(cuit));
  fd.append('pin', String(pin || '').trim());

  const res = await fetch(`${obtenerFacturasApiBaseUrl()}/import/file`, {
    method: 'POST',
    headers: {
      'X-Portal-Cuit': cleanCUIT(cuit),
      'X-Portal-Pin': String(pin || '').trim()
    },
    body: fd
  });
  const json = await res.json().catch(() => ({}));
  return {
    ...json,
    httpStatus: res.status
  };
}

export async function limpiarHistorialArcaImportado({ cuit, pin, origen = '', isDemo = false }) {
  if (esModoDemoFacturas(cuit, pin, isDemo)) {
    limpiarHistorialArcaDemo();
    return { ok: true, demo: true, comprobantes: [], eliminados: 0 };
  }

  const res = await fetch(`${obtenerFacturasApiBaseUrl()}/history`, {
    method: 'DELETE',
    headers: headersPortalFacturas(cuit, pin),
    body: JSON.stringify({
      cuit: cleanCUIT(cuit),
      pin: String(pin || '').trim(),
      ...(origen ? { origen } : {})
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json?.error || `No se pudo limpiar el historial (HTTP ${res.status}).`);
  }
  return json;
}
