import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  ChevronDown,
  Download,
  Eye,
  FileText,
  Send,
  X
} from 'lucide-react';

/**
 * Menú contextual "Ver factura" renderizado vía portal en document.body:
 * - Desktop (>= 640px): dropdown posicionado respecto al botón sin recortes por overflow/z-index.
 * - Móvil / PWA (< 640px): bottom sheet táctil cómodo.
 * - Cierra con clic afuera, Escape o al elegir una acción.
 */
export default function MercadoPagoFacturaMenu({
  resuelto = null,
  disabled = false,
  ocupado = false,
  onVerFactura,
  onDescargarPdf,
  onCompartirWhatsApp,
  onAnularFactura,
  onVerNc,
  onDescargarNc
}) {
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, isMobile: false });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const recalcularPosicion = () => {
    if (typeof window === 'undefined' || !triggerRef.current) return;
    const isMobile = window.innerWidth < 640;
    if (isMobile) {
      setPos({ top: 0, left: 0, isMobile: true });
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 248;
    const estHeight = resuelto?.notaCredito?.estado === 'EMITIDA' ? 286 : 228;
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
  }, [abierto, resuelto?.notaCredito?.estado]);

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
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);

    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  const ejecutar = (fn) => {
    setAbierto(false);
    fn?.();
  };

  const tieneNcEmitida = resuelto?.notaCredito?.estado === 'EMITIDA';
  const menuItems = (
    <div className="py-1.5 space-y-0.5 text-xs">
      <button
        type="button"
        disabled={!resuelto?.puedeVer}
        onClick={() => ejecutar(onVerFactura)}
        className="w-full px-3.5 py-2.5 text-left font-bold text-slate-800 hover:bg-petroleo-50 disabled:opacity-45 disabled:hover:bg-transparent flex items-center gap-2.5 transition"
      >
        <Eye className="w-4 h-4 text-petroleo shrink-0" />
        <span>Ver factura</span>
      </button>

      <button
        type="button"
        disabled={!resuelto?.puedeDescargarPdf}
        onClick={() => ejecutar(onDescargarPdf)}
        className="w-full px-3.5 py-2.5 text-left font-bold text-slate-800 hover:bg-petroleo-50 disabled:opacity-45 disabled:hover:bg-transparent flex items-center gap-2.5 transition"
      >
        <Download className="w-4 h-4 text-petroleo shrink-0" />
        <span>Descargar PDF</span>
      </button>

      <button
        type="button"
        disabled={!resuelto?.puedeCompartir}
        onClick={() => ejecutar(onCompartirWhatsApp)}
        className="w-full px-3.5 py-2.5 text-left font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-45 disabled:hover:bg-transparent flex items-center gap-2.5 transition"
      >
        <Send className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>Compartir por WhatsApp</span>
      </button>

      <div className="my-1 border-t border-slate-100" />

      <button
        type="button"
        disabled={!resuelto?.puedeAnular}
        onClick={() => ejecutar(onAnularFactura)}
        className="w-full px-3.5 py-2.5 text-left font-bold text-red-700 hover:bg-red-50 disabled:opacity-50 disabled:text-slate-400 disabled:hover:bg-transparent flex items-start gap-2.5 transition"
      >
        <Ban className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <span className="block">Anular (Nota de Crédito C)</span>
          {!resuelto?.puedeAnular && resuelto?.motivoNoAnular && (
            <span className="block text-[10px] font-semibold text-slate-500 leading-tight mt-0.5">
              {resuelto.motivoNoAnular}
            </span>
          )}
        </div>
      </button>

      {tieneNcEmitida && (onVerNc || onDescargarNc) && (
        <>
          <div className="my-1 border-t border-slate-100" />
          <p className="px-3.5 pt-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-400">
            Nota de Crédito C {resuelto.notaCredito.cbteNro || ''}
          </p>
          {onVerNc && (
            <button
              type="button"
              onClick={() => ejecutar(onVerNc)}
              className="w-full px-3.5 py-2 text-left font-bold text-petroleo hover:bg-hueso/60 flex items-center gap-2.5 transition"
            >
              <FileText className="w-4 h-4 text-ladrillo shrink-0" />
              <span>Ver Nota de Crédito C</span>
            </button>
          )}
          {onDescargarNc && (
            <button
              type="button"
              onClick={() => ejecutar(onDescargarNc)}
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

  const nroTitulo = resuelto?.factura?.numeroComprobante || resuelto?.factura?.cbteNro || '';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || ocupado}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className="py-1.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-55 text-white font-extrabold text-[11px] inline-flex items-center gap-1.5 shadow-sm transition"
      >
        <FileText className="w-3.5 h-3.5 shrink-0" />
        <span>{ocupado ? 'Generando...' : 'Ver factura'}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${abierto ? 'rotate-180' : ''}`}
        />
      </button>

      {abierto &&
        typeof document !== 'undefined' &&
        createPortal(
          pos.isMobile ? (
            <div
              className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[1px] flex items-end justify-center"
              onClick={() => setAbierto(false)}
            >
              <div
                ref={menuRef}
                role="menu"
                className="w-full bg-white rounded-t-3xl shadow-2xl border-t-4 border-petroleo pb-5 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-petroleo truncate">
                      {nroTitulo ? `Factura C ${nroTitulo}` : 'Acciones de factura'}
                    </p>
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
              className="fixed z-[70] bg-white rounded-2xl shadow-xl border border-slate-200/90 overflow-hidden"
            >
              {menuItems}
            </div>
          ),
          document.body
        )}
    </>
  );
}
