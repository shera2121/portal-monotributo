import React from 'react';
import { ShoppingBag, Wrench } from 'lucide-react';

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
      className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-2.5"
    >
      <div className="flex items-center justify-between px-1.5 pb-1.5">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          ¿Desde qué actividad operás ahora?
        </span>
        <span className="text-[10px] font-bold text-petroleo">
          {unidades.length} unidades
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {unidades.map((u) => {
          const activa = u.id === unidadActivaId;
          const esComercio = u.tipo === 'COMERCIO';
          const Icono = esComercio ? ShoppingBag : Wrench;
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => onSeleccionarUnidad?.(u)}
              className={`rounded-2xl px-2.5 py-2 border-2 text-left transition active:scale-[0.98] flex items-center gap-1.5 min-w-0 ${
                activa
                  ? esComercio
                    ? 'bg-ladrillo text-white border-ladrillo shadow-sm'
                    : 'bg-petroleo text-white border-petroleo shadow-sm'
                  : 'bg-[#F8FAFC] hover:bg-hueso/60 text-slate-700 border-slate-200'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  activa ? 'bg-white/20 text-white' : 'bg-white text-petroleo border border-slate-200'
                }`}
              >
                <Icono className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] sm:text-xs font-black leading-tight whitespace-normal break-words">
                  {u.nombreComercial}
                </p>
                <p
                  className={`text-[10px] font-semibold mt-0.5 leading-tight ${
                    activa ? 'text-hueso' : 'text-slate-500'
                  }`}
                >
                  {esComercio ? 'Comercio' : 'Servicios'} · PV {String(u.puntoVentaArca || 1).padStart(4, '0')}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
