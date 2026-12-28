import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MessageCircle,
  X
} from 'lucide-react';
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

/**
 * Modal unificado de vista previa visual in-app con formato tipo Factura C / Nota de Crédito C.
 * Renderizado vía createPortal en z-[95] para no quedar tapado por contenedores.
 * NUNCA descarga ningún archivo al abrirse.
 */
export default function ComprobantePreviewModal({
  abierto = false,
  comprobante = null,
  notaCredito = null,
  ocupado = false,
  onDescargarPdf,
  onCompartirWhatsApp,
  onDuplicar = null,
  onAnular = null,
  onCerrar
}) {
  useEffect(() => {
    if (!abierto) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !ocupado) onCerrar?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [abierto, ocupado, onCerrar]);

  if (!abierto || !comprobante) return null;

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
        if (!ocupado) onCerrar?.();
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
            disabled={ocupado}
            onClick={onCerrar}
            className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center shrink-0"
            aria-label="Cerrar vista previa"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 pb-safe space-y-4 text-xs">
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

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={ocupado}
              onClick={onDescargarPdf}
              className="min-h-[48px] py-3 rounded-2xl bg-[#0F4C5C] hover:bg-petroleo-dark dark:bg-[#176b80] dark:hover:bg-petroleo disabled:opacity-60 text-white font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Descargar</span>
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={onCompartirWhatsApp}
              className="min-h-[48px] py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Compartir</span>
            </button>
          </div>

          {!esNc && onDuplicar && (
            <button
              type="button"
              disabled={ocupado}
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
              disabled={ocupado}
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
