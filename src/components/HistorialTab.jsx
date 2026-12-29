import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileDown,
  FileText,
  History,
  Search,
  Share2,
  X,
  XCircle
} from 'lucide-react';
import {
  extraerVtoCae,
  formatARS,
  formatCUIT,
  formatFechaAR,
  limpiarFechasLargasEnTexto
} from '../utils/fiscalCalculations.js';
import {
  compartirDocumento,
  descargarBlob,
  generarPdfComprobante,
  generarPdfConstancia
} from '../utils/documentHelpers.js';
import {
  calcularFacturacionNetaVentas,
  esNotaDeCreditoComprobante,
  extraerFacturaAsociadaDeVenta,
  obtenerEstadoAnulacionFactura
} from '../utils/flujoComercial.js';
import {
  leerDisenoEfectivoCliente,
  leerItemsFacturaLocal,
  leerMetaFacturaLocal
} from '../utils/marcaDiseno.js';
import { generarComprobantePDF } from '../utils/pdfComprobante.js';
import {
  esBienDeUsoGasto,
  esGastoPersonalArt20IncE
} from '../utils/ocrMapper.js';
import { compartirComprobantePorWhatsApp } from '../utils/facturaPdfActions.js';
import ComprobanteActionMenu from './ComprobanteActionMenu.jsx';
import ComprobantePreviewModal from './ComprobantePreviewModal.jsx';
import LoadingOverlay from './LoadingOverlay.jsx';

const FILTROS_TIPO_DOCUMENTO = ['Todos', 'VEP', 'Constancia', 'F. 184', 'F. 152', 'Factura / NC'];
const FILTROS_TIPO_GASTO = [
  { id: 'Todos', label: 'Todos' },
  { id: 'NEGOCIO', label: 'Del negocio' },
  { id: 'PERSONAL', label: 'Personal' },
  { id: 'BIEN_DE_USO', label: 'Bien de uso' }
];

function esDocumentoFacturaONc(doc) {
  if (!doc || typeof doc !== 'object') return false;
  const tipoBase = `${doc.tipo || ''} ${doc.tipoDocumento || ''} ${doc.impuesto || ''}`.toLowerCase();
  if (/\bvep\b|constancia|inscripci[oó]n|184|152|credencial/.test(tipoBase)) {
    return false;
  }
  const texto = [
    doc.tipo,
    doc.impuesto,
    doc.detalle,
    doc.observaciones,
    doc.observacionesLimpias,
    doc.tipoComprobante
  ]
    .filter(Boolean)
    .join(' ');
  return /factura|nota\s*de\s*cr[eé]dito|nota_credito|\bnc\b|\bfact\.\s*n|comprobante\s*[abc]\b|\bcae\s*:/i.test(
    texto
  );
}

function coincideFiltroTipoDocumento(doc, filtro) {
  if (filtro === 'Todos') return true;
  const textoTipo = `${doc?.tipo || ''} ${doc?.tipoDocumento || ''} ${doc?.impuesto || ''} ${doc?.detalle || ''}`.toLowerCase();
  if (filtro === 'VEP') {
    return /\bvep\b/.test(textoTipo);
  }
  if (filtro === 'F. 184') {
    return /184/.test(textoTipo);
  }
  if (filtro === 'F. 152') {
    return /152|credencial/.test(textoTipo);
  }
  if (filtro === 'Constancia') {
    return /constancia|inscripci/.test(textoTipo) && !/184|152|credencial/.test(textoTipo);
  }
  if (filtro === 'Factura / NC') {
    return esDocumentoFacturaONc(doc);
  }
  return true;
}

export default function HistorialTab({
  cliente,
  ventas = [],
  comprasGastos = [],
  solicitudesDocumentos = [],
  solapaInicial = 'compras',
  soloSolapa = '',
  solapaNonce = 0,
  actualizando = false,
  anulacionesMapa = {},
  permiteDisenoFactura = false,
  onDuplicarFactura = null,
  onAnularFactura = null,
  onDestrabarAnulacion = null,
  onAbrirImportarHistorialArca = null,
  onToast
}) {
  const [solapaEstado, setSolapaEstado] = useState(soloSolapa || solapaInicial); // 'ventas' | 'compras' | 'documentos'
  const solapa = soloSolapa || solapaEstado;
  const setSolapa = (val) => {
    if (!soloSolapa) setSolapaEstado(val);
  };
  const [periodo, setPeriodo] = useState('Todos');
  const [filtroTipoDoc, setFiltroTipoDoc] = useState('Todos');
  const [filtroTipoGasto, setFiltroTipoGasto] = useState('Todos');
  const [busqueda, setBusqueda] = useState('');
  const [visorItem, setVisorItem] = useState(null);
  const [visorFactura, setVisorFactura] = useState(null); // { comprobante, estadoAnul }
  const [overlayMsg, setOverlayMsg] = useState('');
  const [errorPdf, setErrorPdf] = useState('');

  useEffect(() => {
    if (soloSolapa) {
      setSolapaEstado(soloSolapa);
    } else if (solapaInicial) {
      setSolapaEstado(solapaInicial);
    }
  }, [soloSolapa, solapaInicial, solapaNonce]);

  const listaActual = solapa === 'ventas' ? ventas : comprasGastos;

  // Períodos disponibles (YYYY-MM)
  const periodosDisponibles = useMemo(() => {
    const set = new Set();
    [...ventas, ...comprasGastos].forEach((item) => {
      const p = item.periodo || String(item.fecha || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(p)) set.add(p);
    });
    return ['Todos', ...Array.from(set).sort((a, b) => (a < b ? 1 : -1))];
  }, [ventas, comprasGastos]);

  // Filtrado por período + texto/monto (Ventas / Compras y Gastos)
  const filtrados = useMemo(() => {
    if (solapa === 'documentos') return [];
    const q = busqueda.trim().toLowerCase();
    return listaActual.filter((item) => {
      const itemPeriodo = item.periodo || String(item.fecha || '').slice(0, 7);
      if (periodo !== 'Todos' && itemPeriodo !== periodo) return false;
      if (solapa === 'compras' && filtroTipoGasto !== 'Todos') {
        const esPer = esGastoPersonalArt20IncE(item);
        const esBdu = esBienDeUsoGasto(item);
        if (filtroTipoGasto === 'PERSONAL' && !esPer) return false;
        if (filtroTipoGasto === 'BIEN_DE_USO' && !esBdu) return false;
        if (filtroTipoGasto === 'NEGOCIO' && (esPer || esBdu)) return false;
      }
      if (!q) return true;

      const campos = [
        item.tipoComprobante,
        item.numeroComprobante,
        item.cae,
        item.receptorNombre,
        item.receptorDocumento,
        item.descripcion,
        item.proveedor,
        item.clasificacion,
        item.categoriaGasto,
        item.observacion,
        item.estado,
        item.motivoObservacion,
        String(item.importe || ''),
        formatARS(item.importe)
      ]
        .join(' ')
        .toLowerCase();

      return campos.includes(q);
    });
  }, [listaActual, periodo, busqueda, solapa, filtroTipoGasto]);

  // Filtrado de Documentos del Estudio (VEPs, Constancias, Facturas y NC)
  const documentosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return solicitudesDocumentos.filter((doc) => {
      if (!coincideFiltroTipoDocumento(doc, filtroTipoDoc)) return false;
      if (!q) return true;
      const campos = [
        limpiarFechasLargasEnTexto(doc.tipo),
        limpiarFechasLargasEnTexto(doc.detalle),
        limpiarFechasLargasEnTexto(doc.periodo),
        limpiarFechasLargasEnTexto(doc.observacionesLimpias),
        doc.estado,
        formatFechaAR(doc.fecha)
      ]
        .join(' ')
        .toLowerCase();
      return campos.includes(q);
    });
  }, [solicitudesDocumentos, filtroTipoDoc, busqueda]);

  const documentosConPdfListo = useMemo(
    () =>
      documentosFiltrados.filter((doc) => {
        const estLower = String(doc.estado || '').toLowerCase();
        const esEnviadoDoc =
          estLower.includes('enviad') ||
          estLower.includes('emitid') ||
          estLower.includes('cae') ||
          estLower.includes('listo');
        const tieneLink = Boolean(doc.urlDescarga || doc.pdfUrl || doc.urlVista);
        const esFac = esDocumentoFacturaONc(doc);
        return (tieneLink || (esFac && esEnviadoDoc)) && !estLower.includes('rechaz') && !estLower.includes('cancel');
      }).length,
    [documentosFiltrados]
  );

  const sumaTotalFiltrada = useMemo(() => {
    if (solapa === 'ventas') {
      return calcularFacturacionNetaVentas(filtrados).neto;
    }
    return filtrados.reduce((acc, item) => {
      // Comprobantes duplicados no suman al total
      if (String(item.estado || '').toLowerCase().includes('duplicado')) {
        return acc;
      }
      return acc + (Number(item.importe) || 0);
    }, 0);
  }, [filtrados, solapa]);

  const obtenerEstiloEstado = (estadoRaw) => {
    const est = String(estadoRaw || '').toLowerCase();
    if (est.includes('emitida') || est.includes('cae')) {
      return {
        label: 'Emitida / Con CAE',
        cls: 'bg-emerald-100 text-emerald-900 border-emerald-200',
        Icon: CheckCircle2,
        esError: false
      };
    }
    if (est.includes('registrado')) {
      return {
        label: 'Registrado',
        cls: 'bg-emerald-100 text-emerald-900 border-emerald-200',
        Icon: CheckCircle2,
        esError: false
      };
    }
    if (est.includes('duplicado')) {
      return {
        label: 'Duplicado',
        cls: 'bg-red-100 text-red-900 border-red-200',
        Icon: XCircle,
        esError: true
      };
    }
    if (est.includes('observado') || est.includes('ilegible') || est.includes('rechaz')) {
      return {
        label: 'Observado / Ilegible',
        cls: 'bg-red-100 text-red-900 border-red-200',
        Icon: AlertCircle,
        esError: true
      };
    }
    return {
      label: est.includes('solicitada') ? 'Solicitada / En revisión' : 'En revisión',
      cls: 'bg-amber-100 text-amber-900 border-amber-200',
      Icon: Clock,
      esError: false
    };
  };

  const generarPdfFacturaEstilizado = async (item) => {
    const diseno = leerDisenoEfectivoCliente(cliente?.CUIT, cliente, permiteDisenoFactura);
    const metaGuardada = leerMetaFacturaLocal(cliente?.CUIT, {
      cae: item.cae,
      numeroComprobante: item.numeroComprobante,
      id: item.id
    });
    const itemsGuardados =
      Array.isArray(item.items) && item.items.length > 0
        ? item.items
        : leerItemsFacturaLocal(cliente?.CUIT, {
            cae: item.cae,
            numeroComprobante: item.numeroComprobante,
            id: item.id
          });

    const itemsFinal =
      itemsGuardados && itemsGuardados.length > 0
        ? itemsGuardados
        : [
            {
              descripcion: item.descripcion || item.tipoComprobante || 'Servicios profesionales',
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
      item.condicionIvaReceptorId || metaGuardada?.condicionIvaReceptorId || (docTipoFinal === 99 ? 5 : null);

    const conceptoFinal = item.concepto || metaGuardada?.concepto || 'Servicios';
    const conceptoCodigoFinal =
      Number(item.conceptoCodigo || metaGuardada?.conceptoCodigo) ||
      (conceptoFinal === 'Productos' ? 1 : 2);
    const vtoCaeFinal = extraerVtoCae(item) || extraerVtoCae(metaGuardada) || '';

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
      observaciones: item.esImportadoArca
        ? [
            item.observacion || '',
            `Comprobante importado desde ${item.badgeOrigen || 'ARCA'} (constancia visual de referencia).`
          ]
            .filter(Boolean)
            .join(' · ')
        : item.observacion || '',
      arcaData: {
        tipoComprobante: item.tipoComprobante || 'Factura C',
        cbteTipo: item.cbteTipo || metaGuardada?.cbteTipo || null,
        numeroComprobante: item.numeroComprobante || '00001-00000001',
        facturaAsociada: item.facturaAsociada || extraerFacturaAsociadaDeVenta(item) || '',
        puntoVenta: item.puntoVenta || cliente?.Punto_Venta || 1,
        fecha: item.fecha,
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
  };

  const buscarVentaDesdeDocumento = (doc) => {
    const texto = `${doc?.tipo || ''} ${doc?.impuesto || ''} ${doc?.detalle || ''} ${doc?.observaciones || ''}`;
    const matchCae = texto.match(/\b(\d{14})\b/);
    const matchNro = texto.match(/(\d{4,5}-\d{8})/);
    const caeDoc = matchCae ? matchCae[1] : '';
    const nroDoc = matchNro ? matchNro[1] : '';

    const encontrada = ventas.find((v) => {
      if (caeDoc && String(v.cae || '').trim() === caeDoc) return true;
      if (nroDoc && String(v.numeroComprobante || '').includes(nroDoc)) return true;
      return false;
    });
    if (encontrada) return encontrada;

    const matchImp = texto.match(/\$\s*([\d.]+(?:,\d{1,2})?)/);
    let importe = 0;
    if (matchImp && matchImp[1]) {
      const n = parseFloat(matchImp[1].replace(/\./g, '').replace(',', '.'));
      if (!Number.isNaN(n)) importe = n;
    }

    return {
      id: doc.id,
      tipoComprobante: /cr[eé]dito|\bnc\b/i.test(texto) ? 'Nota de Crédito C' : 'Factura C',
      numeroComprobante: nroDoc || '00001-00000001',
      puntoVenta: cliente?.Punto_Venta || 1,
      fecha: doc.fecha,
      receptorNombre: 'Consumidor Final',
      descripcion: limpiarFechasLargasEnTexto(doc.detalle || doc.tipo || 'Servicios'),
      importe,
      cae: caeDoc
    };
  };

  const handleDescargarPdf = async (item) => {
    const tipoSolapa = item._solapa || solapa;
    const esVentaOFactura =
      tipoSolapa === 'ventas' || (tipoSolapa !== 'compras' && esDocumentoFacturaONc(item));

    setErrorPdf('');
    setOverlayMsg('Generando comprobante PDF...');
    try {
      if (esVentaOFactura) {
        const { blob, filename } = await generarPdfFacturaEstilizado(item);
        descargarBlob(blob, filename);
        onToast(`Factura descargada: ${filename}`);
        return;
      }
      if (item.archivoUrl && item.archivoUrl.startsWith('http')) {
        window.open(item.archivoUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      const blob = generarPdfComprobante(item, tipoSolapa, cliente);
      const nombre = `Compra_${item.numeroComprobante || item.id}.pdf`.replace(/\s+/g, '_');
      descargarBlob(blob, nombre);
      onToast('PDF descargado.');
    } catch (err) {
      const msg = err?.message || String(err) || 'Error desconocido al generar el PDF.';
      setErrorPdf(`No se pudo generar el PDF diseñado: ${msg}`);
      onToast(`Error PDF: ${msg}`, 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleCompartir = async (item) => {
    const tipoSolapa = item._solapa || solapa;
    const esVentaOFactura =
      tipoSolapa === 'ventas' || (tipoSolapa !== 'compras' && esDocumentoFacturaONc(item));

    setErrorPdf('');
    setOverlayMsg('Generando comprobante PDF...');
    try {
      const titulo = esVentaOFactura
        ? `${item.tipoComprobante || 'Factura C'} ${item.numeroComprobante || ''}`.trim()
        : `Comprobante ${item.proveedor}`;
      const texto = `${titulo} • Fecha: ${formatFechaAR(item.fecha)} • Importe: ${formatARS(item.importe)}${
        item.cae ? ` • CAE: ${item.cae}` : ''
      }`;

      let blob = null;
      let nombreArchivo = `${titulo.replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`;
      if (esVentaOFactura) {
        const resPdf = await generarPdfFacturaEstilizado(item);
        blob = resPdf.blob;
        nombreArchivo = resPdf.filename;
      } else if (!(item.archivoUrl && item.archivoUrl.startsWith('http'))) {
        blob = generarPdfComprobante(item, tipoSolapa, cliente);
      }

      const res = await compartirDocumento({
        titulo,
        texto,
        url:
          !esVentaOFactura && item.archivoUrl && item.archivoUrl.startsWith('http')
            ? item.archivoUrl
            : undefined,
        blob,
        nombreArchivo
      });
      if (res.shared) {
        onToast(
          res.method === 'download-fallback'
            ? `PDF descargado para compartir: ${nombreArchivo}`
            : 'Comprobante listo para compartir.'
        );
      }
    } catch (err) {
      const msg = err?.message || String(err) || 'Error desconocido al compartir el PDF.';
      setErrorPdf(`No se pudo generar o compartir el PDF diseñado: ${msg}`);
      onToast(`Error PDF: ${msg}`, 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleCompartirVentaWhatsApp = async (item) => {
    setErrorPdf('');
    setOverlayMsg('Preparando comprobante para compartir...');
    try {
      const res = await compartirComprobantePorWhatsApp({
        item,
        cliente,
        permiteDisenoFactura
      });
      if (res?.shared) {
        onToast(
          res.method === 'whatsapp-url'
            ? 'Resumen listo para enviar por WhatsApp.'
            : res.method === 'download-fallback'
              ? `PDF descargado para compartir: ${res.filename}`
              : 'Comprobante listo para compartir.'
        );
      }
    } catch (err) {
      const msg = err?.message || String(err) || 'Error desconocido al compartir el PDF.';
      setErrorPdf(`No se pudo generar o compartir el PDF diseñado: ${msg}`);
      onToast(`Error PDF: ${msg}`, 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleDescargarDocumentoEstudio = async (doc) => {
    // Nunca redirigir a Drive plano para Facturas/NC: generar siempre con el diseño del cliente
    if (esDocumentoFacturaONc(doc)) {
      setErrorPdf('');
      setOverlayMsg('Generando comprobante PDF...');
      try {
        const ventaObj = buscarVentaDesdeDocumento(doc);
        const { blob, filename } = await generarPdfFacturaEstilizado(ventaObj);
        descargarBlob(blob, filename);
        onToast(`Factura descargada: ${filename}`);
      } catch (err) {
        const msg = err?.message || String(err) || 'Error desconocido al generar el PDF.';
        setErrorPdf(`No se pudo generar el PDF diseñado de la factura: ${msg}`);
        onToast(`Error PDF: ${msg}`, 'error');
      } finally {
        setOverlayMsg('');
      }
      return;
    }

    const linkFinal = doc?.urlDescarga || doc?.pdfUrl || doc?.urlVista;
    if (!linkFinal) return;
    if (linkFinal.includes('/demo-')) {
      const esVep = String(doc.tipo || '').toLowerCase().includes('vep');
      if (esVep) {
        onToast('En modo producción este botón descarga directamente el PDF real del VEP desde Google Drive.');
        return;
      }
      const blob = generarPdfConstancia(cliente);
      descargarBlob(blob, `${String(doc.tipo || 'Documento').replace(/\s+/g, '_')}_${cliente.CUIT}.pdf`);
      onToast('PDF descargado en tu dispositivo.');
      return;
    }
    window.open(linkFinal, '_blank', 'noopener,noreferrer');
    onToast('Abriendo PDF para descargar...');
  };

  const handleCompartirDocumentoEstudio = async (doc) => {
    if (esDocumentoFacturaONc(doc)) {
      setErrorPdf('');
      setOverlayMsg('Generando comprobante PDF...');
      try {
        const ventaObj = buscarVentaDesdeDocumento(doc);
        const { blob, filename } = await generarPdfFacturaEstilizado(ventaObj);
        const res = await compartirDocumento({
          titulo: `${ventaObj.tipoComprobante} ${ventaObj.numeroComprobante || ''}`.trim(),
          texto: `${ventaObj.tipoComprobante} • Fecha: ${formatFechaAR(ventaObj.fecha)} • Importe: ${formatARS(ventaObj.importe)}`,
          blob,
          nombreArchivo: filename
        });
        if (res.shared) {
          onToast(
            res.method === 'download-fallback'
              ? `PDF descargado para compartir: ${filename}`
              : 'Comprobante listo para compartir.'
          );
        }
      } catch (err) {
        const msg = err?.message || String(err) || 'Error desconocido al compartir el PDF.';
        setErrorPdf(`No se pudo generar o compartir el PDF diseñado: ${msg}`);
        onToast(`Error PDF: ${msg}`, 'error');
      } finally {
        setOverlayMsg('');
      }
      return;
    }

    const linkCompartir = doc?.urlVista || doc?.pdfUrl || doc?.urlDescarga;
    if (!linkCompartir) return;
    const esDemoLink = linkCompartir.includes('/demo-');
    const esVep = String(doc.tipo || '').toLowerCase().includes('vep');
    const blob = esDemoLink && !esVep ? generarPdfConstancia(cliente) : null;
    const tipoLimpio = limpiarFechasLargasEnTexto(doc.tipo || 'Documento');
    const detalleLimpio = limpiarFechasLargasEnTexto(doc.detalle || '');

    const res = await compartirDocumento({
      titulo: `${tipoLimpio} — ${cliente.Cliente}`,
      texto: `${tipoLimpio}${detalleLimpio ? ` (${detalleLimpio})` : ''} — GR Estudio Impositivo Digital`,
      url: esDemoLink ? undefined : linkCompartir,
      blob,
      nombreArchivo: `${tipoLimpio.replace(/\s+/g, '_')}_${cliente.CUIT}.pdf`
    });

    if (res.shared) {
      onToast(
        res.method === 'clipboard-fallback'
          ? 'Enlace del PDF copiado para compartir.'
          : res.method === 'download-fallback'
            ? 'PDF descargado para compartir.'
            : 'Documento listo para compartir.'
      );
    }
  };

  return (
    <div className="space-y-4">
      <LoadingOverlay
        visible={Boolean(overlayMsg) || actualizando}
        message={overlayMsg || 'Actualizando historial...'}
      />

      {errorPdf && (
        <div className="p-3.5 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span className="break-words">{errorPdf}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorPdf('')}
            className="text-red-700 hover:text-red-950 shrink-0"
            aria-label="Cerrar error de PDF"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cabecera + Solapas Internas */}
      <section className="bg-white dark:bg-night-card rounded-2xl shadow-sm border border-slate-200/80 dark:border-white/10 p-4 space-y-3.5 transition-colors">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-petroleo dark:text-hueso leading-tight">
              {soloSolapa === 'ventas'
                ? 'Mis Facturas / Ventas'
                : soloSolapa === 'compras'
                  ? 'Mis Gastos'
                  : soloSolapa === 'documentos'
                    ? 'Documentos del Estudio'
                    : 'Historial y Documentos'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {soloSolapa === 'ventas'
                ? 'Consultá tus Facturas C, Notas de Crédito y descargá los PDFs.'
                : soloSolapa === 'compras'
                  ? 'Consultá todos los tickets, facturas y extractos enviados al estudio.'
                  : soloSolapa === 'documentos'
                    ? 'VEPs, Constancias y comprobantes enviados por el estudio.'
                    : 'Consultá tus ventas, compras y todos los PDFs enviados por el estudio.'}
            </p>
          </div>
          {solapa === 'ventas' && onAbrirImportarHistorialArca && (
            <button
              type="button"
              onClick={onAbrirImportarHistorialArca}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F4C5C]/10 dark:bg-white/10 hover:bg-[#0F4C5C]/20 dark:hover:bg-white/15 border border-[#0F4C5C]/25 dark:border-white/15 text-[#0F4C5C] dark:text-hueso text-[11px] font-extrabold shrink-0 transition"
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>Importar historial ARCA</span>
            </button>
          )}
        </div>

        {/* 1. Tres solapas internas (ocultas si se muestra una sección fija) */}
        {!soloSolapa && (
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-night-bg rounded-2xl">
            <button
              type="button"
              onClick={() => setSolapa('ventas')}
              className={`min-h-[44px] py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold leading-tight flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-center transition ${
                solapa === 'ventas'
                  ? 'bg-petroleo dark:bg-[#176b80] text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-petroleo dark:hover:text-white'
              }`}
            >
              <span>Ventas</span>
              <span className="opacity-80 text-[10px] sm:text-[11px] tabular-nums">({ventas.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSolapa('compras')}
              className={`min-h-[44px] py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold leading-tight flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-center transition ${
                solapa === 'compras'
                  ? 'bg-ladrillo text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-ladrillo dark:hover:text-white'
              }`}
            >
              <span>Compras y Gastos</span>
              <span className="opacity-80 text-[10px] sm:text-[11px] tabular-nums">({comprasGastos.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSolapa('documentos')}
              className={`min-h-[44px] py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold leading-tight flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-center transition ${
                solapa === 'documentos'
                  ? 'bg-petroleo dark:bg-[#176b80] text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-petroleo dark:hover:text-white'
              }`}
            >
              <span>Documentos</span>
              <span className="opacity-80 text-[10px] sm:text-[11px] tabular-nums">({solicitudesDocumentos.length})</span>
            </button>
          </div>
        )}

        {/* 2. Filtros según solapa */}
        {solapa === 'documentos' ? (
          <div className="space-y-2.5">
            {/* Filtro rápido por tipo de documento */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {FILTROS_TIPO_DOCUMENTO.map((tipoFiltro) => {
                const activo = filtroTipoDoc === tipoFiltro;
                return (
                  <button
                    key={tipoFiltro}
                    type="button"
                    onClick={() => setFiltroTipoDoc(tipoFiltro)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold border transition ${
                      activo
                        ? 'bg-petroleo text-white border-petroleo shadow-sm'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-petroleo/40 hover:text-petroleo'
                    }`}
                  >
                    {tipoFiltro}
                  </button>
                );
              })}
            </div>

            {/* Buscador de documentos */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar VEP, constancia, factura, fecha..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-xs font-semibold focus:outline-none focus:border-petroleo"
              />
            </div>

            {/* Resumen superior de Documentos */}
            <div className="bg-petroleo text-white rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-hueso block">
                  Documentos mostrados
                </span>
                <strong className="text-base font-black">{documentosFiltrados.length}</strong>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase tracking-wider text-hueso block">
                  Listos en PDF
                </span>
                <strong className="text-base font-black">{documentosConPdfListo}</strong>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Filtros: Período + Buscador */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-5">
                <select
                  aria-label="Filtrar por período mensual"
                  value={periodo}
                  onChange={(e) => setPeriodo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-night-elevated text-xs font-extrabold text-petroleo dark:text-slate-100 focus:outline-none focus:border-petroleo"
                >
                  {periodosDisponibles.map((p) => (
                    <option key={p} value={p}>
                      {p === 'Todos' ? 'Todos los meses' : p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-7 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar texto, N° o monto..."
                  className="w-full min-h-[44px] pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-night-elevated text-slate-900 dark:text-slate-100 text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
            </div>

            {solapa === 'compras' && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {FILTROS_TIPO_GASTO.map((f) => {
                  const activo = filtroTipoGasto === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltroTipoGasto(f.id)}
                      className={`px-3 py-1 rounded-full text-[11px] font-extrabold border transition ${
                        activo
                          ? f.id === 'PERSONAL'
                            ? 'bg-violet-700 text-white border-violet-700'
                            : f.id === 'BIEN_DE_USO'
                              ? 'bg-sky-700 text-white border-sky-700'
                              : 'bg-petroleo text-white border-petroleo'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-petroleo/40'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Barra superior de totales filtrados */}
            <div className="bg-petroleo dark:bg-[#0B2A34] text-white rounded-2xl px-4 py-3 flex items-center justify-between gap-2 border border-transparent dark:border-white/10">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-hueso block">
                  Comprobantes filtrados
                </span>
                <strong className="text-base font-black tabular-nums">{filtrados.length}</strong>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase tracking-wider text-hueso block">
                  Suma total filtrada
                </span>
                <strong className="text-base font-black">{formatARS(sumaTotalFiltrada)}</strong>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Lista según solapa */}
      {solapa === 'documentos' ? (
        documentosFiltrados.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center border border-slate-200/80 space-y-2">
            <FileDown className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-extrabold text-slate-700">
              {solicitudesDocumentos.length === 0
                ? 'Todavía no tenés documentos enviados'
                : 'Sin documentos en este filtro'}
            </p>
            <p className="text-xs text-slate-500">
              {solicitudesDocumentos.length === 0
                ? 'Cuando el estudio te envíe un VEP, Constancia, Factura o Nota de Crédito, aparecerá acá para ver o compartir.'
                : 'Probá eligiendo “Todos” o borrando el texto del buscador.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {documentosFiltrados.map((doc) => {
              const estLower = String(doc.estado || '').toLowerCase();
              const esEnviado =
                estLower.includes('enviad') ||
                estLower.includes('emitid') ||
                estLower.includes('cae') ||
                estLower.includes('listo');
              const esError =
                estLower.includes('rechaz') ||
                estLower.includes('observ') ||
                estLower.includes('cancel');
              const tieneLinkPdf = Boolean(doc.urlDescarga || doc.pdfUrl || doc.urlVista);
              const esFacturaDoc = esDocumentoFacturaONc(doc);
              const tienePdfListo = (tieneLinkPdf || (esFacturaDoc && esEnviado)) && !esError;

              const badgeCls = esEnviado
                ? 'bg-emerald-100 text-emerald-900 border-emerald-200'
                : esError
                  ? 'bg-red-100 text-red-900 border-red-200'
                  : 'bg-amber-100 text-amber-900 border-amber-200';

              const tipoLimpio = limpiarFechasLargasEnTexto(doc.tipo || 'Documento');
              const detalleLimpio = limpiarFechasLargasEnTexto(doc.detalle || '');
              const obsLimpias = limpiarFechasLargasEnTexto(doc.observacionesLimpias || '');

              return (
                <article
                  key={doc.id}
                  className={`rounded-3xl p-4 shadow-sm border space-y-2.5 ${
                    tienePdfListo
                      ? 'bg-white border-emerald-200/90'
                      : 'bg-white border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-black text-petroleo leading-snug">
                        {tipoLimpio}
                        {doc.codigoCorrelativo ? (
                          <span className="ml-1.5 font-mono text-[10px] font-bold text-slate-500">
                            · {doc.codigoCorrelativo}
                          </span>
                        ) : null}
                      </p>
                      {(doc.fechaEmision || doc.fechaSolicitudTexto || doc.fecha) && (
                        <span className="text-[11px] text-slate-500 font-semibold">
                          {doc.fechaEmision
                            ? `Emitido: ${doc.fechaEmision}`
                            : doc.fechaSolicitudTexto || formatFechaAR(doc.fecha)}
                          {doc.periodo ? ` · Período ${doc.periodo}` : ''}
                        </span>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full border shrink-0 ${badgeCls}`}
                    >
                      {esEnviado ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : esError ? (
                        <AlertCircle className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>{doc.estado}</span>
                    </span>
                  </div>

                  {detalleLimpio && (
                    <p className="text-xs font-semibold text-slate-700 leading-snug">
                      {detalleLimpio}
                    </p>
                  )}

                  {obsLimpias && (
                    <p className="text-[11px] text-slate-600 leading-snug bg-[#F8FAFC] rounded-xl px-3 py-2 border border-slate-100">
                      {obsLimpias}
                    </p>
                  )}

                  {tienePdfListo && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDescargarDocumentoEstudio(doc)}
                        className="py-3 px-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Ver / Descargar PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCompartirDocumentoEstudio(doc)}
                        className="py-3 px-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                      >
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span>Compartir</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : actualizando && filtrados.length === 0 ? (
        <div className="space-y-3" aria-busy="true" aria-label="Cargando comprobantes">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="bg-white dark:bg-night-card rounded-2xl p-4 border border-slate-200/80 dark:border-white/10 space-y-3 animate-pulse"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="h-4 w-28 rounded-lg bg-slate-200 dark:bg-white/10" />
                <div className="h-5 w-16 rounded-full bg-slate-200 dark:bg-white/10" />
              </div>
              <div className="h-4 w-48 rounded-lg bg-slate-100 dark:bg-white/5" />
              <div className="h-12 w-full rounded-xl bg-slate-100 dark:bg-white/5" />
            </div>
          ))}
        </div>
      ) : filtrados.length === 0 ? (
        <div className="bg-white dark:bg-night-card rounded-2xl p-8 text-center border border-slate-200/80 dark:border-white/10 space-y-2">
          <FileText className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
            {listaActual.length === 0
              ? 'Todavía no hay comprobantes registrados'
              : 'Sin comprobantes en este filtro'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {periodo !== 'Todos' && busqueda.trim()
              ? 'Probá cambiando el período a “Todos los meses” o borrando el texto de búsqueda.'
              : periodo !== 'Todos'
                ? 'Probá cambiando el período a “Todos los meses”.'
                : busqueda.trim()
                  ? 'Probá borrando el texto de búsqueda.'
                  : 'Cuando cargues o emitas comprobantes, van a aparecer acá.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtrados.map((item) => {
            const est = obtenerEstiloEstado(item.estado);
            const EstadoIcon = est.Icon;
            const esNotaCredito = solapa === 'ventas' && esNotaDeCreditoComprobante(item);
            const esVentaEmitida =
              solapa === 'ventas' &&
              (String(item.estado || '').toLowerCase().includes('emitida') || Boolean(item.cae));
            const estadoAnul =
              solapa === 'ventas'
                ? obtenerEstadoAnulacionFactura(item, ventas, anulacionesMapa)
                : { anulada: false, anulacionPedida: false, ncNumero: '', puedeAnular: false };

            return (
              <article
                key={item.id}
                className={`bg-white dark:bg-night-card rounded-2xl p-4 shadow-sm border space-y-3 transition-colors ${
                  est.esError
                    ? 'border-red-300 dark:border-red-500/40'
                    : estadoAnul.anulada
                      ? 'border-red-200 dark:border-red-500/30 bg-red-50/20 dark:bg-red-500/5'
                      : estadoAnul.anulacionPedida
                        ? 'border-amber-300 dark:border-amber-400/35'
                        : 'border-slate-200/80 dark:border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {solapa === 'ventas' && (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black tracking-wide ${
                            esNotaCredito
                              ? 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                              : 'bg-petroleo-50 text-petroleo dark:bg-white/10 dark:text-hueso'
                          }`}
                        >
                          {esNotaCredito ? 'NC C' : 'FC C'}
                        </span>
                      )}
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatFechaAR(item.fecha)}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">•</span>
                      <span className="text-[11px] font-extrabold text-petroleo dark:text-slate-200">
                        {solapa === 'ventas' ? item.tipoComprobante : item.clasificacion}
                      </span>
                      {solapa === 'ventas' && item.esImportadoArca && item.badgeOrigen && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-[#0F4C5C]/10 dark:bg-white/10 text-[#0F4C5C] dark:text-hueso border border-[#0F4C5C]/20 dark:border-white/15">
                          {item.badgeOrigen}
                        </span>
                      )}
                      {solapa === 'compras' && esGastoPersonalArt20IncE(item) && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-violet-100 dark:bg-violet-500/20 text-violet-900 dark:text-violet-200 border border-violet-200 dark:border-violet-400/30">
                          Personal
                        </span>
                      )}
                      {solapa === 'compras' && esBienDeUsoGasto(item) && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-sky-100 dark:bg-sky-500/20 text-sky-900 dark:text-sky-200 border border-sky-200 dark:border-sky-400/30">
                          Bien de uso
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 mt-0.5 leading-snug">
                      {solapa === 'ventas'
                        ? item.receptorNombre || item.receptorTipo
                        : item.proveedor}
                    </h3>
                  </div>

                  {estadoAnul.anulada ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full border bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-200 border-red-200 dark:border-red-500/30 shrink-0 tabular-nums">
                      <XCircle className="w-3 h-3" />
                      Anulada{estadoAnul.ncNumero ? ` · NC C ${estadoAnul.ncNumero}` : ''}
                    </span>
                  ) : estadoAnul.anulacionPedida ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full border bg-amber-100 dark:bg-amber-500/20 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-400/30 shrink-0">
                      <Clock className="w-3 h-3" />
                      Anulación pedida
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full border shrink-0 ${est.cls}`}
                    >
                      <EstadoIcon className="w-3 h-3" />
                      {est.label}
                    </span>
                  )}
                </div>

                {/* Detalles + Importe */}
                <div className="flex items-end justify-between gap-3 bg-[#F8FAFC] dark:bg-night-elevated rounded-2xl p-3 border border-slate-100 dark:border-white/10">
                  <div className="min-w-0 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {(item.descripcion || item.observacion) && (
                      <p className="line-clamp-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {item.descripcion || item.observacion}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {item.numeroComprobante && (
                        <span className="font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          N° {item.numeroComprobante}
                        </span>
                      )}
                      {item.cae && (
                        <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                          CAE: {item.cae}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 block">Importe</span>
                    <strong
                      className={`text-base font-black tabular-nums ${
                        esNotaCredito ? 'text-ladrillo' : 'text-petroleo dark:text-hueso'
                      }`}
                    >
                      {esNotaCredito ? `- ${formatARS(item.importe)}` : formatARS(item.importe)}
                    </strong>
                  </div>
                </div>

                {/* Motivo escrito por el estudio cuando está Observado / Ilegible o Duplicado */}
                {est.esError && item.motivoObservacion && (
                  <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900">
                    <span className="font-black uppercase text-[10px] text-red-700 block mb-0.5">
                      Motivo informado por el estudio:
                    </span>
                    <p className="font-semibold leading-snug">{item.motivoObservacion}</p>
                  </div>
                )}

                {/* Acciones: menú unificado estilo Vili en Ventas emitidas; clásico en Compras o solicitudes pendientes */}
                {esVentaEmitida ? (
                  <div className="pt-0.5 flex items-center justify-start">
                    <ComprobanteActionMenu
                      comprobante={item}
                      esNotaCredito={esNotaCredito}
                      estaAnulada={estadoAnul.anulada}
                      anulacionPedida={estadoAnul.anulacionPedida}
                      ncNumero={estadoAnul.ncNumero}
                      puedeAnular={!esNotaCredito && estadoAnul.puedeAnular && Boolean(onAnularFactura)}
                      compact
                      onVer={() => setVisorFactura({ comprobante: item, estadoAnul })}
                      onTicketTermico={() =>
                        setVisorFactura({
                          comprobante: item,
                          estadoAnul,
                          formatoInicial: 'TICKET_80'
                        })
                      }
                      onDescargarPdf={() => handleDescargarPdf({ ...item, _solapa: 'ventas' })}
                      onCompartirWhatsApp={() => handleCompartirVentaWhatsApp(item)}
                      onDuplicar={
                        !esNotaCredito && onDuplicarFactura
                          ? () => onDuplicarFactura(item)
                          : undefined
                      }
                      onAnular={() => onAnularFactura?.(item)}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setVisorItem({ ...item, _solapa: solapa })}
                      className="py-2.5 px-3 rounded-xl bg-petroleo-50 hover:bg-petroleo-100 text-petroleo font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver archivo / PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCompartir(item)}
                      className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Compartir</span>
                    </button>
                  </div>
                )}

                {solapa === 'ventas' && estadoAnul.anulacionPedida && onDestrabarAnulacion && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                    <span className="font-bold">Anulación pedida (en proceso)</span>
                    <button
                      type="button"
                      onClick={() => onDestrabarAnulacion(item.numeroComprobante, item.cae)}
                      className="font-extrabold underline hover:text-ladrillo shrink-0"
                    >
                      Destrabar
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL VISOR DE COMPROBANTE */}
      {visorItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-sm truncate pr-2">
                {visorItem._solapa === 'ventas'
                  ? `${visorItem.tipoComprobante} ${visorItem.numeroComprobante || ''}`
                  : visorItem.proveedor}
              </h4>
              <button
                type="button"
                onClick={() => setVisorItem(null)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {visorItem.archivoUrl && visorItem.archivoUrl.startsWith('data:image') ? (
                <img
                  src={visorItem.archivoUrl}
                  alt="Vista previa del comprobante"
                  className="w-full max-h-72 object-contain rounded-2xl border border-slate-200 bg-slate-50"
                />
              ) : (
                <div className="bg-hueso/60 border border-hueso-border rounded-2xl p-4 text-center space-y-1.5">
                  <FileText className="w-9 h-9 text-petroleo mx-auto" />
                  <p className="text-xs font-extrabold text-petroleo">
                    {visorItem.archivoNombre || 'Comprobante digital PDF'}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Tocá “Descargar PDF” para abrir o guardar el respaldo completo.
                  </p>
                </div>
              )}

              <div className="bg-[#F8FAFC] rounded-2xl p-3.5 border border-slate-200 space-y-1.5 text-xs">
                <p><strong>Fecha:</strong> {formatFechaAR(visorItem.fecha)}</p>
                <p><strong>Importe:</strong> {formatARS(visorItem.importe)}</p>
                {visorItem.numeroComprobante && (
                  <p><strong>N° Comprobante:</strong> <span className="font-mono">{visorItem.numeroComprobante}</span></p>
                )}
                {visorItem.cae && (
                  <p><strong>CAE:</strong> <span className="font-mono">{visorItem.cae}</span></p>
                )}
                <p><strong>Estado:</strong> {visorItem.estado}</p>
                {(visorItem.descripcion || visorItem.observacion) && (
                  <p><strong>Detalle:</strong> {visorItem.descripcion || visorItem.observacion}</p>
                )}
                {visorItem.motivoObservacion && (
                  <p className="text-red-700 font-bold">
                    <strong>Observación del estudio:</strong> {visorItem.motivoObservacion}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleDescargarPdf(visorItem)}
                  className="py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCompartir(visorItem)}
                  className="py-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODAL VISTA PREVIA VISUAL DE FACTURA / NC C (no descarga al abrir) */}
      <ComprobantePreviewModal
        abierto={Boolean(visorFactura)}
        cliente={cliente}
        permiteDisenoFactura={permiteDisenoFactura}
        isDemo={String(cliente?.CUIT || '').replace(/\D/g, '') === '20000000000'}
        formatoInicial={visorFactura?.formatoInicial || null}
        comprobante={
          visorFactura?.comprobante
            ? {
                ...visorFactura.comprobante,
                _anulada: Boolean(visorFactura.estadoAnul?.anulada),
                _anuladaNcNumero: visorFactura.estadoAnul?.ncNumero || ''
              }
            : null
        }
        onDescargarPdf={() =>
          visorFactura?.comprobante &&
          handleDescargarPdf({ ...visorFactura.comprobante, _solapa: 'ventas' })
        }
        onCompartirWhatsApp={() =>
          visorFactura?.comprobante &&
          handleCompartirVentaWhatsApp(visorFactura.comprobante)
        }
        onDuplicar={
          visorFactura?.comprobante &&
          !esNotaDeCreditoComprobante(visorFactura.comprobante) &&
          onDuplicarFactura
            ? () => {
                const target = visorFactura.comprobante;
                setVisorFactura(null);
                onDuplicarFactura(target);
              }
            : null
        }
        onAnular={
          visorFactura?.comprobante &&
          !esNotaDeCreditoComprobante(visorFactura.comprobante) &&
          visorFactura.estadoAnul?.puedeAnular &&
          onAnularFactura
            ? () => {
                const target = visorFactura.comprobante;
                setVisorFactura(null);
                onAnularFactura(target);
              }
            : null
        }
        onCerrar={() => setVisorFactura(null)}
      />
    </div>
  );
}
