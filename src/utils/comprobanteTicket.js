import { jsPDF } from 'jspdf';
import { DEMO_FORMATO_COMPROBANTE_KEY } from '../lib/demoMockData.ts';
import {
  cleanCUIT,
  extraerVtoCae,
  formatARS,
  formatCUIT,
  formatFechaAR,
  getHoyISO
} from './fiscalCalculations.js';
import { descargarBlob } from './documentHelpers.js';
import {
  construirTextoResumenWhatsApp,
  construirUrlWhatsAppComprobante,
  descargarPdfComprobanteDesdeVenta,
  generarPdfComprobanteDesdeVenta,
  obtenerBlobPdfComprobante,
  resolverAccionPdfComprobante,
  verPdfComprobanteDesdeVenta
} from './facturaPdfActions.js';
import {
  esNotaDeCreditoComprobante,
  extraerFacturaAsociadaDeVenta
} from './flujoComercial.js';
import {
  leerDisenoEfectivoCliente,
  leerItemsFacturaLocal,
  leerMetaFacturaLocal
} from './marcaDiseno.js';
import {
  generarQrArcaDataUrl,
  parsearPtoVtaYNro,
  resolverMetadatosArca
} from './pdfComprobante.js';

export const FORMATO_COMPROBANTE = {
  A4: 'A4',
  TICKET_80: 'TICKET_80',
  TICKET_58: 'TICKET_58'
};

const PREFERENCIA_DEFAULT = {
  formato: FORMATO_COMPROBANTE.A4,
  mostrarLogoEnTicket: true
};

function normalizarFormato(raw) {
  const up = String(raw || '').trim().toUpperCase();
  if (up === FORMATO_COMPROBANTE.TICKET_58 || up === '58') return FORMATO_COMPROBANTE.TICKET_58;
  if (up === FORMATO_COMPROBANTE.TICKET_80 || up === '80') return FORMATO_COMPROBANTE.TICKET_80;
  return FORMATO_COMPROBANTE.A4;
}

export function anchoMmDesdeFormato(formato) {
  return normalizarFormato(formato) === FORMATO_COMPROBANTE.TICKET_58 ? 58 : 80;
}

function keyPreferenciaFormato(cuit, isDemo = false) {
  if (isDemo) return DEMO_FORMATO_COMPROBANTE_KEY;
  const c = cleanCUIT(cuit) || 'default';
  return `gr_formato_comprobante_v1_${c}`;
}

function getStorageForMode(isDemo = false) {
  try {
    if (typeof window === 'undefined') return null;
    return isDemo ? window.sessionStorage || null : window.localStorage || null;
  } catch {
    return null;
  }
}

export function leerPreferenciaFormatoComprobante(cuit, isDemo = false) {
  const st = getStorageForMode(isDemo);
  if (!st) return { ...PREFERENCIA_DEFAULT };
  try {
    const raw = st.getItem(keyPreferenciaFormato(cuit, isDemo));
    if (!raw) return { ...PREFERENCIA_DEFAULT };
    const parsed = JSON.parse(raw);
    return {
      formato: normalizarFormato(parsed?.formato),
      mostrarLogoEnTicket:
        parsed?.mostrarLogoEnTicket !== undefined ? Boolean(parsed.mostrarLogoEnTicket) : true
    };
  } catch {
    return { ...PREFERENCIA_DEFAULT };
  }
}

export function guardarPreferenciaFormatoComprobante(cuit, pref = {}, isDemo = false) {
  const actual = leerPreferenciaFormatoComprobante(cuit, isDemo);
  const next = {
    formato: pref.formato !== undefined ? normalizarFormato(pref.formato) : actual.formato,
    mostrarLogoEnTicket:
      pref.mostrarLogoEnTicket !== undefined
        ? Boolean(pref.mostrarLogoEnTicket)
        : actual.mostrarLogoEnTicket
  };
  const st = getStorageForMode(isDemo);
  if (st) {
    try {
      st.setItem(keyPreferenciaFormato(cuit, isDemo), JSON.stringify(next));
    } catch {
      // Ignorar cuota de almacenamiento
    }
  }
  return next;
}

/**
 * Convierte un dataURL de imagen a escala de grises de alto contraste para impresión térmica B/N.
 * En entornos sin DOM/Canvas (tests Node) devuelve null sin fallar.
 */
function convertirLogoEscalaGrises(dataUrl) {
  return new Promise((resolve) => {
    if (
      !dataUrl ||
      typeof Image === 'undefined' ||
      typeof document === 'undefined' ||
      typeof document.createElement !== 'function'
    ) {
      resolve(null);
      return;
    }
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 2000);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 0;
        const h = img.naturalHeight || img.height || 0;
        if (!w || !h) {
          finish(null);
          return;
        }
        const maxW = 240;
        const scale = w > maxW ? maxW / w : 1;
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        const imgData = ctx.getImageData(0, 0, cw, ch);
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          // Alto contraste térmico: blanco limpio o gris/negro nítido
          const bw = lum > 205 ? 255 : Math.max(0, Math.round((lum - 40) * 1.15));
          data[i] = bw;
          data[i + 1] = bw;
          data[i + 2] = bw;
        }
        ctx.putImageData(imgData, 0, 0);
        finish({ dataUrl: canvas.toDataURL('image/png'), w: cw, h: ch });
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = dataUrl;
  });
}

function codigoCortoArchivo(metaArca) {
  if (metaArca.codigo === '013') return `NC${metaArca.letra}`;
  if (metaArca.codigo === '012') return `ND${metaArca.letra}`;
  return `F${metaArca.letra}`;
}

export function construirDatosTicketComprobante({
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  mostrarLogoEnTicket = true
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
  const esNd = Number(item?.cbteTipo) === 12 || /d[eé]bito/i.test(String(item?.tipoComprobante || ''));
  const tipoStr =
    item.tipoComprobante ||
    (esNc ? 'Nota de Crédito C' : esNd ? 'Nota de Débito C' : 'Factura C');
  const metaArca = resolverMetadatosArca(tipoStr, {
    letra: 'C',
    codigoTipo: esNc ? '013' : esNd ? '012' : '011',
    tituloComprobante: esNc ? 'NOTA DE CRÉDITO' : esNd ? 'NOTA DE DÉBITO' : 'FACTURA'
  });

  const nroRaw = String(item.numeroComprobante || item.cbteNro || '00001-00000001').trim();
  const pvFallback =
    Number(item.puntoVenta || item.ptoVta) ||
    Number((nroRaw.match(/^(\d{1,5})-/) || [])[1]) ||
    Number(cliente?.Punto_Venta) ||
    1;
  const nroParseado = parsearPtoVtaYNro(nroRaw, pvFallback);

  const itemsNorm = (
    itemsGuardados && itemsGuardados.length > 0
      ? itemsGuardados
      : [
          {
            descripcion:
              item.descripcion ||
              tipoStr ||
              (esNc ? 'Anulación de comprobante' : 'Venta / Servicio'),
            cantidad: 1,
            precioUnitario: Number(item.importe) || 0
          }
        ]
  ).map((it) => {
    const qty = Math.max(0.01, Number(it.cantidad) || 1);
    const unit = Number(it.precioUnitario ?? it.importe ?? 0) || 0;
    const sub = Math.round(qty * unit * 100) / 100;
    return {
      descripcion: String(it.descripcion || 'Ítem').trim(),
      cantidad: qty,
      precioUnitario: unit,
      subtotal: sub
    };
  });

  const subtotal =
    Math.round(itemsNorm.reduce((acc, it) => acc + it.subtotal, 0) * 100) / 100;
  const total =
    Number(item.importe) > 0 ? Math.round(Number(item.importe) * 100) / 100 : subtotal;

  const docDig = String(
    item.receptorDocumento ||
      (item.docNro > 0 ? item.docNro : '') ||
      metaGuardada?.receptorDocumento ||
      (metaGuardada?.docNro > 0 ? metaGuardada.docNro : '') ||
      ''
  ).replace(/\D/g, '');
  const docTipo =
    Number(item.docTipo || metaGuardada?.docTipo) ||
    (docDig.length === 11 ? 80 : docDig.length >= 7 && docDig.length <= 8 ? 96 : 99);
  const docNro = docTipo === 99 ? 0 : Number(docDig || item.docNro || metaGuardada?.docNro || 0);
  const docEtiqueta =
    docTipo === 80 && docDig
      ? `CUIT ${formatCUIT(docDig)}`
      : docTipo === 96 && docDig
        ? `DNI ${docDig}`
        : 'Sin identificar';

  const receptorNombreRaw = String(item.receptorNombre || '').trim();
  const receptorNombre =
    receptorNombreRaw && !(docTipo === 80 && /^consumidor final$/i.test(receptorNombreRaw))
      ? receptorNombreRaw
      : metaGuardada?.receptorNombre ||
        (docTipo === 80 && docDig
          ? `CUIT ${formatCUIT(docDig)}`
          : item.receptorTipo || 'Consumidor Final');

  const receptorCondIva =
    item.condicionIvaTexto ||
    item.condicionIvaDescripcion ||
    item.condicionIva ||
    metaGuardada?.condicionIvaDescripcion ||
    (docTipo === 80 ? 'Responsable Monotributo' : 'Consumidor Final');

  const concepto = item.concepto || metaGuardada?.concepto || 'Servicios';
  const conceptoCodigo =
    Number(item.conceptoCodigo || metaGuardada?.conceptoCodigo) ||
    (concepto === 'Productos' ? 1 : concepto === 'Productos y Servicios' ? 3 : 2);
  const esServicios = conceptoCodigo === 2 || conceptoCodigo === 3;

  const fechaISO = /^\d{4}-\d{2}-\d{2}/.test(String(item.fecha || ''))
    ? String(item.fecha).slice(0, 10)
    : getHoyISO();
  const cae = String(item.cae || metaGuardada?.cae || '').trim();
  const vtoCae = extraerVtoCae(item) || extraerVtoCae(metaGuardada) || '';
  const facAsoc = esNc ? item.facturaAsociada || extraerFacturaAsociadaDeVenta(item) || '' : '';

  return {
    esNc,
    metaArca,
    nroParseado,
    fechaISO,
    fechaAR: formatFechaAR(fechaISO),
    emisor: {
      razonSocial:
        diseno.nombreComercial || cliente?.Cliente || cliente?.NombreFantasia || 'Contribuyente',
      cuit: cleanCUIT(cliente?.CUIT || ''),
      cuitFormateado: formatCUIT(cliente?.CUIT || ''),
      ingresosBrutos: diseno.ingresosBrutos || cleanCUIT(cliente?.CUIT || '') || '-',
      inicioActividades: diseno.inicioActividades || cliente?.Inicio_Actividades || '-',
      domicilio:
        diseno.domicilioComercial ||
        (cliente?.Localidad ? `${cliente.Localidad}, Argentina` : 'Salta, Argentina'),
      condicionIva: 'Responsable Monotributo',
      logoDataUrl: mostrarLogoEnTicket && diseno.logoDataUrl ? diseno.logoDataUrl : '',
      pieComercial: String(diseno.pieComercial || '').trim()
    },
    receptor: {
      nombre: receptorNombre,
      docTipo,
      docNro,
      docDig,
      docEtiqueta,
      condicionIva: receptorCondIva,
      domicilio: item.receptorDomicilio || metaGuardada?.receptorDomicilio || ''
    },
    servicio: {
      esServicios,
      concepto,
      conceptoCodigo,
      fechaDesde: item.fechaDesde || metaGuardada?.fechaDesde || '',
      fechaHasta: item.fechaHasta || metaGuardada?.fechaHasta || '',
      vtoPago: item.fechaVtoPago || item.vtoPago || metaGuardada?.fechaVtoPago || ''
    },
    items: itemsNorm,
    subtotal,
    total,
    cae,
    vtoCae,
    vtoCaeAR: vtoCae ? formatFechaAR(vtoCae) : '',
    facturaAsociada: facAsoc,
    condicionVenta: item.condicionVenta || metaGuardada?.condicionVenta || ''
  };
}

function dibujarTicketEnDoc(doc, { datos, anchoMm, qrDataUrl, logoInfo }) {
  const es58 = anchoMm <= 60;
  const M = 4;
  const W = anchoMm;
  const UW = W - M * 2; // 50 mm en 58 mm, 72 mm en 80 mm
  const cx = W / 2;
  const fs = es58
    ? { title: 9.2, body: 6.4, small: 5.7, letter: 15, total: 9.4, cae: 6.6 }
    : { title: 10.5, body: 7.4, small: 6.5, letter: 18, total: 10.8, cae: 7.5 };
  const lh = es58 ? 2.85 : 3.25;
  const qrSize = es58 ? 28 : 34;

  let y = 4.5;

  const hr = (dashed = true) => {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(dashed ? 0.2 : 0.35);
    if (dashed && typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([1, 1], 0);
    }
    doc.line(M, y, W - M, y);
    if (dashed && typeof doc.setLineDashPattern === 'function') {
      doc.setLineDashPattern([], 0);
    }
    y += es58 ? 2.4 : 2.8;
  };

  const textCenter = (txt, size, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(0, 0, 0);
    const lines = doc.splitTextToSize(String(txt || ''), UW);
    lines.forEach((line) => {
      doc.text(line, cx, y, { align: 'center' });
      y += lh * (size > fs.body ? 1.15 : 1);
    });
  };

  const textLeft = (txt, size = fs.body, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(0, 0, 0);
    const lines = doc.splitTextToSize(String(txt || ''), UW);
    lines.forEach((line) => {
      doc.text(line, M, y);
      y += lh;
    });
  };

  // Fondo blanco puro garantizado
  doc.setFillColor(255, 255, 255);
  doc.setTextColor(0, 0, 0);

  // 1. Logo opcional B/N alto contraste
  if (logoInfo && logoInfo.dataUrl) {
    const maxW = es58 ? 26 : 36;
    const maxH = es58 ? 11 : 14;
    const ratio = Math.min(maxW / logoInfo.w, maxH / logoInfo.h);
    const lw = logoInfo.w * ratio;
    const lhImg = logoInfo.h * ratio;
    try {
      doc.addImage(logoInfo.dataUrl, 'PNG', cx - lw / 2, y, lw, lhImg);
      y += lhImg + 2.2;
    } catch {
      // Ignorar si runtime no soporta logo
    }
  }

  // 2. Cabecera del Emisor
  textCenter(datos.emisor.razonSocial, fs.title, true);
  textCenter(`CUIT: ${datos.emisor.cuitFormateado}`, fs.body, true);
  textCenter(datos.emisor.domicilio, fs.small);
  textCenter(`IIBB: ${datos.emisor.ingresosBrutos} | Inicio: ${datos.emisor.inicioActividades}`, fs.small);
  textCenter(datos.emisor.condicionIva, fs.body, true);

  y += 0.6;
  hr(false);

  // 3. Bloque comprobante (Letra C + Cod. 011/013)
  const boxW = es58 ? 11 : 13;
  const boxH = es58 ? 10 : 11.5;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.45);
  doc.rect(cx - boxW / 2, y, boxW, boxH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fs.letter);
  doc.text(datos.metaArca.letra, cx, y + (es58 ? 6.2 : 7.1), { align: 'center' });
  doc.setFontSize(es58 ? 4.8 : 5.5);
  doc.text(`COD. ${datos.metaArca.codigo}`, cx, y + boxH - 1.2, { align: 'center' });
  y += boxH + 2.8;

  textCenter(datos.metaArca.titulo, fs.title, true);
  textCenter(`N° ${datos.nroParseado.formateado}`, fs.body, true);
  textCenter(`Fecha: ${datos.fechaAR}`, fs.body);
  if (datos.esNc && datos.facturaAsociada) {
    textCenter(`Anula Fact. C: ${datos.facturaAsociada}`, fs.small, true);
  }

  y += 0.4;
  hr(true);

  // 4. Datos del Receptor
  textLeft(`Cliente: ${datos.receptor.nombre}`, fs.body, true);
  textLeft(`${datos.receptor.docEtiqueta}`, fs.small);
  textLeft(`IVA: ${datos.receptor.condicionIva}`, fs.small);
  if (datos.receptor.domicilio) {
    textLeft(`Dom.: ${datos.receptor.domicilio}`, fs.small);
  }
  if (datos.servicio.esServicios && (datos.servicio.fechaDesde || datos.servicio.fechaHasta)) {
    textLeft(
      `Período: ${datos.servicio.fechaDesde ? formatFechaAR(datos.servicio.fechaDesde) : '-'} al ${
        datos.servicio.fechaHasta ? formatFechaAR(datos.servicio.fechaHasta) : '-'
      }`,
      fs.small
    );
    if (datos.servicio.vtoPago) {
      textLeft(`Vto. pago: ${formatFechaAR(datos.servicio.vtoPago)}`, fs.small);
    }
  }
  if (datos.condicionVenta) {
    textLeft(`Cond. venta: ${datos.condicionVenta}`, fs.small);
  }

  hr(true);

  // 5. Detalle de ítems
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fs.small);
  doc.text('DETALLE / CANT. x P.UNIT', M, y);
  doc.text('IMP.', W - M, y, { align: 'right' });
  y += lh + 0.3;

  datos.items.forEach((it) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fs.body);
    const descLines = doc.splitTextToSize(it.descripcion, UW);
    descLines.forEach((line) => {
      doc.text(line, M, y);
      y += lh;
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fs.small);
    doc.text(`${it.cantidad} x ${formatARS(it.precioUnitario)}`, M, y);
    doc.setFont('helvetica', 'bold');
    doc.text(formatARS(it.subtotal), W - M, y, { align: 'right' });
    y += lh + 0.8;
  });

  hr(false);

  // 6. Subtotal y TOTAL destacado (alto contraste B/N, sin cajas oscuras)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fs.small);
  doc.text('Subtotal:', M, y);
  doc.text(formatARS(datos.subtotal), W - M, y, { align: 'right' });
  y += lh + 0.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fs.total);
  doc.text('TOTAL:', M, y);
  doc.text(datos.esNc ? `- ${formatARS(datos.total)}` : formatARS(datos.total), W - M, y, {
    align: 'right'
  });
  y += lh + 1.4;

  hr(true);

  // 7. Pie legal ARCA + Código QR centrado
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, 'PNG', cx - qrSize / 2, y, qrSize, qrSize);
      y += qrSize + 2.5;
    } catch {
      y += 2;
    }
  }

  textCenter('Comprobante Autorizado', fs.body, true);
  textCenter(`CAE N°: ${datos.cae || 'Pendiente'}`, fs.cae, true);
  textCenter(`Vto. CAE: ${datos.vtoCaeAR || '-'}`, fs.cae, true);
  textCenter('ARCA · www.arca.gob.ar', fs.small);

  if (datos.emisor.pieComercial) {
    y += 1.2;
    hr(true);
    textCenter(datos.emisor.pieComercial, fs.small);
  }

  return y + 4.5;
}

/**
 * Genera PDF real con dimensiones exactas de rollo térmico (58 mm o 80 mm) y alto dinámico.
 */
export async function generarPdfTicketTermico({
  item = {},
  cliente = null,
  formato = FORMATO_COMPROBANTE.TICKET_80,
  permiteDisenoFactura = false,
  mostrarLogoEnTicket = true
}) {
  const anchoMm = anchoMmDesdeFormato(formato);
  const datos = construirDatosTicketComprobante({
    item,
    cliente,
    permiteDisenoFactura,
    mostrarLogoEnTicket
  });

  const qrDataUrl = await generarQrArcaDataUrl({
    fechaISO: datos.fechaISO,
    cuitEmisor: datos.emisor.cuit,
    ptoVta: datos.nroParseado.ptoVta,
    tipoCmp: datos.metaArca.codigoNum,
    nroCmp: datos.nroParseado.nroCmp,
    importe: datos.total,
    receptorDoc: datos.receptor.docDig,
    docTipo: datos.receptor.docTipo,
    docNro: datos.receptor.docNro,
    cae: datos.cae
  });

  const logoInfo = datos.emisor.logoDataUrl
    ? await convertirLogoEscalaGrises(datos.emisor.logoDataUrl)
    : null;

  // Pasada 1: medir altura exacta del contenido para evitar hojas en blanco
  const docMedidor = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [anchoMm, 400]
  });
  const altoCalculado = dibujarTicketEnDoc(docMedidor, {
    datos,
    anchoMm,
    qrDataUrl,
    logoInfo
  });
  const altoMm = Math.max(95, Math.ceil(altoCalculado));

  // Pasada 2: render final con alto exacto del rollo térmico
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [anchoMm, altoMm]
  });
  dibujarTicketEnDoc(doc, { datos, anchoMm, qrDataUrl, logoInfo });

  const blob = doc.output('blob');
  const cod = codigoCortoArchivo(datos.metaArca);
  const filename = `Ticket-${anchoMm}mm-${cod}-${datos.nroParseado.formateado}.pdf`;

  return { blob, filename, doc, anchoMm, altoMm, datos, qrDataUrl };
}

function escapeHtml(txt) {
  return String(txt ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Construye HTML 100 % blanco y negro con CSS @page exacto para impresión térmica USB/Bluetooth.
 */
export function construirHtmlTicketTermico({
  datos,
  qrDataUrl = '',
  anchoMm = 80
}) {
  const es58 = anchoMm <= 60;
  const qrPx = es58 ? '28mm' : '34mm';
  const fontSize = es58 ? '9.5px' : '11px';
  const smallSize = es58 ? '8.5px' : '9.5px';
  const itemsHtml = datos.items
    .map(
      (it) => `
        <div class="item">
          <div class="item-desc">${escapeHtml(it.descripcion)}</div>
          <div class="item-row">
            <span>${escapeHtml(it.cantidad)} x ${escapeHtml(formatARS(it.precioUnitario))}</span>
            <strong>${escapeHtml(formatARS(it.subtotal))}</strong>
          </div>
        </div>`
    )
    .join('');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(datos.metaArca.titulo)} ${escapeHtml(datos.nroParseado.formateado)}</title>
  <style>
    @page { size: ${anchoMm}mm auto; margin: 0; }
    * { box-sizing: border-box; color: #000000 !important; background: #FFFFFF !important; }
    html, body {
      margin: 0;
      padding: 0;
      width: ${anchoMm}mm;
      background: #FFFFFF;
      font-family: 'Courier New', monospace, sans-serif;
      font-size: ${fontSize};
      line-height: 1.28;
    }
    .ticket { padding: 3mm 4mm 5mm; width: ${anchoMm}mm; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .small { font-size: ${smallSize}; }
    .logo { max-width: ${es58 ? '26mm' : '36mm'}; max-height: 14mm; display: block; margin: 0 auto 2mm; filter: grayscale(100%) contrast(140%); }
    .hr-solid { border-top: 1px solid #000000; margin: 2mm 0; }
    .hr-dashed { border-top: 1px dashed #000000; margin: 2mm 0; }
    .letra-box { width: 12mm; margin: 1.5mm auto; border: 1.5px solid #000000; text-align: center; padding: 1mm 0; }
    .letra-box .letra { font-size: ${es58 ? '18px' : '22px'}; font-weight: 900; line-height: 1; }
    .letra-box .cod { font-size: 7.5px; font-weight: 700; }
    .item { margin-bottom: 1.6mm; }
    .item-desc { font-weight: 700; word-break: break-word; }
    .item-row { display: flex; justify-content: space-between; font-size: ${smallSize}; }
    .total-row { display: flex; justify-content: space-between; font-weight: 900; font-size: ${es58 ? '13px' : '15px'}; margin-top: 1.2mm; }
    .qr { width: ${qrPx}; height: ${qrPx}; display: block; margin: 2mm auto; }
    @media print {
      html, body { width: ${anchoMm}mm; }
    }
  </style>
</head>
<body>
  <div class="ticket">
    ${datos.emisor.logoDataUrl ? `<img class="logo" src="${datos.emisor.logoDataUrl}" alt="Logo" />` : ''}
    <div class="center bold" style="font-size:${es58 ? '11.5px' : '13px'}">${escapeHtml(datos.emisor.razonSocial)}</div>
    <div class="center bold">CUIT: ${escapeHtml(datos.emisor.cuitFormateado)}</div>
    <div class="center small">${escapeHtml(datos.emisor.domicilio)}</div>
    <div class="center small">IIBB: ${escapeHtml(datos.emisor.ingresosBrutos)} | Inicio: ${escapeHtml(datos.emisor.inicioActividades)}</div>
    <div class="center bold">${escapeHtml(datos.emisor.condicionIva)}</div>
    <div class="hr-solid"></div>
    <div class="letra-box">
      <div class="letra">${escapeHtml(datos.metaArca.letra)}</div>
      <div class="cod">COD. ${escapeHtml(datos.metaArca.codigo)}</div>
    </div>
    <div class="center bold">${escapeHtml(datos.metaArca.titulo)}</div>
    <div class="center bold">N° ${escapeHtml(datos.nroParseado.formateado)}</div>
    <div class="center">Fecha: ${escapeHtml(datos.fechaAR)}</div>
    ${datos.esNc && datos.facturaAsociada ? `<div class="center small bold">Anula Fact. C: ${escapeHtml(datos.facturaAsociada)}</div>` : ''}
    <div class="hr-dashed"></div>
    <div><strong>Cliente:</strong> ${escapeHtml(datos.receptor.nombre)}</div>
    <div class="small">${escapeHtml(datos.receptor.docEtiqueta)}</div>
    <div class="small">IVA: ${escapeHtml(datos.receptor.condicionIva)}</div>
    ${datos.receptor.domicilio ? `<div class="small">Dom.: ${escapeHtml(datos.receptor.domicilio)}</div>` : ''}
    ${
      datos.servicio.esServicios && (datos.servicio.fechaDesde || datos.servicio.fechaHasta)
        ? `<div class="small">Período: ${escapeHtml(datos.servicio.fechaDesde ? formatFechaAR(datos.servicio.fechaDesde) : '-')} al ${escapeHtml(datos.servicio.fechaHasta ? formatFechaAR(datos.servicio.fechaHasta) : '-')}</div>`
        : ''
    }
    ${datos.condicionVenta ? `<div class="small">Cond. venta: ${escapeHtml(datos.condicionVenta)}</div>` : ''}
    <div class="hr-dashed"></div>
    <div class="item-row bold"><span>DETALLE / CANT. x P.UNIT</span><span>IMP.</span></div>
    ${itemsHtml}
    <div class="hr-solid"></div>
    <div class="item-row"><span>Subtotal:</span><span>${escapeHtml(formatARS(datos.subtotal))}</span></div>
    <div class="total-row"><span>TOTAL:</span><span>${escapeHtml(datos.esNc ? `- ${formatARS(datos.total)}` : formatARS(datos.total))}</span></div>
    <div class="hr-dashed"></div>
    ${qrDataUrl ? `<img class="qr" src="${qrDataUrl}" alt="QR ARCA" />` : ''}
    <div class="center bold">Comprobante Autorizado</div>
    <div class="center bold">CAE N°: ${escapeHtml(datos.cae || 'Pendiente')}</div>
    <div class="center bold">Vto. CAE: ${escapeHtml(datos.vtoCaeAR || '-')}</div>
    <div class="center small">ARCA · www.arca.gob.ar</div>
    ${datos.emisor.pieComercial ? `<div class="hr-dashed"></div><div class="center small">${escapeHtml(datos.emisor.pieComercial)}</div>` : ''}
  </div>
</body>
</html>`;
}

function imprimirHtmlEnIframeAislado(html) {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.srcdoc = html;

  const limpiar = () => {
    setTimeout(() => {
      try {
        iframe.remove();
      } catch {
        // Ignorar
      }
    }, 1500);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      limpiar();
    }
  };
  document.body.appendChild(iframe);
  return true;
}

export async function imprimirTicketTermicoDesdeVenta({
  item = {},
  cliente = null,
  formato = FORMATO_COMPROBANTE.TICKET_80,
  permiteDisenoFactura = false,
  mostrarLogoEnTicket = true
}) {
  const anchoMm = anchoMmDesdeFormato(formato);
  const datos = construirDatosTicketComprobante({
    item,
    cliente,
    permiteDisenoFactura,
    mostrarLogoEnTicket
  });
  const qrDataUrl = await generarQrArcaDataUrl({
    fechaISO: datos.fechaISO,
    cuitEmisor: datos.emisor.cuit,
    ptoVta: datos.nroParseado.ptoVta,
    tipoCmp: datos.metaArca.codigoNum,
    nroCmp: datos.nroParseado.nroCmp,
    importe: datos.total,
    receptorDoc: datos.receptor.docDig,
    docTipo: datos.receptor.docTipo,
    docNro: datos.receptor.docNro,
    cae: datos.cae
  });
  const html = construirHtmlTicketTermico({ datos, qrDataUrl, anchoMm });
  imprimirHtmlEnIframeAislado(html);
  return { anchoMm, datos, html };
}

export async function descargarTicketTermicoDesdeVenta(params) {
  const { blob, filename, anchoMm, altoMm } = await generarPdfTicketTermico(params);
  descargarBlob(blob, filename);
  return { filename, anchoMm, altoMm };
}

export async function compartirTicketTermicoDesdeVenta(params) {
  const { blob, filename } = await generarPdfTicketTermico(params);
  const titulo = `${params.item?.tipoComprobante || 'Comprobante'} ${
    params.item?.numeroComprobante || params.item?.cbteNro || ''
  }`.trim();
  const texto = construirTextoResumenWhatsApp(params.item, params.cliente);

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
    if (err && err.name === 'AbortError') return { shared: false, cancelled: true };
  }

  const waUrl = construirUrlWhatsAppComprobante(params.item, params.cliente);
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }
  return { shared: true, method: 'whatsapp-link', filename };
}

export async function imprimirComprobanteA4DesdeVenta({
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  sesion = null
}) {
  return verPdfComprobanteDesdeVenta({
    item,
    cliente,
    permiteDisenoFactura,
    sesion
  });
}

export async function descargarComprobanteSegunFormato({
  formato = FORMATO_COMPROBANTE.A4,
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  mostrarLogoEnTicket = true,
  sesion = null
}) {
  const accion = resolverAccionPdfComprobante(item);
  if (accion.modo === 'PDF_REAL_DRIVE' || accion.modo === 'PENDIENTE_ESTUDIO') {
    return descargarPdfComprobanteDesdeVenta({
      item,
      cliente,
      permiteDisenoFactura,
      sesion
    });
  }
  if (formato === FORMATO_COMPROBANTE.TICKET_58 || formato === FORMATO_COMPROBANTE.TICKET_80) {
    return descargarTicketTermicoDesdeVenta({
      item,
      cliente,
      formato,
      permiteDisenoFactura,
      mostrarLogoEnTicket
    });
  }
  return descargarPdfComprobanteDesdeVenta({
    item,
    cliente,
    permiteDisenoFactura,
    sesion
  });
}

export async function imprimirComprobanteSegunFormato({
  formato = FORMATO_COMPROBANTE.A4,
  item = {},
  cliente = null,
  permiteDisenoFactura = false,
  mostrarLogoEnTicket = true,
  sesion = null
}) {
  const accion = resolverAccionPdfComprobante(item);
  if (accion.modo === 'PDF_REAL_DRIVE' || accion.modo === 'PENDIENTE_ESTUDIO') {
    return verPdfComprobanteDesdeVenta({
      item,
      cliente,
      permiteDisenoFactura,
      sesion
    });
  }
  if (formato === FORMATO_COMPROBANTE.TICKET_58 || formato === FORMATO_COMPROBANTE.TICKET_80) {
    return imprimirTicketTermicoDesdeVenta({
      item,
      cliente,
      formato,
      permiteDisenoFactura,
      mostrarLogoEnTicket
    });
  }
  return imprimirComprobanteA4DesdeVenta({ item, cliente, permiteDisenoFactura, sesion });
}
