import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  ChevronDown,
  Copy,
  Download,
  Eye,
  FileText,
  MessageCircle,
  X
} from 'lucide-react';
import { esNotaDeCreditoComprobante } from '../utils/flujoComercial.js';

/**
 * Menú contextual unificado estilo Vili ("Ver factura ▾" / "Ver comprobante ▾")
 * renderizado vía createPortal en document.body para evitar recortes por overflow/z-index.
 * - Desktop (>= 640px): dropdown posicionado respecto al botón con recálculo de viewport.
 * - Móvil / PWA (< 640px): bottom sheet táctil cómodo.
 * - Cierra con clic afuera, Escape o al elegir una acción.
 * - Las 4 opciones: Ver (vista previa in-app), Descargar (PDF oficial),
 *   Compartir (WhatsApp / Web Share API) y Anular (solo en Facturas C; oculto en NC C).
 */
export default function ComprobanteActionMenu({
  comprobante = null,
  esNotaCredito = false,
  titulo = '',
  puedeVer = true,
  puedeDescargarPdf = true,
  puedeCompartir = true,
  puedeAnular = false,
  motivoNoAnular = '',
  estaAnulada = false,
  anulacionPedida = false,
  ncNumero = '',
  notaCredito = null,
  disabled = false,
  ocupado = false,
  compact = false,
  fullWidth = false,
  onVer,
  onDescargarPdf,
  onCompartirWhatsApp,
  onDuplicar,
  onAnular,
  onVerNc,
  onDescargarNcPdf
}) {
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, isMobile: false });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const esNc =
    Boolean(esNotaCredito) ||
    esNotaDeCreditoComprobante(comprobante) ||
    Number(comprobante?.cbteTipo) === 13;

  const tieneNcEmitida =
    !esNc && (notaCredito?.estado === 'EMITIDA' || Boolean(estaAnulada && ncNumero));
  const ncNroFinal = String(ncNumero || notaCredito?.cbteNro || '').trim();
  const deshabilitarAnular = Boolean(estaAnulada || anulacionPedida || !puedeAnular);

  const motivoDeshabilitado =
    motivoNoAnular ||
    (estaAnulada
      ? ncNroFinal
        ? `Ya anulada · NC C ${ncNroFinal}`
        : 'Ya anulada'
      : anulacionPedida
        ? 'Anulación en trámite'
        : '');

  const recalcularPosicion = () => {
    if (typeof window === 'undefined' || !triggerRef.current) return;
    const isMobile = window.innerWidth < 640;
    if (isMobile) {
      setPos({ top: 0, left: 0, isMobile: true });
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 248;
    const estHeight = esNc
      ? 168
      : tieneNcEmitida && (onVerNc || onDescargarNcPdf)
        ? 344
        : onDuplicar
          ? 276
          : 236;
    let top = rect.bottom + 6;
    if (top + estHeight > window.innerHeight - 12 && rect.top - estHeight - 6 > 12) {
      top = rect.top - estHeight - 6;
    }
    let left = rect.left;
    if (left + menuWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - menuWidth - 12);
    }
    if (left < 12) left = 12;
    setPos({ top, left, isMobile: false });
  };

  useLayoutEffect(() => {
    if (!abierto) return;
    recalcularPosicion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, esNc, tieneNcEmitida]);

  useEffect(() => {
    if (!abierto) return undefined;

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setAbierto(false);
      }
    };
    const handleClickOutside = (e) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target)
      ) {
        setAbierto(false);
      }
    };
    const handleViewportChange = () => {
      recalcularPosicion();
    };

    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);

    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  const ejecutar = (fn) => {
    setAbierto(false);
    fn?.();
  };

  const nroTitulo = String(comprobante?.numeroComprobante || comprobante?.cbteNro || '').trim();
  const tituloHeader =
    titulo ||
    (esNc
      ? nroTitulo
        ? `Nota de Crédito C ${nroTitulo}`
        : 'Nota de Crédito C'
      : nroTitulo
        ? `Factura C ${nroTitulo}`
        : 'Acciones de factura');

  const labelBoton = ocupado ? 'Generando...' : esNc ? 'Ver comprobante' : 'Ver factura';

  const menuItems = (
    <div className="py-1.5 space-y-0.5 text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={!puedeVer}
        onClick={() => ejecutar(onVer)}
        className="w-full px-3.5 py-2.5 text-left font-bold text-[#0F4C5C] hover:bg-petroleo-50 disabled:opacity-45 disabled:hover:bg-transparent flex items-center gap-2.5 transition"
      >
        <Eye className="w-4 h-4 text-[#0F4C5C] shrink-0" />
        <span>Ver</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={!puedeDescargarPdf}
        onClick={() => ejecutar(onDescargarPdf)}
        className="w-full px-3.5 py-2.5 text-left font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:hover:bg-transparent flex items-center gap-2.5 transition"
      >
        <Download className="w-4 h-4 text-slate-700 shrink-0" />
        <span>Descargar</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={!puedeCompartir}
        onClick={() => ejecutar(onCompartirWhatsApp)}
        className="w-full px-3.5 py-2.5 text-left font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-45 disabled:hover:bg-transparent flex items-center gap-2.5 transition"
      >
        <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>Compartir</span>
      </button>

      {!esNc && Boolean(onDuplicar) && (
        <button
          type="button"
          role="menuitem"
          onClick={() => ejecutar(onDuplicar)}
          className="w-full px-3.5 py-2.5 text-left font-bold text-[#0F4C5C] hover:bg-petroleo-50 flex items-center gap-2.5 transition"
        >
          <Copy className="w-4 h-4 text-[#0F4C5C] shrink-0" />
          <span>Duplicar</span>
        </button>
      )}

      {!esNc && (
        <>
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            role="menuitem"
            disabled={deshabilitarAnular}
            onClick={() => ejecutar(onAnular)}
            className="w-full px-3.5 py-2.5 text-left font-bold text-red-700 hover:bg-red-50 disabled:opacity-55 disabled:text-slate-400 disabled:hover:bg-transparent flex items-start gap-2.5 transition"
          >
            <Ban className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="block">Anular</span>
              {deshabilitarAnular && motivoDeshabilitado && (
                <span className="block text-[10px] font-semibold text-slate-500 leading-tight mt-0.5">
                  {motivoDeshabilitado}
                </span>
              )}
            </div>
          </button>
        </>
      )}

      {!esNc && tieneNcEmitida && (onVerNc || onDescargarNcPdf) && (
        <>
          <div className="my-1 border-t border-slate-100" />
          <p className="px-3.5 pt-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-400">
            Nota de Crédito C {ncNroFinal}
          </p>
          {onVerNc && (
            <button
              type="button"
              role="menuitem"
              onClick={() => ejecutar(onVerNc)}
              className="w-full px-3.5 py-2 text-left font-bold text-petroleo hover:bg-hueso/60 flex items-center gap-2.5 transition"
            >
              <FileText className="w-4 h-4 text-ladrillo shrink-0" />
              <span>Ver Nota de Crédito C</span>
            </button>
          )}
          {onDescargarNcPdf && (
            <button
              type="button"
              role="menuitem"
              onClick={() => ejecutar(onDescargarNcPdf)}
              className="w-full px-3.5 py-2 text-left font-bold text-petroleo hover:bg-hueso/60 flex items-center gap-2.5 transition"
            >
              <Download className="w-4 h-4 text-ladrillo shrink-0" />
              <span>Descargar PDF NC C</span>
            </button>
          )}
        </>
      )}
    </div>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || ocupado}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className={`${fullWidth ? 'w-full justify-center' : 'inline-flex'} ${
          compact ? 'py-1.5 px-3 text-[11px]' : 'py-2 px-3.5 text-xs'
        } rounded-xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-55 text-white font-extrabold inline-flex items-center gap-1.5 shadow-sm transition active:scale-[0.98]`}
      >
        <FileText className="w-3.5 h-3.5 shrink-0" />
        <span>{labelBoton}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${abierto ? 'rotate-180' : ''}`}
        />
      </button>

      {abierto &&
        typeof document !== 'undefined' &&
        createPortal(
          pos.isMobile ? (
            <div
              className="fixed inset-0 z-[90] bg-slate-900/50 backdrop-blur-[1px] flex items-end justify-center"
              onClick={() => setAbierto(false)}
            >
              <div
                ref={menuRef}
                role="menu"
                className="w-full bg-white rounded-t-3xl shadow-2xl border-t-4 border-petroleo pb-6 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-petroleo truncate">{tituloHeader}</p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      Elegí qué querés hacer con este comprobante
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAbierto(false)}
                    className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-600"
                    aria-label="Cerrar menú"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {menuItems}
              </div>
            </div>
          ) : (
            <div
              ref={menuRef}
              role="menu"
              style={{ top: pos.top, left: pos.left, width: 248 }}
              className="fixed z-[90] bg-white rounded-2xl shadow-xl border border-slate-200/90 overflow-hidden"
            >
              {menuItems}
            </div>
          ),
          document.body
        )}
    </>
  );
}
