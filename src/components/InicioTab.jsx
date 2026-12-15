import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  PlusCircle,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag
} from 'lucide-react';
import { formatARS } from '../utils/fiscalCalculations.js';
import InstallPwaBanner from './InstallPwaBanner.jsx';
import NovedadesBanner from './NovedadesBanner.jsx';

export default function InicioTab({
  cliente,
  planInfo = null,
  esSesionDemo = false,
  calculos,
  reglasMixtas = null,
  hasComercio = true,
  alertasAccionables = [],
  novedades = [],
  onIrAVentas,
  onIrAGastos,
  onIrAMiMonotributo,
  onEjecutarAccionAlerta
}) {
  const planActivo = planInfo || cliente?.planInfo || null;
  const tieneIaGastos = Boolean(esSesionDemo) || planActivo?.features?.lecturaIaGastos !== false;
  const porcentajeConsumido = Math.max(
    0,
    Math.round(
      ((reglasMixtas?.pctTopeCategoria ?? calculos?.porcentaje ?? 0) * 10)
    ) / 10
  );
  const ventasAcumuladas =
    reglasMixtas?.facturacion12mOficial ??
    reglasMixtas?.totalIngresosUnificado ??
    calculos?.ventasTotales ??
    0;
  const topeCategoria =
    reglasMixtas?.topeCat ?? calculos?.topeCat ?? 1;
  const margenDisponible = Math.max(0, topeCategoria - ventasAcumuladas);

  const superaTope = ventasAcumuladas > topeCategoria || calculos?.alertaExclusionGastos;
  const enPrecaucion = !superaTope && (porcentajeConsumido >= 80 || calculos?.alertaPrecaucionGastos);

  const textoEstado = superaTope
    ? 'Superaste el tope — Revisar con el estudio'
    : enPrecaucion
      ? 'Cerca del límite — Conviene revisar'
      : 'Todo en regla';

  const barraColor = superaTope
    ? 'bg-red-500'
    : enPrecaucion
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const estiloBadge = superaTope
    ? 'bg-red-500/20 text-red-100 border-red-300/40'
    : enPrecaucion
      ? 'bg-amber-400/25 text-hueso border-amber-300/40'
      : 'bg-emerald-400/20 text-hueso border-emerald-300/40';

  const iconoAlerta = (tipo) => {
    if (tipo === 'critica' || tipo === 'radar') return ShieldAlert;
    if (tipo === 'fiados' || tipo === 'digitales') return Receipt;
    if (tipo === 'arca') return BellRing;
    return AlertTriangle;
  };

  return (
    <div className="space-y-4">
      <InstallPwaBanner />

      {/* BLOQUE 1 — TARJETA SUPERIOR: SEMÁFORO DE MONOTRIBUTO */}
      <section className="bg-gradient-to-br from-petroleo to-petroleo-dark text-white rounded-3xl shadow-md border-2 border-petroleo-light/30 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider bg-white/15 text-hueso px-2.5 py-1 rounded-full border border-white/20">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            Supervisado por GR Estudio
          </span>
          <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${estiloBadge}`}>
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            Cat. {cliente?.Categoria_Actual || 'A'}
          </span>
        </div>

        <div className="space-y-2">
          <h2 className="text-lg sm:text-xl font-black leading-snug text-white">
            Vas al {porcentajeConsumido.toFixed(1)}% del tope — {textoEstado}
          </h2>

          <div className="w-full h-3.5 rounded-full bg-white/20 overflow-hidden border border-white/15">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barraColor}`}
              style={{ width: `${Math.min(100, Math.max(3, porcentajeConsumido))}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-hueso/90 font-semibold pt-0.5 flex-wrap">
            <span>
              Últimos 12 meses: <strong className="text-white">{formatARS(ventasAcumuladas)}</strong>
            </span>
            <span className="whitespace-nowrap">
              Tope: <strong className="text-white">{formatARS(topeCategoria)}</strong>
            </span>
          </div>

          <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-hueso/90 font-bold">Disponible antes de subir de categoría</span>
            <strong className="text-white font-black whitespace-nowrap tabular-nums">
              {formatARS(margenDisponible)}
            </strong>
          </div>
        </div>

        <button
          type="button"
          onClick={onIrAMiMonotributo}
          className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-hueso text-xs font-extrabold flex items-center justify-between transition"
        >
          <span>¿Cuánto puedo facturar? Ver Mi Monotributo</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </section>

      {/* BLOQUE 2 — CENTRO: 2 BOTONES GRANDES DE ACCIÓN RÁPIDA */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onIrAVentas}
          className="rounded-3xl bg-ladrillo hover:bg-ladrillo-dark text-white p-5 shadow-md flex items-center justify-between gap-3 transition active:scale-[0.98] text-left min-h-[104px]"
        >
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-hueso/90">
              <PlusCircle className="w-3.5 h-3.5" />
              Mis Ventas
            </span>
            <p className="text-lg font-black leading-tight">
              {hasComercio ? '+ Anotar Venta / Facturar' : '+ Hacer Factura C'}
            </p>
            <p className="text-xs text-white/90 font-medium">
              {hasComercio
                ? 'Caja rápida, presupuestos o Factura C'
                : 'Facturar en ARCA o armar presupuestos'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <Receipt className="w-6 h-6 text-white" />
          </div>
        </button>

        <button
          type="button"
          onClick={onIrAGastos}
          className="rounded-3xl bg-petroleo hover:bg-petroleo-dark text-white p-5 shadow-md flex items-center justify-between gap-3 transition active:scale-[0.98] text-left min-h-[104px]"
        >
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-hueso/90">
              <PlusCircle className="w-3.5 h-3.5" />
              Mis Gastos
            </span>
            <p className="text-lg font-black leading-tight">+ Cargar Gasto</p>
            <p className="text-xs text-white/90 font-medium">
              {tieneIaGastos
                ? 'Sacar foto, leer ticket con IA o subir PDF'
                : 'Sacar foto o subir PDF'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-6 h-6 text-hueso" />
          </div>
        </button>
      </section>

      {/* BLOQUE 3 — INFERIOR: ALERTAS ACCIONABLES (SOLO VISIBLE SI HAY PENDIENTES) */}
      {Array.isArray(alertasAccionables) && alertasAccionables.length > 0 && (
        <section className="bg-white rounded-3xl shadow-sm border-2 border-ladrillo/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-petroleo">
              Para revisar hoy
            </h3>
            <span className="text-[10px] font-black bg-ladrillo text-white px-2 py-0.5 rounded-full">
              {alertasAccionables.length}
            </span>
          </div>

          <div className="space-y-2">
            {alertasAccionables.map((alerta) => {
              const Icono = iconoAlerta(alerta.tipo);
              const esCritica = alerta.severidad === 'alta' || alerta.tipo === 'critica';
              return (
                <button
                  key={alerta.id}
                  type="button"
                  onClick={() => onEjecutarAccionAlerta?.(alerta)}
                  className={`w-full rounded-2xl p-3 border text-left flex items-center justify-between gap-2.5 transition active:scale-[0.99] ${
                    esCritica
                      ? 'bg-red-50 hover:bg-red-100/70 border-red-200 text-red-950'
                      : 'bg-hueso/60 hover:bg-hueso border-hueso-border text-petroleo'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        esCritica ? 'bg-red-600 text-white' : 'bg-ladrillo text-white'
                      }`}
                    >
                      <Icono className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-black leading-snug">{alerta.titulo}</p>
                      {alerta.subtitulo && (
                        <p className="text-[11px] font-semibold opacity-80 leading-snug">
                          {alerta.subtitulo}
                        </p>
                      )}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0 opacity-70" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* BLOQUE 4 — CARRUSEL AUTOMÁTICO INFO ARCA */}
      <NovedadesBanner novedades={novedades} />
    </div>
  );
}
