import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  FileText,
  Send,
  X
} from 'lucide-react';
import {
  extraerVtoCae,
  formatARS,
  formatFechaAR,
  getHoyISO
} from '../utils/fiscalCalculations.js';
import { esNotaDeCreditoComprobante } from '../utils/flujoComercial.js';

/**
 * Modal de vista previa / detalle de Factura C (o Nota de Crédito C)
 * vinculado a un cobro de Mercado Pago.
 */
export default function MercadoPagoFacturaModal({
  abierto = false,
  comprobante = null,
  notaCredito = null,
  ocupado = false,
  onDescargarPdf,
  onCompartirWhatsApp,
  onAnular,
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

  const esNc = esNotaDeCreditoComprobante(comprobante) || Number(comprobante.cbteTipo) === 13;
  const nro = String(comprobante.numeroComprobante || comprobante.cbteNro || '-').trim();
  const pvNum =
    Number(comprobante.puntoVenta || comprobante.ptoVta) ||
    Number((nro.match(/^(\d{1,5})-/) || [])[1]) ||
    0;
  const vtoCae = extraerVtoCae(comprobante);
  const estaAnulada = !esNc && notaCredito?.estado === 'EMITIDA';

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!ocupado) onCerrar?.();
      }}
    >
      <div
        className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 text-white flex items-center justify-between border-b-4 ${
            esNc
              ? 'bg-petroleo border-amber-400'
              : estaAnulada
                ? 'bg-slate-800 border-red-400'
                : 'bg-petroleo border-ladrillo'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-hueso shrink-0" />
            <div className="min-w-0">
              <h4 className="font-black text-sm truncate">
                {esNc ? 'Nota de Crédito C' : 'Factura C'} {nro !== '-' ? nro : ''}
              </h4>
              <p className="text-[11px] text-white/80 truncate">
                {comprobante.unidadExplotacion || 'Comprobante vinculado a Mercado Pago'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={ocupado}
            onClick={onCerrar}
            className="p-1.5 rounded-xl hover:bg-white/15 shrink-0"
            aria-label="Cerrar detalle de comprobante"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {estaAnulada && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-black">
                  Factura anulada · NC C {notaCredito.cbteNro || 'Emitida'}
                </p>
                {notaCredito.cae && (
                  <p className="text-[11px] font-mono mt-0.5">
                    CAE NC: {notaCredito.cae}
                    {notaCredito.fecha ? ` · ${formatFechaAR(notaCredito.fecha)}` : ''}
                  </p>
                )}
              </div>
            </div>
          )}

          {!estaAnulada && !esNc && comprobante.cae && (
            <div className="p-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Comprobante vigente autorizado por ARCA</span>
            </div>
          )}

          <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Tipo:</span>
              <span className="font-extrabold text-petroleo">
                {esNc ? 'Nota de Crédito C (013)' : 'Factura C (011)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Punto de venta:</span>
              <span className="font-mono font-bold text-slate-800">
                {pvNum > 0 ? String(pvNum).padStart(5, '0') : '-'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Número:</span>
              <span className="font-mono font-black text-slate-900">{nro}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Fecha:</span>
              <span className="font-bold text-slate-800">
                {formatFechaAR(comprobante.fecha || getHoyISO())}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Receptor:</span>
              <span className="font-bold text-slate-800 text-right truncate">
                {comprobante.receptorNombre || 'Consumidor Final'}
              </span>
            </div>
            {comprobante.receptorDocumento && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">Documento:</span>
                <span className="font-mono font-bold text-slate-800">
                  {comprobante.receptorDocumento}
                </span>
              </div>
            )}
            {comprobante.unidadExplotacion && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">Unidad:</span>
                <span className="font-bold text-slate-800 text-right truncate">
                  {comprobante.unidadExplotacion}
                </span>
              </div>
            )}
            {esNc && comprobante.facturaAsociada && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">Anula Factura C:</span>
                <span className="font-mono font-bold text-red-700">
                  {comprobante.facturaAsociada}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <span className="font-extrabold text-slate-700">Importe:</span>
              <span
                className={`text-base font-black tabular-nums ${
                  esNc ? 'text-ladrillo' : estaAnulada ? 'text-slate-400 line-through' : 'text-petroleo'
                }`}
              >
                {formatARS(comprobante.importe || 0)}
              </span>
            </div>
            <div className="pt-2 border-t border-slate-200 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">CAE:</span>
                <span className="font-mono font-black text-slate-900">
                  {comprobante.cae || 'Pendiente'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-semibold">Vto. CAE:</span>
                <span className="font-mono font-bold text-slate-800">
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
              className="py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-60 text-white font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={onCompartirWhatsApp}
              className="py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </button>
          </div>

          {!esNc && !estaAnulada && onAnular && (
            <button
              type="button"
              disabled={ocupado}
              onClick={onAnular}
              className="w-full py-2.5 rounded-2xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-extrabold inline-flex items-center justify-center gap-1.5 transition"
            >
              <Ban className="w-4 h-4 shrink-0" />
              <span>Anular con Nota de Crédito C</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
