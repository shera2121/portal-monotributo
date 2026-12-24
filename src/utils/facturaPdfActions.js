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

/**
 * Reutiliza generarComprobantePDF con el diseño personalizado y QR ARCA del cliente.
 * Soporta tanto Factura C (COD. 011) como Nota de Crédito C (COD. 013).
 */
export async function generarPdfComprobanteDesdeVenta({
  item = {},
  cliente = null,
  permiteDisenoFactura = false
}) {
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
  const nroFinal = String(item.numeroComprobante || item.cbteNro || '00001-00000001').trim();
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
  permiteDisenoFactura = false
}) {
  const { blob, filename } = await generarPdfComprobanteDesdeVenta({
    item,
    cliente,
    permiteDisenoFactura
  });
  descargarBlob(blob, filename);
  return { filename };
}

/**
 * Comparte el PDF por Web Share API (móvil/PWA) cuando el navegador admite archivos;
 * si no lo admite, abre enlace wa.me con el resumen del comprobante, monto y CAE.
 */
export async function compartirComprobantePorWhatsApp({
  item = {},
  cliente = null,
  permiteDisenoFactura = false
}) {
  const esNc = esNotaDeCreditoComprobante(item) || Number(item?.cbteTipo) === 13;
  const titulo = `${item.tipoComprobante || (esNc ? 'Nota de Crédito C' : 'Factura C')} ${
    item.numeroComprobante || item.cbteNro || ''
  }`.trim();
  const texto = construirTextoResumenWhatsApp(item, cliente);

  let blob = null;
  let filename = `${titulo.replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`;
  try {
    const resPdf = await generarPdfComprobanteDesdeVenta({
      item,
      cliente,
      permiteDisenoFactura
    });
    blob = resPdf.blob;
    filename = resPdf.filename;
  } catch {
    blob = null;
  }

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
        return { shared: true, method: 'native-file', filename };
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
    return { shared: true, method: 'whatsapp-url', waUrl, filename };
  }

  return compartirDocumento({ titulo, texto, blob, nombreArchivo: filename });
}
