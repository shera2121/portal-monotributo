import React from 'react';
import {
  AlertTriangle,
  Clock,
  Edit3,
  FileText,
  RefreshCw,
  Trash2,
  XCircle
} from 'lucide-react';
import { formatARS, formatFechaAR } from '../utils/fiscalCalculations.js';
import { formatearHoraCortaAR } from '../utils/borradoresColaFacturas.js';

/**
 * Sección compacta "Borradores y en cola" dentro de Ventas.
 * Regla UX: solo se renderiza cuando existe al menos 1 borrador o factura en cola ARCA.
 */
export default function BorradoresColaFacturasPanel({
  drafts = [],
  queueItems = [],
  procesandoId = '',
  onEditarBorrador,
  onEliminarBorrador,
  onReintentarCola,
  onCancelarCola,
  onEditarColaRevision
}) {
  const hayBorradores = Array.isArray(drafts) && drafts.length > 0;
  const hayCola = Array.isArray(queueItems) && queueItems.length > 0;

  if (!hayBorradores && !hayCola) return null;

  const total = (hayCola ? queueItems.length : 0) + (hayBorradores ? drafts.length : 0);

  return (
    <section
      aria-label="Borradores y facturas en cola"
      className="bg-white dark:bg-night-card rounded-2xl shadow-sm border border-slate-200/80 dark:border-white/10 p-4 space-y-3 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 text-[#E36414] shrink-0" />
          <h3 className="text-sm font-black text-[#0F4C5C] dark:text-hueso truncate">
            Borradores y en cola
          </h3>
          <span className="text-[10px] font-black tabular-nums px-2 py-0.5 rounded-full bg-[#FBF8CC] dark:bg-amber-500/20 text-[#0F4C5C] dark:text-hueso border border-[#E36414]/25 dark:border-amber-400/30 shrink-0">
            {total}
          </span>
        </div>
        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
          Respaldo automático
        </span>
      </div>

      {/* Ítems EN_COLA_ARCA y ERROR_REVISION */}
      {hayCola && (
        <div className="space-y-2">
          {queueItems.map((item) => {
            const esRevision = item.status === 'ERROR_REVISION';
            const ocupado = procesandoId === item.clientRequestId;
            const p = item.payload || {};
            const horaUltimo = formatearHoraCortaAR(item.lastAttemptAt || item.updatedAt);

            return (
              <div
                key={item.clientRequestId}
                className={`p-3 rounded-2xl border space-y-2 ${
                  esRevision
                    ? 'bg-red-50/60 dark:bg-red-500/10 border-red-200 dark:border-red-500/30'
                    : 'bg-[#FBF8CC]/45 dark:bg-amber-500/10 border-[#E36414]/35 dark:border-amber-400/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                          esRevision
                            ? 'bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-200 border-red-200 dark:border-red-500/30'
                            : 'bg-amber-100 dark:bg-amber-500/20 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-400/30'
                        }`}
                      >
                        {esRevision ? (
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                        ) : (
                          <Clock className="w-3 h-3 shrink-0" />
                        )}
                        <span>
                          {esRevision
                            ? 'Requiere revisión'
                            : 'En cola · esperando ARCA'}
                        </span>
                      </span>
                      {horaUltimo && (
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          Último intento: {horaUltimo} hs
                        </span>
                      )}
                      {Number(item.attempts) > 0 && (
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          ({item.attempts}/{item.maxAttempts || 20})
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {p.receptorNombre || 'Consumidor Final'}
                      {p.descripcion ? ` — ${p.descripcion}` : ''}
                    </p>
                  </div>

                  <strong className="text-sm font-black text-[#0F4C5C] dark:text-hueso tabular-nums shrink-0">
                    {formatARS(p.importe || 0)}
                  </strong>
                </div>

                {item.lastError && (
                  <p
                    className={`text-[11px] font-semibold leading-snug rounded-xl px-2.5 py-1.5 ${
                      esRevision
                        ? 'bg-white/80 dark:bg-night-card text-red-800 dark:text-red-200 border border-red-200/80 dark:border-red-500/25'
                        : 'bg-white/75 dark:bg-night-card text-amber-950 dark:text-amber-200 border border-amber-200/80 dark:border-amber-400/25'
                    }`}
                  >
                    {item.lastError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => onReintentarCola?.(item)}
                    className="min-h-[40px] py-2 px-3 rounded-xl bg-[#E36414] hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-[11px] inline-flex items-center gap-1.5 shadow-sm transition"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 shrink-0 ${ocupado ? 'animate-spin' : ''}`}
                    />
                    <span>{ocupado ? 'Intentando...' : 'Reintentar ahora'}</span>
                  </button>

                  {esRevision && onEditarColaRevision && (
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => onEditarColaRevision(item)}
                      className="min-h-[40px] py-2 px-3 rounded-xl bg-white dark:bg-night-elevated hover:bg-petroleo-50 dark:hover:bg-white/10 border border-[#0F4C5C]/25 dark:border-white/15 text-[#0F4C5C] dark:text-hueso font-extrabold text-[11px] inline-flex items-center gap-1 transition"
                    >
                      <Edit3 className="w-3.5 h-3.5 shrink-0" />
                      <span>Editar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => onCancelarCola?.(item)}
                    className="min-h-[40px] py-2 px-2.5 rounded-xl bg-white dark:bg-night-elevated hover:bg-red-50 dark:hover:bg-red-500/10 border border-slate-200 dark:border-white/10 hover:border-red-200 text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 font-bold text-[11px] inline-flex items-center gap-1 ml-auto transition"
                  >
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Cancelar de la cola</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Borradores manuales */}
      {hayBorradores && (
        <div className="space-y-2">
          {drafts.map((draft) => {
            const p = draft.payload || {};
            const ocupado = procesandoId === draft.id;
            return (
              <div
                key={draft.id}
                className="p-3 rounded-2xl bg-[#F8FAFC] dark:bg-night-elevated border border-slate-200 dark:border-white/10 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-petroleo-50 dark:bg-white/10 text-[#0F4C5C] dark:text-hueso border border-[#0F4C5C]/20 dark:border-white/15">
                        <FileText className="w-3 h-3 shrink-0" />
                        <span>Borrador</span>
                      </span>
                      {p.fecha && (
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatFechaAR(p.fecha)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {p.receptorNombre || 'Consumidor Final'}
                      {p.descripcion ? ` — ${p.descripcion}` : ''}
                    </p>
                  </div>

                  <strong className="text-sm font-black text-[#0F4C5C] dark:text-hueso tabular-nums shrink-0">
                    {formatARS(p.importe || 0)}
                  </strong>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => onEditarBorrador?.(draft)}
                    className="min-h-[40px] py-2 px-3 rounded-xl bg-[#0F4C5C] hover:bg-petroleo-dark dark:bg-[#176b80] dark:hover:bg-petroleo disabled:opacity-60 text-white font-extrabold text-[11px] inline-flex items-center gap-1.5 shadow-sm transition"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>Editar / Emitir</span>
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => onEliminarBorrador?.(draft)}
                    className="min-h-[40px] py-2 px-2.5 rounded-xl bg-white dark:bg-night-card hover:bg-red-50 dark:hover:bg-red-500/10 border border-slate-200 dark:border-white/10 hover:border-red-200 text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 font-bold text-[11px] inline-flex items-center gap-1 ml-auto transition"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Eliminar</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
