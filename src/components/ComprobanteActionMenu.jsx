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
  Printer,
  X
} from 'lucide-react';
import { esNotaDeCreditoComprobante } from '../utils/flujoComercial.js';

/**
 * Menú contextual unificado estilo GR Facturador ("Ver factura ▾" / "Ver comprobante ▾")
 * renderizado vía createPortal en document.body para evitar recortes por overflow/z-index.
 * - Móvil / Android (< 640px): Bottom Sheet nativo-like con indicador de arrastre,
 *   animación suave, safe-area-inset-bottom y filas táctiles >= 48px.
 * - Desktop (>= 640px): dropdown limpio posicionado respecto al disparador.
 * - Cierra con toque afuera, Escape o al elegir una acción.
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
  onTicketTermico = null,
  labelTicketTermico = 'Ticket térmico',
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
    const menuWidth = 264;
    const estHeight = esNc
      ? 190
      : tieneNcEmitida && (onVerNc || onDescargarNcPdf)
        ? 368
        : onDuplicar
          ? 300
          : 256;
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

  const rowCls =
    'w-full min-h-[48px] px-4 py-3 text-left text-[13px] font-bold flex items-center gap-3 transition active:scale-[0.99] disabled:opacity-45 disabled:hover:bg-transparent';

  const menuItems = (
    <div className="py-1.5 divide-y divide-slate-100/80 dark:divide-white/5">
      <div className="space-y-0.5 px-2 pb-1.5">
        <button
          type="button"
          role="menuitem"
          disabled={!puedeVer}
          onClick={() => ejecutar(onVer)}
          className={`${rowCls} rounded-xl text-[#0F4C5C] dark:text-hueso hover:bg-petroleo-50 dark:hover:bg-white/5`}
        >
          <span className="w-8 h-8 rounded-xl bg-petroleo-50 dark:bg-white/10 flex items-center justify-center shrink-0">
            <Eye className="w-4 h-4 text-[#0F4C5C] dark:text-hueso shrink-0" />
          </span>
          <span className="flex-1 min-w-0">
            <span>Ver</span>
            <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Vista previa dentro de la app
            </span>
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={!puedeDescargarPdf}
          onClick={() => ejecutar(onDescargarPdf)}
          className={`${rowCls} rounded-xl text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5`}
        >
          <span className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0">
            <Download className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0" />
          </span>
          <span className="flex-1 min-w-0">
            <span>Descargar</span>
            <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Guardar comprobante PDF
            </span>
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={!puedeCompartir}
          onClick={() => ejecutar(onCompartirWhatsApp)}
          className={`${rowCls} rounded-xl text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10`}
        >
          <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 flex items-center justify-center shrink-0">
            <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </span>
          <span className="flex-1 min-w-0">
            <span>Compartir</span>
            <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Enviar por WhatsApp
            </span>
          </span>
        </button>

        {Boolean(onTicketTermico) && (
          <button
            type="button"
            role="menuitem"
            onClick={() => ejecutar(onTicketTermico)}
            className={`${rowCls} rounded-xl text-[#E36414] dark:text-[#FBF8CC] hover:bg-orange-50 dark:hover:bg-white/5`}
          >
            <span className="w-8 h-8 rounded-xl bg-orange-50 dark:bg-white/10 flex items-center justify-center shrink-0">
              <Printer className="w-4 h-4 text-[#E36414] dark:text-[#FBF8CC] shrink-0" />
            </span>
            <span className="flex-1 min-w-0">
              <span>{labelTicketTermico}</span>
              <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Rollo 58 mm u 80 mm (B/N)
              </span>
            </span>
          </button>
        )}

        {!esNc && Boolean(onDuplicar) && (
          <button
            type="button"
            role="menuitem"
            onClick={() => ejecutar(onDuplicar)}
            className={`${rowCls} rounded-xl text-[#0F4C5C] dark:text-sky-200 hover:bg-petroleo-50 dark:hover:bg-white/5`}
          >
            <span className="w-8 h-8 rounded-xl bg-petroleo-50 dark:bg-white/10 flex items-center justify-center shrink-0">
              <Copy className="w-4 h-4 text-[#0F4C5C] dark:text-sky-300 shrink-0" />
            </span>
            <span className="flex-1 min-w-0">
              <span>Duplicar</span>
              <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Crear una factura nueva igual
              </span>
            </span>
          </button>
        )}
      </div>

      {!esNc && (
        <div className="px-2 pt-1.5">
          <button
            type="button"
            role="menuitem"
            disabled={deshabilitarAnular}
            onClick={() => ejecutar(onAnular)}
            className={`${rowCls} rounded-xl text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-55 disabled:text-slate-400 dark:disabled:text-slate-500`}
          >
            <span className="w-8 h-8 rounded-xl bg-red-50 dark:bg-red-500/15 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4 shrink-0" />
            </span>
            <div className="min-w-0 flex-1">
              <span className="block">Anular</span>
              <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                {deshabilitarAnular && motivoDeshabilitado
                  ? motivoDeshabilitado
                  : 'Emitir Nota de Crédito C'}
              </span>
            </div>
          </button>
        </div>
      )}

      {!esNc && tieneNcEmitida && (onVerNc || onDescargarNcPdf) && (
        <div className="px-2 pt-2 space-y-0.5">
          <p className="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 tabular-nums">
            Nota de Crédito C {ncNroFinal}
          </p>
          {onVerNc && (
            <button
              type="button"
              role="menuitem"
              onClick={() => ejecutar(onVerNc)}
              className={`${rowCls} rounded-xl text-petroleo dark:text-hueso hover:bg-hueso/60 dark:hover:bg-white/5`}
            >
              <span className="w-8 h-8 rounded-xl bg-hueso/70 dark:bg-white/10 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-ladrillo shrink-0" />
              </span>
              <span>Ver Nota de Crédito C</span>
            </button>
          )}
          {onDescargarNcPdf && (
            <button
              type="button"
              role="menuitem"
              onClick={() => ejecutar(onDescargarNcPdf)}
              className={`${rowCls} rounded-xl text-petroleo dark:text-hueso hover:bg-hueso/60 dark:hover:bg-white/5`}
            >
              <span className="w-8 h-8 rounded-xl bg-hueso/70 dark:bg-white/10 flex items-center justify-center shrink-0">
                <Download className="w-4 h-4 text-ladrillo shrink-0" />
              </span>
              <span>Descargar PDF NC C</span>
            </button>
          )}
        </div>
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
          compact
            ? 'min-h-[38px] py-1.5 px-3 text-[11px]'
            : 'min-h-[44px] py-2.5 px-4 text-xs'
        } rounded-xl bg-petroleo hover:bg-petroleo-dark dark:bg-[#176b80] dark:hover:bg-petroleo disabled:opacity-55 text-white font-extrabold inline-flex items-center gap-1.5 shadow-sm transition active:scale-[0.98]`}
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
              className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-[2px] flex items-end justify-center"
              onClick={() => setAbierto(false)}
            >
              <div
                ref={menuRef}
                role="menu"
                className="w-full max-w-lg bg-white dark:bg-night-card rounded-t-3xl shadow-2xl border-t border-slate-200/80 dark:border-white/10 pb-safe overflow-hidden animate-sheet-up"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Indicador superior de arrastre nativo */}
                <div className="pt-2.5 pb-1 flex justify-center">
                  <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-white/20" />
                </div>

                <div className="px-4 pb-3 pt-1 border-b border-slate-100 dark:border-white/10 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-petroleo dark:text-hueso truncate tabular-nums">
                      {tituloHeader}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Elegí qué querés hacer con este comprobante
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAbierto(false)}
                    className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0"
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
              style={{ top: pos.top, left: pos.left, width: 264 }}
              className="fixed z-[90] bg-white dark:bg-night-card rounded-2xl shadow-xl border border-slate-200/90 dark:border-white/10 overflow-hidden"
            >
              {menuItems}
            </div>
          ),
          document.body
        )}
    </>
  );
}
