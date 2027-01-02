import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MessageCircle,
  Printer,
  X
} from 'lucide-react';
import {
  FORMATO_COMPROBANTE,
  compartirTicketTermicoDesdeVenta,
  construirDatosTicketComprobante,
  descargarComprobanteSegunFormato,
  guardarPreferenciaFormatoComprobante,
  imprimirComprobanteSegunFormato,
  leerPreferenciaFormatoComprobante
} from '../utils/comprobanteTicket.js';
import {
  extraerVtoCae,
  formatARS,
  formatCUIT,
  formatFechaAR,
  getHoyISO
} from '../utils/fiscalCalculations.js';
import {
  esNotaDeCreditoComprobante,
  extraerFacturaAsociadaDeVenta
} from '../utils/flujoComercial.js';
import {
  descargarPdfComprobanteDesdeVenta,
  resolverAccionPdfComprobante
} from '../utils/facturaPdfActions.js';
import { generarQrArcaDataUrl } from '../utils/pdfComprobante.js';

/**
 * Modal unificado de vista previa visual in-app (A4 | Ticket 80 mm | Ticket 58 mm).
 * Renderizado vía createPortal en z-[95] para no quedar tapado por contenedores.
 * NUNCA descarga ningún archivo al abrirse.
 */
export default function ComprobantePreviewModal({
  abierto = false,
  comprobante = null,
  notaCredito = null,
  cliente = null,
  permiteDisenoFactura = false,
  isDemo = false,
  formatoInicial = null,
  ocupado = false,
  onDescargarPdf,
  onCompartirWhatsApp,
  onDuplicar = null,
  onAnular = null,
  onCerrar
}) {
  const cuitCliente = cliente?.CUIT || '';
  const [formato, setFormato] = useState(FORMATO_COMPROBANTE.A4);
  const [mostrarLogo, setMostrarLogo] = useState(true);
  const [accionBusy, setAccionBusy] = useState(false);
  const [qrPreviewUrl, setQrPreviewUrl] = useState('');

  useEffect(() => {
    if (!abierto) return;
    const pref = leerPreferenciaFormatoComprobante(cuitCliente, isDemo);
    setFormato(formatoInicial || pref.formato || FORMATO_COMPROBANTE.A4);
    setMostrarLogo(pref.mostrarLogoEnTicket !== false);
  }, [abierto, cuitCliente, isDemo, formatoInicial]);

  useEffect(() => {
    if (!abierto) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !ocupado && !accionBusy) onCerrar?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [abierto, ocupado, accionBusy, onCerrar]);

  const esTicket =
    formato === FORMATO_COMPROBANTE.TICKET_80 || formato === FORMATO_COMPROBANTE.TICKET_58;
  const es58 = formato === FORMATO_COMPROBANTE.TICKET_58;

  const datosTicket = useMemo(() => {
    if (!comprobante || !esTicket) return null;
    return construirDatosTicketComprobante({
      item: comprobante,
      cliente,
      permiteDisenoFactura,
      mostrarLogoEnTicket: mostrarLogo
    });
  }, [comprobante, cliente, permiteDisenoFactura, mostrarLogo, esTicket]);

  useEffect(() => {
    if (!abierto || !esTicket || !datosTicket) {
      setQrPreviewUrl('');
      return undefined;
    }
    let activo = true;
    generarQrArcaDataUrl({
      fechaISO: datosTicket.fechaISO,
      cuitEmisor: datosTicket.emisor.cuit,
      ptoVta: datosTicket.nroParseado.ptoVta,
      tipoCmp: datosTicket.metaArca.codigoNum,
      nroCmp: datosTicket.nroParseado.nroCmp,
      importe: datosTicket.total,
      receptorDoc: datosTicket.receptor.docDig,
      docTipo: datosTicket.receptor.docTipo,
      docNro: datosTicket.receptor.docNro,
      cae: datosTicket.cae
    })
      .then((url) => {
        if (activo) setQrPreviewUrl(url);
      })
      .catch(() => {
        if (activo) setQrPreviewUrl('');
      });
    return () => {
      activo = false;
    };
  }, [abierto, esTicket, datosTicket]);

  if (!abierto || !comprobante) return null;

  const cambiarFormato = (nuevoFormato) => {
    setFormato(nuevoFormato);
    guardarPreferenciaFormatoComprobante(
      cuitCliente,
      { formato: nuevoFormato, mostrarLogoEnTicket: mostrarLogo },
      isDemo
    );
  };

  const cambiarLogoTicket = (val) => {
    setMostrarLogo(val);
    guardarPreferenciaFormatoComprobante(
      cuitCliente,
      { formato, mostrarLogoEnTicket: val },
      isDemo
    );
  };

  const accionPdf = useMemo(
    () => (comprobante ? resolverAccionPdfComprobante(comprobante) : { modo: 'SIN_PDF_DISPONIBLE' }),
    [comprobante]
  );
  const puedeGenerarLocalWsfe = accionPdf.modo === 'GENERADOR_LOCAL_WSFE';

  const handleDescargar = async () => {
    if (esTicket && puedeGenerarLocalWsfe) {
      setAccionBusy(true);
      try {
        await descargarComprobanteSegunFormato({
          formato,
          item: comprobante,
          cliente,
          permiteDisenoFactura,
          mostrarLogoEnTicket: mostrarLogo
        });
      } finally {
        setAccionBusy(false);
      }
      return;
    }
    if (onDescargarPdf) {
      onDescargarPdf();
      return;
    }
    setAccionBusy(true);
    try {
      await descargarPdfComprobanteDesdeVenta({
        item: comprobante,
        cliente,
        permiteDisenoFactura
      });
    } finally {
      setAccionBusy(false);
    }
  };

  const handleImprimir = async () => {
    if (!puedeGenerarLocalWsfe) {
      if (onDescargarPdf) onDescargarPdf();
      return;
    }
    setAccionBusy(true);
    try {
      await imprimirComprobanteSegunFormato({
        formato,
        item: comprobante,
        cliente,
        permiteDisenoFactura,
        mostrarLogoEnTicket: mostrarLogo
      });
    } finally {
      setAccionBusy(false);
    }
  };

  const handleCompartir = async () => {
    if (esTicket && puedeGenerarLocalWsfe) {
      setAccionBusy(true);
      try {
        await compartirTicketTermicoDesdeVenta({
          item: comprobante,
          cliente,
          formato,
          permiteDisenoFactura,
          mostrarLogoEnTicket: mostrarLogo
        });
      } finally {
        setAccionBusy(false);
      }
      return;
    }
    onCompartirWhatsApp?.();
  };

  const busyTotal = ocupado || accionBusy;
  const esNc =
    esNotaDeCreditoComprobante(comprobante) || Number(comprobante.cbteTipo) === 13;
  const nro = String(comprobante.numeroComprobante || comprobante.cbteNro || '-').trim();
  const pvNum =
    Number(comprobante.puntoVenta || comprobante.ptoVta) ||
    Number((nro.match(/^(\d{1,5})-/) || [])[1]) ||
    0;
  const vtoCae = extraerVtoCae(comprobante);
  const ncNumero = String(
    notaCredito?.cbteNro || comprobante._anuladaNcNumero || ''
  ).trim();
  const estaAnulada =
    !esNc && (notaCredito?.estado === 'EMITIDA' || Boolean(comprobante._anulada || ncNumero));
  const facAsoc = esNc
    ? comprobante.facturaAsociada || extraerFacturaAsociadaDeVenta(comprobante) || ''
    : '';
  const docRaw = String(comprobante.receptorDocumento || '').replace(/\D/g, '');
  const docFormateado =
    docRaw.length === 11
      ? `CUIT ${formatCUIT(docRaw)}`
      : docRaw.length >= 7
        ? `DNI ${docRaw}`
        : comprobante.receptorDocumento || '';
  const conceptoTexto = String(
    comprobante.descripcion || comprobante.concepto || comprobante.observacion || ''
  ).trim();
  const condicionIvaTexto = String(
    comprobante.condicionIvaDescripcion ||
      comprobante.condicionIvaTexto ||
      comprobante.condicionIva ||
      ''
  ).trim();

  const contenido = (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!busyTotal) onCerrar?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={esNc ? 'Vista previa de Nota de Crédito C' : 'Vista previa de Factura C'}
        className="bg-white dark:bg-night-card w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl border border-transparent dark:border-white/10 overflow-hidden max-h-[92vh] overflow-y-auto animate-sheet-up sm:animate-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2 pb-1 flex justify-center bg-[#0F4C5C] dark:bg-[#0B2A34]">
          <span className="w-10 h-1 rounded-full bg-white/30" />
        </div>
        {/* Encabezado estilo Factura C */}
        <div
          className={`px-5 py-4 text-white flex items-center justify-between border-b-4 ${
            esNc
              ? 'bg-[#E36414] border-hueso'
              : estaAnulada
                ? 'bg-slate-800 border-red-400'
                : 'bg-[#0F4C5C] dark:bg-[#0B2A34] border-[#E36414]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/30 flex flex-col items-center justify-center shrink-0">
              <span className="text-lg font-black leading-none">C</span>
              <span className="text-[8px] font-bold tracking-wider mt-0.5 tabular-nums">
                {esNc ? 'COD. 013' : 'COD. 011'}
              </span>
            </div>
            <div className="min-w-0">
              <h4 className="font-black text-sm leading-tight truncate">
                {esNc ? 'Nota de Crédito C' : 'Factura C'}
              </h4>
              <p className="text-xs font-mono font-bold text-white/90 truncate tabular-nums">
                {nro !== '-' ? `N° ${nro}` : 'Comprobante electrónico ARCA'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyTotal}
            onClick={onCerrar}
            className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center shrink-0"
            aria-label="Cerrar vista previa"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 pb-safe space-y-4 text-xs">
          {/* Selector compacto A4 | Ticket 80 mm | Ticket 58 mm (paleta oficial GR) */}
          <div className="space-y-2">
            <div
              role="tablist"
              aria-label="Formato de comprobante"
              className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#F1F5F9] dark:bg-night-elevated border border-slate-200 dark:border-white/10"
            >
              {[
                { id: FORMATO_COMPROBANTE.A4, label: 'A4' },
                { id: FORMATO_COMPROBANTE.TICKET_80, label: 'Ticket 80 mm' },
                { id: FORMATO_COMPROBANTE.TICKET_58, label: 'Ticket 58 mm' }
              ].map((opt) => {
                const activo = formato === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={activo}
                    onClick={() => cambiarFormato(opt.id)}
                    className={`min-h-[36px] px-2 py-1.5 rounded-xl text-[11px] font-extrabold transition ${
                      activo
                        ? 'bg-[#0F4C5C] text-[#FBF8CC] shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {esTicket && (
              <div className="flex items-center justify-between px-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Impresión térmica B/N ({es58 ? '58 mm' : '80 mm'})</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={mostrarLogo}
                    onChange={(e) => cambiarLogoTicket(e.target.checked)}
                    className="rounded border-slate-300 accent-[#0F4C5C]"
                  />
                  <span>Logo en ticket</span>
                </label>
              </div>
            )}
          </div>

          {estaAnulada && (
            <div className="p-3 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-900 dark:text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-black tabular-nums">
                  Anulada · NC C {ncNumero || 'Emitida'}
                </p>
                {notaCredito?.cae && (
                  <p className="text-[11px] font-mono tabular-nums mt-0.5">
                    CAE NC: {notaCredito.cae}
                    {notaCredito.fecha ? ` · ${formatFechaAR(notaCredito.fecha)}` : ''}
                  </p>
                )}
              </div>
            </div>
          )}

          {comprobante.esImportadoArca && comprobante.badgeOrigen && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0F4C5C]/10 dark:bg-white/10 border border-[#0F4C5C]/20 dark:border-white/15 text-[#0F4C5C] dark:text-hueso text-[10px] font-extrabold">
              <FileText className="w-3 h-3 shrink-0" />
              <span>Origen: {comprobante.badgeOrigen}</span>
            </div>
          )}

          {esTicket && datosTicket ? (
            /* Vista previa fiel 100 % blanco y negro de rollo térmico */
            <div className="flex justify-center py-1">
              <div
                data-testid="ticket-termico-preview"
                data-ancho-mm={es58 ? '58' : '80'}
                className={`w-full ${
                  es58 ? 'max-w-[224px] text-[9.5px]' : 'max-w-[302px] text-[10.5px]'
                } bg-white text-black font-mono border-2 border-dashed border-slate-400 rounded-sm shadow-md p-3 space-y-1.5 leading-snug`}
                style={{ backgroundColor: '#FFFFFF', color: '#000000' }}
              >
                {datosTicket.emisor.logoDataUrl && (
                  <img
                    src={datosTicket.emisor.logoDataUrl}
                    alt="Logo comercio"
                    className={`${es58 ? 'max-w-[84px]' : 'max-w-[116px]'} max-h-12 object-contain mx-auto mb-1`}
                    style={{ filter: 'grayscale(100%) contrast(140%)' }}
                  />
                )}
                <div className="text-center space-y-0.5">
                  <p className="font-black text-[11px] uppercase">{datosTicket.emisor.razonSocial}</p>
                  <p className="font-bold">CUIT: {datosTicket.emisor.cuitFormateado}</p>
                  <p className="text-[9px]">{datosTicket.emisor.domicilio}</p>
                  <p className="text-[9px]">
                    IIBB: {datosTicket.emisor.ingresosBrutos} | Inicio: {datosTicket.emisor.inicioActividades}
                  </p>
                  <p className="font-bold">{datosTicket.emisor.condicionIva}</p>
                </div>

                <div className="border-t border-black my-1.5" />

                <div className="w-12 mx-auto border-2 border-black text-center py-0.5">
                  <span className="block text-lg font-black leading-none">{datosTicket.metaArca.letra}</span>
                  <span className="block text-[7.5px] font-bold">COD. {datosTicket.metaArca.codigo}</span>
                </div>
                <div className="text-center font-bold">
                  <p>{datosTicket.metaArca.titulo}</p>
                  <p>N° {datosTicket.nroParseado.formateado}</p>
                  <p className="font-normal">Fecha: {datosTicket.fechaAR}</p>
                  {datosTicket.esNc && datosTicket.facturaAsociada && (
                    <p className="text-[9px]">Anula Fact. C: {datosTicket.facturaAsociada}</p>
                  )}
                </div>

                <div className="border-t border-dashed border-black my-1.5" />

                <div className="space-y-0.5 text-[9.5px]">
                  <p><strong>Cliente:</strong> {datosTicket.receptor.nombre}</p>
                  <p>{datosTicket.receptor.docEtiqueta}</p>
                  <p>IVA: {datosTicket.receptor.condicionIva}</p>
                  {datosTicket.servicio.esServicios && (datosTicket.servicio.fechaDesde || datosTicket.servicio.fechaHasta) && (
                    <p>
                      Período: {datosTicket.servicio.fechaDesde ? formatFechaAR(datosTicket.servicio.fechaDesde) : '-'} al{' '}
                      {datosTicket.servicio.fechaHasta ? formatFechaAR(datosTicket.servicio.fechaHasta) : '-'}
                    </p>
                  )}
                </div>

                <div className="border-t border-dashed border-black my-1.5" />

                <div className="space-y-1">
                  <div className="flex justify-between font-bold text-[8.5px]">
                    <span>DETALLE / CANT. x P.UNIT</span>
                    <span>IMP.</span>
                  </div>
                  {datosTicket.items.map((it, idx) => (
                    <div key={`${it.descripcion}-${idx}`}>
                      <p className="font-bold break-words">{it.descripcion}</p>
                      <div className="flex justify-between text-[9px]">
                        <span>{it.cantidad} x {formatARS(it.precioUnitario)}</span>
                        <strong>{formatARS(it.subtotal)}</strong>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-black my-1.5" />

                <div className="flex justify-between text-[9.5px]">
                  <span>Subtotal:</span>
                  <span>{formatARS(datosTicket.subtotal)}</span>
                </div>
                <div className="flex justify-between font-black text-[12px]">
                  <span>TOTAL:</span>
                  <span>
                    {datosTicket.esNc ? `- ${formatARS(datosTicket.total)}` : formatARS(datosTicket.total)}
                  </span>
                </div>

                <div className="border-t border-dashed border-black my-1.5" />

                {qrPreviewUrl && (
                  <img
                    src={qrPreviewUrl}
                    alt="Código QR oficial ARCA"
                    className={`${es58 ? 'w-[106px] h-[106px]' : 'w-[128px] h-[128px]'} mx-auto my-1`}
                  />
                )}
                <div className="text-center font-bold space-y-0.5 text-[9.5px]">
                  <p>Comprobante Autorizado</p>
                  <p>CAE N°: {datosTicket.cae || 'Pendiente'}</p>
                  <p>Vto. CAE: {datosTicket.vtoCaeAR || '-'}</p>
                  <p className="font-normal text-[8.5px]">ARCA · www.arca.gob.ar</p>
                </div>

                {datosTicket.emisor.pieComercial && (
                  <>
                    <div className="border-t border-dashed border-black my-1.5" />
                    <p className="text-center text-[8.5px]">{datosTicket.emisor.pieComercial}</p>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {!estaAnulada && !esNc && comprobante.cae && (
                <div className="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-emerald-900 dark:text-emerald-200 flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Comprobante vigente autorizado por ARCA</span>
                </div>
              )}

              <div className="bg-[#F8FAFC] dark:bg-night-elevated border border-slate-200 dark:border-white/10 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
                  <div className="flex items-center gap-1.5 text-petroleo dark:text-hueso font-extrabold">
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>{esNc ? 'Nota de Crédito C (013)' : 'Factura C (011)'}</span>
                  </div>
                  <span className="font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatFechaAR(comprobante.fecha || getHoyISO())}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">Número:</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                    {nro}
                    {pvNum > 0 && !nro.includes('-')
                      ? ` (PV ${String(pvNum).padStart(5, '0')})`
                      : ''}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold shrink-0">Receptor:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 text-right">
                    {comprobante.receptorNombre || comprobante.receptorTipo || 'Consumidor Final'}
                  </span>
                </div>

                {docFormateado && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">CUIT / DNI:</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">{docFormateado}</span>
                  </div>
                )}

                {condicionIvaTexto && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Condición IVA:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-right">{condicionIvaTexto}</span>
                  </div>
                )}

                {conceptoTexto && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wide text-slate-400 dark:text-slate-500 block">
                      Concepto / Detalle
                    </span>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                      {conceptoTexto}
                    </p>
                  </div>
                )}

                {comprobante.unidadExplotacion && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Unidad:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-right truncate">
                      {comprobante.unidadExplotacion}
                    </span>
                  </div>
                )}

                {esNc && facAsoc && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Anula Factura C:</span>
                    <span className="font-mono font-bold text-red-700 dark:text-red-400 tabular-nums">{facAsoc}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200 dark:border-white/10">
                  <span className="font-extrabold text-slate-700 dark:text-slate-200">Importe total:</span>
                  <span
                    className={`text-lg font-black tabular-nums ${
                      esNc
                        ? 'text-ladrillo'
                        : estaAnulada
                          ? 'text-slate-400 line-through'
                          : 'text-[#0F4C5C] dark:text-hueso'
                    }`}
                  >
                    {esNc ? `- ${formatARS(comprobante.importe || 0)}` : formatARS(comprobante.importe || 0)}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-night-card rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">CAE:</span>
                    <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                      {comprobante.cae || 'Pendiente'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold">Vencimiento CAE:</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                      {vtoCae ? formatFechaAR(vtoCae) : '-'}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Acciones según formato activo: Descargar PDF | Imprimir | Compartir */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busyTotal}
              onClick={handleDescargar}
              className="min-h-[46px] py-2.5 px-2 rounded-2xl bg-[#0F4C5C] hover:bg-petroleo-dark dark:bg-[#176b80] dark:hover:bg-petroleo disabled:opacity-60 text-white font-extrabold text-[11px] flex flex-col sm:flex-row items-center justify-center gap-1 transition"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              disabled={busyTotal}
              onClick={handleImprimir}
              className="min-h-[46px] py-2.5 px-2 rounded-2xl bg-[#E36414] hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-[11px] flex flex-col sm:flex-row items-center justify-center gap-1 transition"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              disabled={busyTotal}
              onClick={handleCompartir}
              className="min-h-[46px] py-2.5 px-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold text-[11px] flex flex-col sm:flex-row items-center justify-center gap-1 transition"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Compartir</span>
            </button>
          </div>

          {!esNc && onDuplicar && (
            <button
              type="button"
              disabled={busyTotal}
              onClick={onDuplicar}
              className="w-full min-h-[44px] py-2.5 rounded-2xl border border-[#0F4C5C]/25 dark:border-white/15 bg-petroleo-50 dark:bg-white/5 hover:bg-petroleo/15 dark:hover:bg-white/10 text-[#0F4C5C] dark:text-hueso font-extrabold inline-flex items-center justify-center gap-1.5 transition"
            >
              <Copy className="w-4 h-4 shrink-0" />
              <span>Duplicar</span>
            </button>
          )}

          {!esNc && !estaAnulada && onAnular && (
            <button
              type="button"
              disabled={busyTotal}
              onClick={onAnular}
              className="w-full min-h-[44px] py-2.5 rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-700 dark:text-red-300 font-extrabold inline-flex items-center justify-center gap-1.5 transition"
            >
              <Ban className="w-4 h-4 shrink-0" />
              <span>Anular con Nota de Crédito C</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return contenido;
  return createPortal(contenido, document.body);
}
