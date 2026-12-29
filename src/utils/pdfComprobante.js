import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  cleanCUIT,
  extraerVtoCae,
  formatARS,
  formatCUIT,
  formatFechaAR,
  getHoyISO
} from './fiscalCalculations.js';
import {
  DISENO_DEFAULT,
  hexARgb,
  normalizarEstiloPlantilla,
  obtenerTextoContrasteRgb
} from './marcaDiseno.js';

function hexToRgb(hex) {
  return hexARgb(hex);
}

function mezclarConBlanco([r, g, b], factor = 0.88) {
  return [
    Math.round(r + (255 - r) * factor),
    Math.round(g + (255 - g) * factor),
    Math.round(b + (255 - b) * factor)
  ];
}

function sumarDiasFechaISO(isoFecha, dias) {
  const base = isoFecha && /^\d{4}-\d{2}-\d{2}$/.test(isoFecha) ? new Date(`${isoFecha}T12:00:00`) : new Date();
  base.setDate(base.getDate() + Math.max(0, Number(dias) || 0));
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolverMetadatosArca(tipoComprobante = 'Factura C', arcaData = {}) {
  const t = String(tipoComprobante || 'Factura C').toLowerCase();
  if (arcaData.letra && arcaData.codigoTipo) {
    return {
      letra: String(arcaData.letra).toUpperCase(),
      codigo: String(arcaData.codigoTipo).padStart(3, '0'),
      codigoNum: Number(arcaData.codigoTipo) || 11,
      titulo: String(arcaData.tituloComprobante || tipoComprobante).toUpperCase()
    };
  }
  if (t.includes('nota') && t.includes('cr')) {
    if (t.includes(' a')) return { letra: 'A', codigo: '003', codigoNum: 3, titulo: 'NOTA DE CRÉDITO' };
    if (t.includes(' b')) return { letra: 'B', codigo: '008', codigoNum: 8, titulo: 'NOTA DE CRÉDITO' };
    return { letra: 'C', codigo: '013', codigoNum: 13, titulo: 'NOTA DE CRÉDITO' };
  }
  if (t.includes('factura a') || t === 'a') return { letra: 'A', codigo: '001', codigoNum: 1, titulo: 'FACTURA' };
  if (t.includes('factura b') || t === 'b') return { letra: 'B', codigo: '006', codigoNum: 6, titulo: 'FACTURA' };
  return { letra: 'C', codigo: '011', codigoNum: 11, titulo: 'FACTURA' };
}

export function parsearPtoVtaYNro(numeroStr = '', puntoVentaFallback = 1) {
  const pvFallback = Math.max(1, Number(String(puntoVentaFallback || '1').replace(/\D/g, '')) || 1);
  const m = String(numeroStr || '').match(/(\d{1,5})\s*-\s*(\d{1,8})/);
  if (m) {
    const pvNum = Number(m[1]) || pvFallback;
    const nroNum = Number(m[2]) || 1;
    return {
      ptoVta: pvNum,
      nroCmp: nroNum,
      formateado: `${String(pvNum).padStart(5, '0')}-${String(nroNum).padStart(8, '0')}`
    };
  }
  const soloDig = String(numeroStr || '').replace(/\D/g, '');
  if (soloDig) {
    const nroNum = Number(soloDig) || 1;
    return {
      ptoVta: pvFallback,
      nroCmp: nroNum,
      formateado: `${String(pvFallback).padStart(5, '0')}-${String(nroNum).padStart(8, '0')}`
    };
  }
  return {
    ptoVta: pvFallback,
    nroCmp: 1,
    formateado: `${String(pvFallback).padStart(5, '0')}-00000001`
  };
}

function codificarBase64Utf8(str) {
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin);
  } catch {
    return btoa(unescape(encodeURIComponent(str)));
  }
}

export async function generarQrArcaDataUrl({
  fechaISO,
  cuitEmisor,
  ptoVta,
  tipoCmp,
  nroCmp,
  importe,
  receptorDoc,
  docTipo,
  docNro,
  cae
}) {
  const docLimpio = String(receptorDoc || '').replace(/\D/g, '');
  const tipoDocRec =
    Number(docTipo) > 0
      ? Number(docTipo)
      : docLimpio.length === 11
        ? 80
        : docLimpio.length >= 7
          ? 96
          : 99;
  const nroDocRec =
    docNro !== undefined && docNro !== null && !Number.isNaN(Number(docNro))
      ? Number(docNro)
      : docLimpio
        ? Number(docLimpio)
        : 0;

  const payload = {
    ver: 1,
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(fechaISO || '')) ? fechaISO : getHoyISO(),
    cuit: Number(cleanCUIT(cuitEmisor)) || 0,
    ptoVta: Number(ptoVta) || 1,
    tipoCmp: Number(tipoCmp) || 11,
    nroCmp: Number(nroCmp) || 1,
    importe: Math.round((Number(importe) || 0) * 100) / 100,
    moneda: 'PES',
    ctz: 1,
    tipoDocRec,
    nroDocRec,
    tipoCodAut: 'E',
    codAut: Number(String(cae || '0').replace(/\D/g, '')) || 0
  };

  const urlQr = `https://www.arca.gob.ar/fe/qr/?p=${codificarBase64Utf8(JSON.stringify(payload))}`;
  return QRCode.toDataURL(urlQr, {
    width: 220,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#111827', light: '#FFFFFF' }
  });
}

function obtenerDimensionesLogo(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    let resuelto = false;
    const finalizar = (val) => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finalizar(null), 2500);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      finalizar(w > 0 && h > 0 ? { w, h } : null);
    };
    img.onerror = () => finalizar(null);
    img.src = dataUrl;
  });
}

function dibujarDecoracionSuperior(doc, estilo, rgb, rgbSoft, rgbMid) {
  const W = 210;
  if (estilo === 'moderno') {
    // Banda superior sólida a todo lo ancho en color de marca
    doc.setFillColor(...rgb);
    doc.rect(0, 0, W, 38, 'F');
    doc.setFillColor(...rgbMid);
    doc.rect(0, 38, W, 1.4, 'F');
  } else if (estilo === 'minimalista') {
    // Línea superior ultra fina y sin recuadros pesados
    doc.setFillColor(...rgb);
    doc.rect(14, 9, W - 28, 0.9, 'F');
  } else {
    // Clásico: fondo blanco sobrio con sutil línea de marca superior (1.2mm)
    doc.setFillColor(...rgb);
    doc.rect(0, 0, W, 1.4, 'F');
  }
}

function dibujarDecoracionInferior(doc, estilo, rgb, rgbSoft, rgbMid) {
  const W = 210;
  const H = 297;
  if (estilo === 'moderno') {
    doc.setFillColor(...rgbSoft);
    doc.rect(0, H - 9, W, 9, 'F');
    doc.setFillColor(...rgb);
    doc.rect(0, H - 3.6, W, 3.6, 'F');
  } else if (estilo === 'minimalista') {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, H - 14, W - 14, H - 14);
    doc.setFillColor(...rgb);
    doc.rect(14, H - 11.5, 28, 1.4, 'F');
  } else {
    // Clásico: línea formal gris fina
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.5);
    doc.line(14, H - 10, W - 14, H - 10);
  }
}

/**
 * Motor unificado de generación de PDF para PRESUPUESTO, FACTURA C y NOTA DE CRÉDITO C.
 * Respeta el logotipo del cliente, las 3 plantillas limpias (Clásico, Moderno, Minimalista)
 * y el color principal elegido con contraste automático legible.
 */
export async function generarComprobantePDF({
  tipo = 'PRESUPUESTO',
  cliente = {},
  receptor = {},
  items = [],
  observaciones = '',
  validezDias = 15,
  arcaData = {},
  diseno = {}
}) {
  const esPresupuesto = String(tipo || 'PRESUPUESTO').toUpperCase() === 'PRESUPUESTO';
  const cfgDiseno = { ...DISENO_DEFAULT, ...(diseno || {}) };
  const estilo = normalizarEstiloPlantilla(cfgDiseno.estilo);

  const rgb = hexToRgb(cfgDiseno.colorPrincipal);
  const rgbTextoSobreMarca = obtenerTextoContrasteRgb(rgb);
  const rgbSoft = mezclarConBlanco(rgb, 0.92);
  const rgbMid = mezclarConBlanco(rgb, 0.72);
  // Para texto suelto sobre blanco, evitar colores demasiado claros
  const rgbTextoMarcaSobreBlanco =
    rgbTextoSobreMarca[0] === 17 ? [17, 24, 39] : rgb;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 14;

  // 1. Decoración superior según estilo
  dibujarDecoracionSuperior(doc, estilo, rgb, rgbSoft, rgbMid);

  // 2. Metadatos de tipo de documento
  const fechaEmisionISO = arcaData?.fecha || getHoyISO();
  const fechaEmisionAR = formatFechaAR(fechaEmisionISO);
  const metaArca = resolverMetadatosArca(arcaData?.tipoComprobante || 'Factura C', arcaData);
  const nroParseado = esPresupuesto
    ? { formateado: arcaData?.numeroComprobante || 'P-0001-00000001', ptoVta: 1, nroCmp: 1 }
    : parsearPtoVtaYNro(
        arcaData?.numeroComprobante || '00001-00000001',
        arcaData?.puntoVenta || cliente?.Punto_Venta || 1
      );

  // Pre-normalizar ítems y total antes de generar recursos asíncronos (QR de ARCA)
  const itemsPreNorm = (Array.isArray(items) && items.length > 0 ? items : [
    {
      descripcion: arcaData?.descripcion || 'Servicios profesionales',
      cantidad: 1,
      precioUnitario: Number(arcaData?.importe) || 0
    }
  ]).map((it) => {
    const cant = Math.max(0.01, Number(it.cantidad) || 1);
    const pu = Math.max(0, Number(it.precioUnitario) || 0);
    return {
      descripcion: String(it.descripcion || 'Ítem').trim(),
      cantidad: cant,
      precioUnitario: pu,
      subtotal: Math.round(cant * pu * 100) / 100
    };
  });
  const totalPreCalculado = itemsPreNorm.reduce((acc, it) => acc + it.subtotal, 0);

  // Pre-generar recursos asíncronos (dimensiones del logo y QR reglamentario ARCA) con tolerancia a fallos
  let dimsLogo = null;
  if (cfgDiseno.logoDataUrl && typeof cfgDiseno.logoDataUrl === 'string' && cfgDiseno.logoDataUrl.startsWith('data:image/')) {
    try {
      dimsLogo = await obtenerDimensionesLogo(cfgDiseno.logoDataUrl);
    } catch {
      dimsLogo = null;
    }
  }

  let qrArcaDataUrl = null;
  if (!esPresupuesto) {
    try {
      const recDocPre = String(receptor?.documento || receptor?.cuit || receptor?.receptorDocumento || '').trim();
      const caePre = String(arcaData?.cae || '').trim();
      const generatedQr = await generarQrArcaDataUrl({
        fechaISO: fechaEmisionISO,
        cuitEmisor: cliente?.CUIT,
        ptoVta: nroParseado.ptoVta,
        tipoCmp: Number(arcaData?.cbteTipo) || metaArca.codigoNum,
        nroCmp: nroParseado.nroCmp,
        importe: totalPreCalculado,
        receptorDoc: recDocPre,
        docTipo: arcaData?.docTipo,
        docNro: arcaData?.docNro,
        cae: caePre
      });
      if (typeof generatedQr === 'string' && generatedQr.startsWith('data:image/')) {
        qrArcaDataUrl = generatedQr;
      }
    } catch {
      qrArcaDataUrl = null;
    }
  }

  const yHeaderTop = estilo === 'moderno' ? 11 : estilo === 'minimalista' ? 14 : 13;
  const esModernoHeader = estilo === 'moderno';
  const esClasicoHeader = estilo === 'clasico';
  const esMinimalHeader = estilo === 'minimalista';

  // Leyenda obligatoria ORIGINAL en comprobantes fiscales (Factura C / Nota de Crédito C)
  if (!esPresupuesto) {
    if (esModernoHeader) {
      doc.setTextColor(...rgbTextoSobreMarca);
    } else {
      doc.setTextColor(55, 65, 81);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('ORIGINAL', W / 2, esModernoHeader ? 6.2 : 7.8, { align: 'center' });
  }

  // En Minimalista: franja vertical fina en borde izquierdo de la cabecera
  const xEmisorTexto = esMinimalHeader ? M + 4 : esClasicoHeader ? M + 3 : M;
  if (esMinimalHeader) {
    doc.setFillColor(...rgb);
    doc.rect(M, yHeaderTop, 1.8, 30, 'F');
  }

  // 3. Bloque izquierdo: Logotipo + Datos del emisor (aislado en try/catch independiente)
  let yEmisor = esClasicoHeader ? yHeaderTop + 2.5 : yHeaderTop;
  if (cfgDiseno.logoDataUrl && dimsLogo && dimsLogo.w > 0 && dimsLogo.h > 0) {
    try {
      const maxW = 36;
      const maxH = esModernoHeader ? 12 : 16;
      const scale = Math.min(maxW / dimsLogo.w, maxH / dimsLogo.h);
      const drawW = Math.max(8, dimsLogo.w * scale);
      const drawH = Math.max(6, dimsLogo.h * scale);
      const fmt = cfgDiseno.logoDataUrl.includes('image/png')
        ? 'PNG'
        : cfgDiseno.logoDataUrl.includes('image/webp')
          ? 'WEBP'
          : 'JPEG';
      if (esModernoHeader) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(xEmisorTexto - 0.8, yEmisor - 0.8, drawW + 1.6, drawH + 1.6, 1.5, 1.5, 'F');
      }
      doc.addImage(cfgDiseno.logoDataUrl, fmt, xEmisorTexto, yEmisor, drawW, drawH, undefined, 'FAST');
      yEmisor += drawH + 3;
    } catch {
      // Continuar sin logo si el formato/tamaño falla al incrustar en jsPDF
    }
  }

  const nombreEmisor =
    String(cfgDiseno.nombreComercial || cliente?.NombreFantasia || cliente?.Cliente || 'Contribuyente').trim();
  const razonSocialEmisor = String(cliente?.Cliente || nombreEmisor).trim();
  const cuitEmisor = formatCUIT(cliente?.CUIT || '00000000000');
  const domicilioEmisor =
    String(cfgDiseno.domicilioComercial || (cliente?.Localidad ? `${cliente.Localidad}, Argentina` : 'Salta, Argentina')).trim();
  const iibbEmisor = String(cfgDiseno.ingresosBrutos || cleanCUIT(cliente?.CUIT) || '-').trim();
  const inicioActEmisor = String(cfgDiseno.inicioActividades || '-').trim();
  const condIvaEmisor = String(cfgDiseno.condicionIva || 'Responsable Monotributo').trim();

  if (esModernoHeader) {
    doc.setTextColor(...rgbTextoSobreMarca);
  } else {
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(esModernoHeader ? 12.8 : 13.5);
  const lineasNom = doc.splitTextToSize(nombreEmisor, 72);
  doc.text(lineasNom, xEmisorTexto, yEmisor + 4);
  yEmisor += lineasNom.length * 5 + 1.5;

  // En Moderno, los datos fiscales detallados van debajo de la banda sólida (y >= 42)
  const yEmisorDetalle = esModernoHeader ? Math.max(yEmisor, 43) : yEmisor;
  doc.setTextColor(esModernoHeader ? 51 : 60, esModernoHeader ? 65 : 68, esModernoHeader ? 85 : 80);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  let yEmDet = yEmisorDetalle;
  if (esModernoHeader && yEmisor < 40) {
    doc.setTextColor(...rgbTextoSobreMarca);
    doc.setFontSize(8);
    doc.text(condIvaEmisor, xEmisorTexto, yEmisor + 0.5);
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(8.1);
  }
  if (razonSocialEmisor && razonSocialEmisor.toLowerCase() !== nombreEmisor.toLowerCase()) {
    doc.text(`Razón Social: ${razonSocialEmisor}`, esModernoHeader ? M : xEmisorTexto, yEmDet);
    yEmDet += 3.9;
  }
  doc.text(`Domicilio: ${domicilioEmisor}`, esModernoHeader ? M : xEmisorTexto, yEmDet);
  yEmDet += 3.9;
  if (!esModernoHeader) {
    doc.text(`Condición IVA: ${condIvaEmisor}`, xEmisorTexto, yEmDet);
    yEmDet += 3.9;
  }
  if (!esPresupuesto) {
    doc.text(`CUIT: ${cuitEmisor}  •  IIBB: ${iibbEmisor}`, esModernoHeader ? M : xEmisorTexto, yEmDet);
    yEmDet += 3.9;
    doc.text(`Inicio de Actividades: ${inicioActEmisor}`, esModernoHeader ? M : xEmisorTexto, yEmDet);
    yEmDet += 3.9;
  } else {
    doc.text(`CUIT: ${cuitEmisor}`, esModernoHeader ? M : xEmisorTexto, yEmDet);
    yEmDet += 3.9;
  }
  const whatsappEmisor = String(cfgDiseno.whatsapp || '').trim();
  const webEmisor = String(cfgDiseno.instagramWeb || '').trim();
  if (whatsappEmisor || webEmisor) {
    const contactoLinea = [whatsappEmisor, webEmisor].filter(Boolean).join('  •  ');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    doc.text(contactoLinea, esModernoHeader ? M : xEmisorTexto, yEmDet);
    yEmDet += 3.8;
  }
  yEmisor = yEmDet;

  // 4. Recuadro central reglamentario (Letra X para Presupuesto / Letra C, A o B + COD para Factura)
  const boxCenterX = W / 2 - 9;
  const boxCenterY = esClasicoHeader ? yHeaderTop + 1.5 : esModernoHeader ? 12 : yHeaderTop;
  const boxW = 18;
  const boxH = 19;

  if (esPresupuesto) {
    // En Presupuesto NUNCA se dibuja recuadro C / COD. fiscal
    if (esModernoHeader) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(boxCenterX, boxCenterY, boxW, boxH, 2.5, 2.5, 'F');
    } else if (esMinimalHeader) {
      doc.setDrawColor(...rgb);
      doc.setLineWidth(0.5);
      doc.line(boxCenterX, boxCenterY + boxH, boxCenterX + boxW, boxCenterY + boxH);
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(71, 85, 105);
      doc.setLineWidth(0.6);
      doc.rect(boxCenterX, boxCenterY, boxW, boxH, 'FD');
    }
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('X', W / 2, boxCenterY + 10.2, { align: 'center' });
    doc.setFontSize(5.8);
    doc.text('NO FISCAL', W / 2, boxCenterY + 15.6, { align: 'center' });
  } else if (esModernoHeader) {
    // Pastilla blanca limpia sobre la banda sólida
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(boxCenterX, boxCenterY, boxW, boxH, 2.5, 2.5, 'F');
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.text(metaArca.letra, W / 2, boxCenterY + 10.5, { align: 'center' });
    doc.setFontSize(6.2);
    doc.setTextColor(51, 65, 85);
    doc.text(`COD. ${metaArca.codigo}`, W / 2, boxCenterY + 15.8, { align: 'center' });
  } else if (esMinimalHeader) {
    // Emblem minimalista abierto (solo línea inferior fina)
    doc.setDrawColor(...rgb);
    doc.setLineWidth(0.6);
    doc.line(boxCenterX + 1, boxCenterY + boxH - 1, boxCenterX + boxW - 1, boxCenterY + boxH - 1);
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.text(metaArca.letra, W / 2, boxCenterY + 10.2, { align: 'center' });
    doc.setFontSize(6);
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.text(`COD. ${metaArca.codigo}`, W / 2, boxCenterY + 15.4, { align: 'center' });
  } else {
    // Clásico: recuadro formal blanco con borde oscuro fino
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.65);
    doc.rect(boxCenterX, boxCenterY, boxW, boxH, 'FD');
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.text(metaArca.letra, W / 2, boxCenterY + 10.5, { align: 'center' });
    doc.setFontSize(6.2);
    doc.text(`COD. ${metaArca.codigo}`, W / 2, boxCenterY + 15.8, { align: 'center' });
  }

  // 5. Bloque derecho: Tipo, Número, Fecha, Validez o Datos Fiscales
  const rightX = W / 2 + 14;
  const rightW = W - M - rightX;
  let yDerecha = esClasicoHeader ? yHeaderTop + 1.5 : esModernoHeader ? 12 : yHeaderTop;

  if (esModernoHeader) {
    doc.setTextColor(...rgbTextoSobreMarca);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.2);
    doc.text(esPresupuesto ? 'PRESUPUESTO' : metaArca.titulo, W - M, yDerecha + 7, { align: 'right' });
    doc.setFontSize(9.8);
    doc.text(`N° ${nroParseado.formateado}`, W - M, yDerecha + 13.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(`Fecha: ${fechaEmisionAR}`, W - M, yDerecha + 19.2, { align: 'right' });
    yDerecha = 43;
  } else if (esClasicoHeader) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.45);
    doc.rect(rightX, yDerecha, rightW, 16.5, 'FD');
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.2);
    doc.text(esPresupuesto ? 'PRESUPUESTO' : metaArca.titulo, rightX + 3.5, yDerecha + 7);
    doc.setFontSize(9.2);
    doc.setTextColor(17, 24, 39);
    doc.text(`N° ${nroParseado.formateado}`, rightX + 3.5, yDerecha + 13);
    yDerecha += 21;
  } else {
    // Minimalista: tipografía limpia sin recuadro
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text(esPresupuesto ? 'PRESUPUESTO' : metaArca.titulo, W - M, yDerecha + 6.5, { align: 'right' });
    doc.setFontSize(9.5);
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.text(`N° ${nroParseado.formateado}`, W - M, yDerecha + 12.2, { align: 'right' });
    yDerecha += 17;
  }

  doc.setTextColor(55, 65, 81);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  if (!esModernoHeader) {
    doc.text(`Fecha de Emisión: ${fechaEmisionAR}`, esMinimalHeader ? W - M : rightX, yDerecha, esMinimalHeader ? { align: 'right' } : undefined);
    yDerecha += 4.3;
  }

  if (esPresupuesto) {
    const diasVal = Math.max(1, Number(validezDias) || 15);
    const fechaVtoOferta = formatFechaAR(sumarDiasFechaISO(fechaEmisionISO, diasVal));
    doc.text(
      `Validez de oferta: ${diasVal} días (hasta ${fechaVtoOferta})`,
      esMinimalHeader ? W - M : rightX,
      yDerecha,
      esMinimalHeader ? { align: 'right' } : undefined
    );
    yDerecha += 5;

    // Leyenda visible obligatoria para Presupuestos
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(245, 158, 11);
    doc.setLineWidth(0.35);
    doc.roundedRect(rightX, yDerecha - 1.2, rightW, 6.8, 1.5, 1.5, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.text('Documento no válido como factura', rightX + rightW / 2, yDerecha + 3.2, { align: 'center' });
    yDerecha += 9;
  } else {
    doc.text(
      `Punto de Venta: ${String(nroParseado.ptoVta).padStart(5, '0')}`,
      esMinimalHeader ? W - M : rightX,
      yDerecha,
      esMinimalHeader ? { align: 'right' } : undefined
    );
    yDerecha += 4.1;
    const condicionVentaPdf = String(arcaData?.condicionVenta || '').trim();
    if (condicionVentaPdf) {
      doc.text(
        `Condición de venta: ${condicionVentaPdf}`,
        esMinimalHeader ? W - M : rightX,
        yDerecha,
        esMinimalHeader ? { align: 'right' } : undefined
      );
      yDerecha += 4.1;
    }
    const conceptoCod = Number(arcaData?.conceptoCodigo) || 0;
    const esServicios =
      conceptoCod === 2 ||
      conceptoCod === 3 ||
      /servicio/i.test(String(arcaData?.concepto || '')) ||
      Boolean(arcaData?.fechaDesde && arcaData?.fechaHasta);
    if (esServicios) {
      let fDesdePdf = String(arcaData?.fechaDesde || '').trim();
      let fHastaPdf = String(arcaData?.fechaHasta || '').trim();
      if (!fDesdePdf || !fHastaPdf) {
        const mYm = String(fechaEmisionISO || '').match(/^(\d{4})-(\d{2})/);
        if (mYm) {
          const anio = Number(mYm[1]);
          const mes = Number(mYm[2]);
          const ultDia = new Date(anio, mes, 0).getDate();
          fDesdePdf = fDesdePdf || `${mYm[1]}-${mYm[2]}-01`;
          fHastaPdf = fHastaPdf || `${mYm[1]}-${mYm[2]}-${String(ultDia).padStart(2, '0')}`;
        }
      }
      if (fDesdePdf && fHastaPdf) {
        doc.text(
          `Período: ${formatFechaAR(fDesdePdf)} al ${formatFechaAR(fHastaPdf)}`,
          esMinimalHeader ? W - M : rightX,
          yDerecha,
          esMinimalHeader ? { align: 'right' } : undefined
        );
        yDerecha += 4.1;
      }
    }
  }

  // En Clásico: marco formal alrededor de toda la cabecera
  if (esClasicoHeader) {
    const altoMarcoCab = Math.max(yEmisor, yDerecha) - yHeaderTop + 2;
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.5);
    doc.rect(M, yHeaderTop - 1, W - M * 2, altoMarcoCab, 'S');
  }

  let cursorY = Math.max(yEmisor, yDerecha) + (esMinimalHeader ? 6 : 4);

  // Separador horizontal (en Clásico ya cierra el recuadro de cabecera)
  if (!esClasicoHeader) {
    doc.setDrawColor(...(esMinimalHeader ? [226, 232, 240] : rgbMid));
    doc.setLineWidth(esMinimalHeader ? 0.25 : 0.5);
    doc.line(M, cursorY, W - M, cursorY);
    cursorY += esMinimalHeader ? 7 : 5;
  } else {
    cursorY += 3;
  }

  // Leyenda explícita obligatoria en Nota de Crédito C (COD. 013)
  const esNotaCreditoPdf = !esPresupuesto && (metaArca.codigoNum === 13 || Number(arcaData?.cbteTipo) === 13);
  if (esNotaCreditoPdf) {
    const refAnulaRaw = String(
      arcaData?.facturaAsociada ||
        arcaData?.cbteAsocTexto ||
        (Array.isArray(arcaData?.cbtesAsoc) && arcaData.cbtesAsoc[0]
          ? `${String(arcaData.cbtesAsoc[0].PtoVta || 1).padStart(5, '0')}-${String(arcaData.cbtesAsoc[0].Nro || '').padStart(8, '0')}`
          : '')
    ).trim();
    const refAnulaFmt = refAnulaRaw
      ? `Anula Factura C ${refAnulaRaw}`
      : 'Nota de Crédito C asociada a Factura C emitida';
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(239, 68, 68);
    doc.setLineWidth(0.35);
    doc.roundedRect(M, cursorY, W - M * 2, 7.6, 1.8, 1.8, 'FD');
    doc.setTextColor(153, 27, 27);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(refAnulaFmt, M + 3.5, cursorY + 5.1);
    cursorY += 10.5;
  }

  // 6. Bloque de Datos del Receptor (RG 5616 — nunca pisar CUIT con "Consumidor Final")
  const docNroArca =
    arcaData?.docNro !== undefined && arcaData?.docNro !== null && Number(arcaData.docNro) > 0
      ? String(Math.trunc(Number(arcaData.docNro)))
      : '';
  const recDocRaw = String(
    receptor?.documento || receptor?.cuit || receptor?.receptorDocumento || docNroArca || ''
  ).trim();
  const recDocDig = recDocRaw.replace(/\D/g, '');
  const docTipoEfectivo =
    Number(arcaData?.docTipo) > 0
      ? Number(arcaData.docTipo)
      : recDocDig.length === 11
        ? 80
        : recDocDig.length >= 7 && recDocDig.length <= 8
          ? 96
          : 99;

  const nombreCandidato = String(receptor?.nombre || receptor?.receptorNombre || '').trim();
  const recNombre =
    nombreCandidato && !(docTipoEfectivo === 80 && /^consumidor final$/i.test(nombreCandidato))
      ? nombreCandidato
      : docTipoEfectivo === 80 && recDocDig.length === 11
        ? `CUIT ${formatCUIT(recDocDig)}`
        : docTipoEfectivo === 96 && recDocDig
          ? `DNI ${recDocDig}`
          : 'Consumidor Final';

  const recDom = String(receptor?.domicilio || '').trim();
  const recCondIva = String(
    receptor?.condicionIva ||
      arcaData?.condicionIvaTexto ||
      arcaData?.condicionIvaDescripcion ||
      arcaData?.condicionIva ||
      (docTipoEfectivo === 80 ? 'Responsable Monotributo' : 'Consumidor Final')
  ).trim();

  const recBoxH = recDom ? 22 : 17;
  if (esMinimalHeader) {
    // Minimalista: bloque abierto sin caja cerrada, solo fina barra vertical izquierda
    doc.setFillColor(...rgb);
    doc.rect(M, cursorY + 1, 1.0, recBoxH - 2, 'F');
  } else if (esModernoHeader) {
    // Moderno: tarjeta suave teñida con el color de marca
    doc.setFillColor(...rgbSoft);
    doc.setDrawColor(...rgbMid);
    doc.setLineWidth(0.35);
    doc.roundedRect(M, cursorY, W - M * 2, recBoxH, 2.8, 2.8, 'FD');
  } else {
    // Clásico: fondo blanco con borde fino gris formal
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.45);
    doc.rect(M, cursorY, W - M * 2, recBoxH, 'FD');
  }

  doc.setTextColor(...(esClasicoHeader ? [71, 85, 105] : rgbTextoMarcaSobreBlanco));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(esPresupuesto ? 'DATOS DEL CLIENTE' : 'DATOS DEL RECEPTOR', M + 3.8, cursorY + 4.8);

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.text(recNombre, M + 3.8, cursorY + 10.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  let docTexto = 'Sin identificar (Consumidor Final)';
  if (docTipoEfectivo === 80 && recDocDig) {
    docTexto = `CUIT: ${formatCUIT(recDocDig)}`;
  } else if (docTipoEfectivo === 96 && recDocDig) {
    docTexto = `DNI: ${recDocDig}`;
  } else if (docTipoEfectivo !== 99 && recDocDig) {
    docTexto = `Documento: ${recDocDig}`;
  }
  doc.text(docTexto, W - M - 3.5, cursorY + 10.2, { align: 'right' });

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  doc.text(`Condición frente al IVA: ${recCondIva}`, M + 3.8, cursorY + 14.8);

  if (recDom) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(7.8);
    doc.text(`Domicilio: ${recDom}`, M + 3.8, cursorY + 19.4, { maxWidth: W - M * 2 - 7 });
  }

  cursorY += recBoxH + (esMinimalHeader ? 8 : 6);

  // 7. Tabla de Ítems
  const itemsNorm = itemsPreNorm;

  const colDescX = M + 3;
  const colCantX = 128;
  const colPuX = 158;
  const colSubX = W - M - 3;

  // Encabezado de tabla netamente distinto por estilo
  if (esModernoHeader) {
    doc.setFillColor(...rgb);
    doc.roundedRect(M, cursorY, W - M * 2, 8.4, 2, 2, 'F');
    doc.setTextColor(...rgbTextoSobreMarca);
  } else if (esMinimalHeader) {
    doc.setDrawColor(...rgb);
    doc.setLineWidth(0.5);
    doc.line(M, cursorY + 7.4, W - M, cursorY + 7.4);
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
  } else {
    // Clásico: gris claro formal con borde fino
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.45);
    doc.rect(M, cursorY, W - M * 2, 8.2, 'FD');
    doc.setTextColor(15, 23, 42);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.text('DESCRIPCIÓN', colDescX, cursorY + 5.3);
  doc.text('CANT.', colCantX, cursorY + 5.3, { align: 'right' });
  doc.text('P. UNITARIO', colPuX, cursorY + 5.3, { align: 'right' });
  doc.text('SUBTOTAL', colSubX, cursorY + 5.3, { align: 'right' });
  cursorY += esMinimalHeader ? 9.8 : 9.4;

  let totalGeneral = 0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);

  const limiteYTabla = esPresupuesto ? 226 : 212;

  itemsNorm.forEach((it, idx) => {
    totalGeneral += it.subtotal;
    const lineasDesc = doc.splitTextToSize(it.descripcion, 102);
    const altoFila = Math.max(7.5, lineasDesc.length * 4.4 + 3);

    if (cursorY + altoFila > limiteYTabla) {
      doc.addPage();
      dibujarDecoracionSuperior(doc, estilo, rgb, rgbSoft, rgbMid);
      cursorY = 26;
    }

    if (idx % 2 === 1 && !esMinimalHeader) {
      doc.setFillColor(...(esModernoHeader ? rgbSoft : [248, 250, 252]));
      doc.rect(M, cursorY - 1, W - M * 2, altoFila, 'F');
    }

    doc.setTextColor(30, 41, 59);
    doc.text(lineasDesc, colDescX, cursorY + 3.5);
    doc.text(String(it.cantidad), colCantX, cursorY + 3.5, { align: 'right' });
    doc.text(formatARS(it.precioUnitario), colPuX, cursorY + 3.5, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatARS(it.subtotal), colSubX, cursorY + 3.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    doc.setDrawColor(esMinimalHeader ? 226 : 203, esMinimalHeader ? 232 : 213, esMinimalHeader ? 240 : 225);
    doc.setLineWidth(esMinimalHeader ? 0.18 : 0.25);
    doc.line(M, cursorY + altoFila - 1, W - M, cursorY + altoFila - 1);
    cursorY += altoFila;
  });

  cursorY += esMinimalHeader ? 8 : 5;

  // 8. Bloque de Totales + Observaciones
  const totalBoxW = 76;
  const totalBoxX = W - M - totalBoxW;
  const totalBoxH = 18;

  // Observaciones a la izquierda
  const obsTexto = String(observaciones || '').trim();
  const pieComercial = String(cfgDiseno.pieComercial || '').trim();
  if (obsTexto || pieComercial) {
    const obsW = totalBoxX - M - 6;
    const obsX = M;
    const textoFinalObs = [obsTexto, pieComercial].filter(Boolean).join('\n');
    const lineasObs = doc.splitTextToSize(textoFinalObs, obsW - 6);
    const altoObs = Math.max(totalBoxH, lineasObs.length * 4.2 + 9);

    if (esModernoHeader) {
      doc.setFillColor(...rgbSoft);
      doc.setDrawColor(...rgbMid);
      doc.setLineWidth(0.35);
      doc.roundedRect(obsX, cursorY, obsW, altoObs, 2.5, 2.5, 'FD');
    } else if (esClasicoHeader) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.4);
      doc.rect(obsX, cursorY, obsW, altoObs, 'FD');
    } else {
      // Minimalista: sin caja cerrada
      doc.setFillColor(...rgb);
      doc.rect(obsX, cursorY + 1, 0.9, altoObs - 2, 'F');
    }

    const textObsX = obsX + 3.5;

    doc.setTextColor(...(esClasicoHeader ? [51, 65, 85] : rgbTextoMarcaSobreBlanco));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.text(
      esPresupuesto ? 'CONDICIONES / OBSERVACIONES' : 'OBSERVACIONES',
      textObsX,
      cursorY + 5
    );
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(lineasObs, textObsX, cursorY + 9.5);
  }

  // Caja de Total General a la derecha — diferenciada según plantilla
  if (esModernoHeader) {
    doc.setFillColor(...rgb);
    doc.roundedRect(totalBoxX, cursorY, totalBoxW, totalBoxH, 3, 3, 'F');
    doc.setTextColor(...rgbTextoSobreMarca);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text('IMPORTE TOTAL', totalBoxX + 4.5, cursorY + 6.2);
    doc.setFontSize(14.5);
    doc.text(formatARS(totalGeneral), totalBoxX + totalBoxW - 4.5, cursorY + 13.8, { align: 'right' });
  } else if (esMinimalHeader) {
    // Minimalista: sin caja rellena, solo línea superior fina en color de marca
    doc.setDrawColor(...rgb);
    doc.setLineWidth(0.8);
    doc.line(totalBoxX + 8, cursorY + 1, W - M, cursorY + 1);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text('IMPORTE TOTAL', W - M, cursorY + 6.4, { align: 'right' });
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.setFontSize(15.5);
    doc.text(formatARS(totalGeneral), W - M, cursorY + 13.8, { align: 'right' });
  } else {
    // Clásico: recuadro formal blanco/gris claro con borde oscuro y cifra en color de marca
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.6);
    doc.rect(totalBoxX, cursorY, totalBoxW, totalBoxH, 'FD');
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text('IMPORTE TOTAL', totalBoxX + 4.5, cursorY + 6.2);
    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.setFontSize(14.5);
    doc.text(formatARS(totalGeneral), totalBoxX + totalBoxW - 4.5, cursorY + 13.8, { align: 'right' });
  }

  // 9. Pie reglamentario ARCA (QR + CAE + Vto. CAE) para FACTURA, o cierre cordial para PRESUPUESTO
  if (!esPresupuesto) {
    const yArca = 240;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(M, yArca, W - M * 2, 36, 3, 3, 'FD');

    const caeValor = String(arcaData?.cae || 'Pendiente de autorización').trim();
    const vtoCaeCrudo = extraerVtoCae(arcaData);
    // Si por algún motivo vino solo fecha emisión y CAE sin vto en registros muy antiguos, estimar +10 días reglamentarios ARCA
    const vtoCaeValor = vtoCaeCrudo
      ? formatFechaAR(vtoCaeCrudo)
      : caeValor && /^\d{14}$/.test(caeValor)
        ? formatFechaAR(sumarDiasFechaISO(fechaEmisionISO, 10))
        : '-';

    let qrDibujado = false;
    if (qrArcaDataUrl) {
      try {
        doc.addImage(qrArcaDataUrl, 'PNG', M + 3.5, yArca + 3, 30, 30, undefined, 'FAST');
        qrDibujado = true;
      } catch {
        qrDibujado = false;
      }
    }
    if (!qrDibujado) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(M + 3.5, yArca + 3, 30, 30, 1.5, 1.5, 'FD');
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text('QR ARCA', M + 18.5, yArca + 19, { align: 'center' });
    }

    const xInfoArca = M + 38;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.text('ARCA — Comprobante Autorizado (QR RG 4892)', xInfoArca, yArca + 7.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(`Condición frente al IVA del receptor: ${recCondIva} (RG 5616)`, xInfoArca, yArca + 12.8, {
      maxWidth: 138
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Esta Administración Federal no se responsabiliza por los datos ingresados en el detalle de la operación.',
      xInfoArca,
      yArca + 17.5,
      { maxWidth: 138 }
    );

    doc.setTextColor(...rgbTextoMarcaSobreBlanco);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.3);
    doc.text(`CAE N°: ${caeValor}`, xInfoArca, yArca + 26);
    doc.setTextColor(30, 41, 59);
    doc.text(`Fecha de Vto. de CAE: ${vtoCaeValor}`, xInfoArca, yArca + 31.5);
    if (pieComercial) {
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.text(pieComercial, W / 2, 282, { align: 'center', maxWidth: W - M * 2 });
    }
  } else {
    if (pieComercial) {
      doc.setTextColor(55, 65, 81);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.text(pieComercial, W / 2, 270, { align: 'center', maxWidth: W - M * 2 });
    }
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.text(
      'Presupuesto orientativo — Documento no válido como factura ni como comprobante fiscal.',
      W / 2,
      276,
      { align: 'center' }
    );
  }

  // 10. Decoración inferior según estilo
  dibujarDecoracionInferior(doc, estilo, rgb, rgbSoft, rgbMid);

  const blob = doc.output('blob');
  const numLimpio = nroParseado.formateado.replace(/[^a-zA-Z0-9-]/g, '');
  let filename;
  if (esPresupuesto) {
    filename = `Presupuesto_${numLimpio}.pdf`;
  } else {
    const tipoArchivo = metaArca.titulo.includes('CR')
      ? `Nota_de_Credito_${metaArca.letra}`
      : `Factura_${metaArca.letra}`;
    filename = `${tipoArchivo}_${numLimpio}_Diseñada.pdf`;
  }

  return { blob, filename, doc, total: totalGeneral };
}
