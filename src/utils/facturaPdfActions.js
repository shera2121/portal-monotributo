/**
 * Utilidades reutilizables para generar PDF, descargar y compartir por WhatsApp
 * una Factura C o Nota de Crédito C ya emitida, usando el motor existente
 * (generarComprobantePDF + diseño personalizado + QR ARCA).
 */

import {
  extraerVtoCae,
  formatARS,
  formatCUIT,
  formatFechaAR,
  getHoyISO
} from './fiscalCalculations.js';
import { compartirDocumento, descargarBlob } from './documentHelpers.js';
import { fetchPdfRealPedidoCore } from './coreOperativoClient.js';
import { leerJsonSeguro } from './storage.js';
import {
  esNotaDeCreditoComprobante,
  extraerFacturaAsociadaDeVenta
} from './flujoComercial.js';
import {
  leerDisenoEfectivoCliente,
  leerItemsFacturaLocal,
  leerMetaFacturaLocal
} from './marcaDiseno.js';
import { generarComprobantePDF } from './pdfComprobante.js';

/**
 * Construye el texto breve para compartir un comprobante por WhatsApp (fallback wa.me).
 */
export function construirTextoResumenWhatsApp(item = {}, cliente = null) {
  const esNc = esNotaDeCreditoComprobante(item) || Number(item?.cbteTipo) === 13;
  const tipo = item?.tipoComprobante || (esNc ? 'Nota de Crédito C' : 'Factura C');
  const nro = String(item?.numeroComprobante || item?.cbteNro || '').trim();
  const titulo = nro ? `${tipo} ${nro}` : tipo;
  const partes = [titulo];
  if (cliente?.Cliente) partes.push(`Emisor: ${cliente.Cliente}`);
  if (item?.fecha) partes.push(`Fecha: ${formatFechaAR(item.fecha)}`);
  if (Number(item?.importe) > 0) partes.push(`Importe: ${formatARS(item.importe)}`);
  if (item?.cae) partes.push(`CAE: ${item.cae}`);
  const vto = extraerVtoCae(item);
  if (vto) partes.push(`Vto. CAE: ${formatFechaAR(vto)}`);
  const facAsoc = esNc ? item?.facturaAsociada || extraerFacturaAsociadaDeVenta(item) : '';
  if (facAsoc) partes.push(`Anula Factura C: ${facAsoc}`);
  return partes.join(' • ');
}

/**
 * Devuelve la URL wa.me con el resumen del comprobante listo para enviar.
 */
export function construirUrlWhatsAppComprobante(item = {}, cliente = null) {
  const texto = construirTextoResumenWhatsApp(item, cliente);
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

const SESSION_STORAGE_KEY = 'gr_portal_session_v2';
export const MENSAJE_ERROR_PDF_DRIVE =
  'No se pudo descargar el PDF original desde Drive. Reintentá.';

function resolverCredencialesCoreCliente(sesion = null, cliente = null) {
  const guardada = leerJsonSeguro(SESSION_STORAGE_KEY, null);
  const cuit = String(sesion?.cuit || cliente?.CUIT || guardada?.cuit || '')
    .replace(/\D/g, '');
  const pin = String(
    sesion?.pin || cliente?.PIN || cliente?.Chat_ID || guardada?.pin || ''
  ).trim();
  const token = String(sesion?.token || '').trim();
  return { cuit, pin, token };
}

function construirNombreArchivoReal(item = {}) {
  const esNc = esNotaDeCreditoComprobante(item) || Number(item?.cbteTipo) === 13;
  const prefix = esNc ? 'NC_C' : 'Factura_C';
  const nroFmt =
    String(item?.numeroComprobante || '').trim() ||
    (item?.ptoVta && item?.nroComprobante
      ? `${String(item.ptoVta).padStart(5, '0')}-${String(item.nroComprobante).padStart(8, '0')}`
      : '') ||
    String(item?.corePedidoId || item?.pedidoCoreId || item?.id || 'comprobante').slice(0, 12);
  return `${prefix}_${nroFmt.replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`;
}

/**
 * Regla estricta Fase 3 / Hotfix 3.1 (fin de `_Diseñada.pdf` con numeración ficticia):
 * - Si el pedido tiene `pdfDriveId` / `pdfUrlReal` / `pdfProxyPath` (todas las facturas
 *   `MANUAL_PLAN_B` despachadas por el estudio): usar SIEMPRE el PDF real desde Drive/proxy.
 * - Si el pedido está `PENDIENTE` (o no tiene PDF real ni CAE+número reales emitidos por ARCA):
 *   bloquear la generación local y mostrar "Pendiente de emisión por el estudio".
 * - Solo habilitar el generador local A4/Ticket para comprobantes `WSFE_AUTO` con `cae`
 *   y `numeroComprobante` reales (jamás rellenar con `00001-00000001`).
 */
export function resolverAccionPdfComprobante(item = {}) {
  const estCore = String(item?.estadoCore || item?.estado || '').trim().toUpperCase();
  const esPendiente =
    Boolean(item?.esPendienteEstudio) ||
    estCore === 'PENDIENTE' ||
    estCore === 'SOLICITADA' ||
    estCore.includes('PENDIENTE');

  const pdfUrlReal = String(item?.pdfUrlReal || item?.pdfUrl || '').trim();
  const pdfDriveId = String(item?.pdfDriveId || item?.pdf_drive_id || '').trim();
  const pedidoCoreId = String(item?.corePedidoId || item?.pedidoCoreId || item?.id || '').trim();
  const pdfProxyPath = String(
    item?.pdfProxyPath ||
      ((pdfDriveId || pdfUrlReal) && pedidoCoreId ? `/api/portal/core/pedidos/${pedidoCoreId}/pdf` : '')
  ).trim();
  const tienePdfReal = Boolean(item?.tienePdfReal || pdfDriveId || pdfUrlReal);

  if (tienePdfReal) {
    return {
      modo: 'PDF_REAL_DRIVE',
      pedidoId: pedidoCoreId,
      pdfDriveId,
      pdfUrlReal,
      pdfProxyPath
    };
  }

  const esManualPlanB =
    Boolean(item?.esManualPlanB) ||
    String(item?.origen || '').trim().toUpperCase() === 'MANUAL_PLAN_B';

  const caeClean = String(item?.cae || '').replace(/\D/g, '');
  const nroClean = String(item?.numeroComprobante || item?.cbteNro || '').trim();
  const tieneCaeYNroReal =
    caeClean.length >= 10 &&
    Boolean(nroClean) &&
    !/^(S\/N|PENDIENTE|00001-00000001)$/i.test(nroClean);

  if (esPendiente || esManualPlanB || !tieneCaeYNroReal) {
    return {
      modo: 'PENDIENTE_ESTUDIO',
      mensaje: 'Pendiente de emisión por el estudio.'
    };
  }

  return {
    modo: 'GENERADOR_LOCAL_WSFE'
  };
}

/**
 * Punto único y obligatorio para obtener el Blob PDF de cualquier Factura C / NC C:
 * - Para `PDF_REAL_DRIVE`: descarga vía `fetch` autenticado a `/api/portal/core/pedidos/[id]/pdf`.
 *   Ante cualquier fallo devuelve error claro (FAIL-CLOSED, NUNCA cae a `_Diseñada.pdf`).
 * - Para `PENDIENTE_ESTUDIO`: bloquea con mensaje claro.
 * - Para `GENERADOR_LOCAL_WSFE`: invoca `generarPdfComprobanteDesdeVenta` (solo con CAE + número reales).
 */
export async function obtenerBlobPdfComprobante({
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  sesion = null,
  download = false,
  fetchImpl = undefined,
  coreApiUrl = undefined
}) {
  const accion = resolverAccionPdfComprobante(item);
  if (accion.modo === 'PENDIENTE_ESTUDIO') {
    throw new Error(accion.mensaje);
  }

  if (accion.modo === 'PDF_REAL_DRIVE') {
    const creds = resolverCredencialesCoreCliente(sesion, cliente);
    if (!accion.pedidoId || creds.cuit.length !== 11 || (!creds.pin && !creds.token)) {
      throw new Error(MENSAJE_ERROR_PDF_DRIVE);
    }
    const realRes = await fetchPdfRealPedidoCore({
      pedidoId: accion.pedidoId,
      cuit: creds.cuit,
      pin: creds.pin,
      token: creds.token,
      download,
      fallbackFilename: construirNombreArchivoReal(item),
      coreApiUrl,
      ...(fetchImpl ? { fetchImpl } : {})
    });
    if (!realRes.ok || !realRes.blob) {
      throw new Error(MENSAJE_ERROR_PDF_DRIVE);
    }
    return {
      blob: realRes.blob,
      filename: realRes.filename || construirNombreArchivoReal(item),
      source: 'PDF_REAL_DRIVE'
    };
  }

  const { blob, filename } = await generarPdfComprobanteDesdeVenta({
    item,
    cliente,
    permiteDisenoFactura
  });
  return { blob, filename, source: 'GENERADOR_LOCAL_WSFE' };
}

/**
 * Reutiliza generarComprobantePDF con el diseño personalizado y QR ARCA del cliente.
 * Soporta tanto Factura C (COD. 011) como Nota de Crédito C (COD. 013).
 * Prohibido generar `_Diseñada.pdf` para pedidos pendientes, `PDF_REAL_DRIVE` o sin CAE/número real.
 */
export async function generarPdfComprobanteDesdeVenta({
  item = {},
  cliente = null,
  permiteDisenoFactura = false
}) {
  const accion = resolverAccionPdfComprobante(item);
  if (accion.modo === 'PENDIENTE_ESTUDIO') {
    throw new Error(accion.mensaje);
  }
  if (accion.modo === 'PDF_REAL_DRIVE') {
    throw new Error(MENSAJE_ERROR_PDF_DRIVE);
  }
  const diseno = leerDisenoEfectivoCliente(cliente?.CUIT, cliente, permiteDisenoFactura);
  const metaGuardada = leerMetaFacturaLocal(cliente?.CUIT, {
    cae: item.cae,
    numeroComprobante: item.numeroComprobante || item.cbteNro,
    id: item.id
  });
  const itemsGuardados =
    Array.isArray(item.items) && item.items.length > 0
      ? item.items
      : leerItemsFacturaLocal(cliente?.CUIT, {
          cae: item.cae,
          numeroComprobante: item.numeroComprobante || item.cbteNro,
          id: item.id
        });

  const esNc = esNotaDeCreditoComprobante(item) || Number(item?.cbteTipo) === 13;
  const nroFinal = String(item.numeroComprobante || item.cbteNro || '').trim();
  if (!nroFinal) {
    throw new Error('Falta número de comprobante real para generar el PDF.');
  }
  const ptoVtaFinal =
    Number(item.puntoVenta || item.ptoVta) ||
    Number((nroFinal.match(/^(\d{1,5})-/) || [])[1]) ||
    Number(cliente?.Punto_Venta) ||
    1;

  const itemsFinal =
    itemsGuardados && itemsGuardados.length > 0
      ? itemsGuardados
      : [
          {
            descripcion:
              item.descripcion ||
              item.tipoComprobante ||
              (esNc ? 'Anulación de comprobante' : 'Venta / Servicio'),
            cantidad: 1,
            precioUnitario: Number(item.importe) || 0
          }
        ];

  const docDig = String(
    item.receptorDocumento ||
      (item.docNro > 0 ? item.docNro : '') ||
      metaGuardada?.receptorDocumento ||
      (metaGuardada?.docNro > 0 ? metaGuardada.docNro : '') ||
      ''
  ).replace(/\D/g, '');
  const docTipoFinal =
    Number(item.docTipo || metaGuardada?.docTipo) ||
    (docDig.length === 11 ? 80 : docDig.length >= 7 && docDig.length <= 8 ? 96 : 99);
  const docNroFinal =
    docTipoFinal === 99 ? 0 : Number(docDig || item.docNro || metaGuardada?.docNro || 0);

  const nombreItem = String(item.receptorNombre || '').trim();
  const nombreFinal =
    nombreItem && !(docTipoFinal === 80 && /^consumidor final$/i.test(nombreItem))
      ? nombreItem
      : metaGuardada?.receptorNombre ||
        (docTipoFinal === 80 && docDig
          ? `CUIT ${formatCUIT(docDig)}`
          : item.receptorTipo || 'Consumidor Final');

  const condIvaRec =
    item.condicionIvaTexto ||
    item.condicionIvaDescripcion ||
    item.condicionIva ||
    metaGuardada?.condicionIvaDescripcion ||
    (docTipoFinal === 80 ? 'Responsable Monotributo' : 'Consumidor Final');
  const condIvaIdRec =
    item.condicionIvaReceptorId ||
    metaGuardada?.condicionIvaReceptorId ||
    (docTipoFinal === 99 ? 5 : null);

  const conceptoFinal = item.concepto || metaGuardada?.concepto || 'Servicios';
  const conceptoCodigoFinal =
    Number(item.conceptoCodigo || metaGuardada?.conceptoCodigo) ||
    (conceptoFinal === 'Productos' ? 1 : 2);
  const vtoCaeFinal = extraerVtoCae(item) || extraerVtoCae(metaGuardada) || '';
  const facAsoc = esNc ? item.facturaAsociada || extraerFacturaAsociadaDeVenta(item) || '' : '';

  return generarComprobantePDF({
    tipo: 'FACTURA',
    cliente,
    receptor: {
      nombre: nombreFinal,
      documento: docNroFinal > 0 ? String(docNroFinal) : '',
      domicilio: item.receptorDomicilio || metaGuardada?.receptorDomicilio || '',
      condicionIva: condIvaRec,
      condicionIvaReceptorId: condIvaIdRec
    },
    items: itemsFinal,
    observaciones:
      item.observacion || item.motivo || (esNc && facAsoc ? `Anula Factura C ${facAsoc}` : ''),
    arcaData: {
      tipoComprobante: item.tipoComprobante || (esNc ? 'Nota de Crédito C' : 'Factura C'),
      cbteTipo: esNc ? 13 : Number(item.cbteTipo || metaGuardada?.cbteTipo || 11),
      ...(esNc
        ? {
            letra: 'C',
            codigoTipo: '013',
            tituloComprobante: 'NOTA DE CRÉDITO'
          }
        : {}),
      numeroComprobante: nroFinal,
      facturaAsociada: facAsoc,
      ...(item.cbtesAsoc ? { cbtesAsoc: item.cbtesAsoc } : {}),
      puntoVenta: ptoVtaFinal,
      fecha: item.fecha || getHoyISO(),
      concepto: conceptoFinal,
      conceptoCodigo: conceptoCodigoFinal,
      fechaDesde: item.fechaDesde || metaGuardada?.fechaDesde || '',
      fechaHasta: item.fechaHasta || metaGuardada?.fechaHasta || '',
      condicionVenta: item.condicionVenta || metaGuardada?.condicionVenta || '',
      condicionIvaReceptorId: condIvaIdRec,
      condicionIvaTexto: condIvaRec,
      condicionIvaDescripcion: condIvaRec,
      docTipo: docTipoFinal,
      docNro: docNroFinal,
      cae: item.cae || metaGuardada?.cae || '',
      vtoCae: vtoCaeFinal,
      caeVto: vtoCaeFinal
    },
    diseno
  });
}

export async function descargarPdfComprobanteDesdeVenta({
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  sesion = null,
  fetchImpl = undefined,
  coreApiUrl = undefined
}) {
  const { blob, filename, source } = await obtenerBlobPdfComprobante({
    item,
    cliente,
    permiteDisenoFactura,
    sesion,
    download: true,
    fetchImpl,
    coreApiUrl
  });
  descargarBlob(blob, filename);
  return { filename, source };
}

export async function verPdfComprobanteDesdeVenta({
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  sesion = null,
  fetchImpl = undefined,
  coreApiUrl = undefined
}) {
  const { blob, filename, source } = await obtenerBlobPdfComprobante({
    item,
    cliente,
    permiteDisenoFactura,
    sesion,
    download: false,
    fetchImpl,
    coreApiUrl
  });
  if (typeof window !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (win) {
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignorar
        }
      }, 60_000);
      return { opened: true, filename, source };
    }
    URL.revokeObjectURL(url);
  }
  descargarBlob(blob, filename);
  return { opened: false, filename, source };
}

/**
 * Comparte el PDF por Web Share API (móvil/PWA) cuando el navegador admite archivos;
 * si no lo admite, abre enlace wa.me con el resumen del comprobante, monto y CAE.
 * Para comprobantes con PDF real en Drive, descarga ese PDF real de forma fail-closed
 * sin invocar jamás `_Diseñada.pdf`.
 */
export async function compartirComprobantePorWhatsApp({
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  sesion = null,
  fetchImpl = undefined,
  coreApiUrl = undefined
}) {
  const esNc = esNotaDeCreditoComprobante(item) || Number(item?.cbteTipo) === 13;
  const titulo = `${item.tipoComprobante || (esNc ? 'Nota de Crédito C' : 'Factura C')} ${
    item.numeroComprobante || item.cbteNro || ''
  }`.trim();
  const texto = construirTextoResumenWhatsApp(item, cliente);

  const { blob, filename, source } = await obtenerBlobPdfComprobante({
    item,
    cliente,
    permiteDisenoFactura,
    sesion,
    download: false,
    fetchImpl,
    coreApiUrl
  });

  try {
    if (
      blob &&
      typeof File !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      const file = new File([blob], filename, { type: blob.type || 'application/pdf' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: titulo, text: texto, files: [file] });
        return { shared: true, method: 'native-file', filename, source };
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { shared: false, cancelled: true };
    }
  }

  const waUrl = construirUrlWhatsAppComprobante(item, cliente);
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    return { shared: true, method: 'whatsapp-url', waUrl, filename, source };
  }

  return compartirDocumento({ titulo, texto, blob, nombreArchivo: filename });
}
