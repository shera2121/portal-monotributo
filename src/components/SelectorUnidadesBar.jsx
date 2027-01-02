import React from 'react';
import { Home, ShoppingBag, Wrench } from 'lucide-react';

export default function SelectorUnidadesBar({
  unidades = [],
  unidadActivaId = '',
  onSeleccionarUnidad
}) {
  if (!Array.isArray(unidades) || unidades.length <= 1) {
    return null;
  }

  return (
    <section
      aria-label="Selector de Unidad de Explotación"
      className="bg-white dark:bg-night-card rounded-2xl shadow-sm border border-slate-200/80 dark:border-white/10 p-2.5 transition-colors"
    >
      <div className="flex items-center justify-between px-1.5 pb-1.5">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          ¿Desde qué actividad operás ahora?
        </span>
        <span className="text-[10px] font-bold text-petroleo dark:text-[#5EEAD4]">
          {unidades.length} unidades
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {unidades.map((u) => {
          const activa = u.id === unidadActivaId;
          const esAlquiler = u.tipo === 'ALQUILER' || u.rubroCore === 'ALQUILER';
          const esComercio = !esAlquiler && u.tipo === 'COMERCIO';
          const Icono = esAlquiler ? Home : esComercio ? ShoppingBag : Wrench;
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => onSeleccionarUnidad?.(u)}
              className={`min-h-[48px] rounded-xl px-2.5 py-2 border text-left transition active:scale-[0.98] flex items-center gap-2 min-w-0 ${
                activa
                  ? esComercio
                    ? 'bg-ladrillo text-white border-ladrillo shadow-sm'
                    : esAlquiler
                      ? 'bg-indigo-700 text-white border-indigo-700 shadow-sm'
                      : 'bg-petroleo dark:bg-[#176b80] text-white border-petroleo dark:border-[#176b80] shadow-sm'
                  : 'bg-[#F8FAFC] dark:bg-night-elevated hover:bg-hueso/60 dark:hover:bg-white/10 text-slate-700 dark:text-[#E2E8F0] border-slate-200 dark:border-white/15'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  activa
                    ? 'bg-white/20 text-white'
                    : esAlquiler
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/40'
                      : 'bg-white dark:bg-night-card text-petroleo dark:text-[#5EEAD4] border border-slate-200 dark:border-white/15'
                }`}
              >
                <Icono className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] sm:text-xs font-black leading-tight whitespace-normal break-words">
                  {u.nombreComercial}
                </p>
                <p
                  className={`text-[10px] font-semibold mt-0.5 leading-tight tabular-nums ${
                    activa ? 'text-hueso' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {esAlquiler ? 'Alquiler' : esComercio ? 'Comercio' : 'Servicios'} · PV{' '}
                  {String(u.puntoVentaArca || 1).padStart(4, '0')}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
