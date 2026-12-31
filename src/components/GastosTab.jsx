import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Package,
  Receipt,
  ShoppingBag
} from 'lucide-react';
import {
  formatARS,
  getPeriodoActual,
  normalizarTextoSinAcentos,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import {
  esBienDeUsoGasto,
  esGastoComputableArt20IncK,
  esGastoPersonalArt20IncE
} from '../utils/ocrMapper.js';
import CargarComprobanteTab from './CargarComprobanteTab.jsx';
import HistorialTab from './HistorialTab.jsx';
import SelectorUnidadesBar from './SelectorUnidadesBar.jsx';

export const SUBTABS_GASTOS = [
  { id: 'cargar', label: 'Cargar gasto' },
  { id: 'mis-gastos', label: 'Mis gastos' }
];

export default function GastosTab({
  cliente = null,
  planInfo = null,
  ventas = [],
  comprasGastos = [],
  solicitudesDocumentos = [],
  unidades = [],
  unidadActiva = null,
  onSeleccionarUnidad,
  modoDemo = false,
  soloLecturaMora = false,
  sharedFileNonce = 0,
  subTabExterna = '',
  subTabNonce = 0,
  gastoFijoPrecargado = null,
  onConsumirGastoFijoPrecargado,
  clasificacionInicial = null,
  onConsumirClasificacionInicial,
  onGastoFijoPagadoConBoleta,
  onAnalizarComprobante,
  onSubirComprobante,
  onIrAMiMonotributoPago,
  onRefrescar,
  actualizando = false,
  onAbrirUpgradePlan,
  onToast
}) {
  const [vista, setVista] = useState('cargar'); // 'cargar' | 'mis-gastos'

  useEffect(() => {
    if (subTabExterna === 'mensual' || subTabExterna === 'historial' || subTabExterna === 'mis-gastos') {
      setVista('mis-gastos');
    } else if (subTabExterna === 'cargar') {
      setVista('cargar');
    }
  }, [subTabExterna, subTabNonce]);

  const periodoActual = getPeriodoActual();

  const resumenMensual = useMemo(() => {
    const delMes = (Array.isArray(comprasGastos) ? comprasGastos : []).filter((g) => {
      if (!g || typeof g !== 'object') return false;
      const p = g.periodo || String(g.fecha || '').slice(0, 7);
      return p === periodoActual;
    });

    let totalMercaderia = 0;
    let totalOperativos = 0;
    let totalPersonales = 0;
    let totalBienesDeUso = 0;

    delMes.forEach((g) => {
      const imp = parseMontoSeguro(g.importe ?? g.total, 0);
      if (!(imp > 0)) return;
      if (esGastoPersonalArt20IncE(g)) {
        totalPersonales += imp;
        return;
      }
      if (esBienDeUsoGasto(g)) {
        totalBienesDeUso += imp;
        return;
      }
      if (!esGastoComputableArt20IncK(g)) return;
      const txt = normalizarTextoSinAcentos(g.categoriaGasto || g.clasificacion || '');
      const esMercaderia =
        txt.includes('mercader') || txt.includes('compra / proveedor') || txt.includes('compra/proveedor');
      if (esMercaderia) totalMercaderia += imp;
      else totalOperativos += imp;
    });

    return {
      totalMercaderia: Math.round(totalMercaderia * 100) / 100,
      totalOperativos: Math.round(totalOperativos * 100) / 100,
      totalPersonales: Math.round(totalPersonales * 100) / 100,
      totalBienesDeUso: Math.round(totalBienesDeUso * 100) / 100,
      totalMes: Math.round((totalMercaderia + totalOperativos) * 100) / 100
    };
  }, [comprasGastos, periodoActual]);

  return (
    <div className="space-y-4">
      <SelectorUnidadesBar
        unidades={unidades}
        unidadActivaId={unidadActiva?.id || ''}
        onSeleccionarUnidad={onSeleccionarUnidad}
      />

      {/* Sub-navegación Mis Gastos (2 pestañas claras) */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl">
        <button
          type="button"
          onClick={() => setVista('cargar')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
            vista === 'cargar' ? 'bg-petroleo text-white shadow-sm' : 'text-slate-600'
          }`}
        >
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span>Cargar gasto</span>
        </button>
        <button
          type="button"
          onClick={() => setVista('mis-gastos')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
            vista === 'mis-gastos' ? 'bg-ladrillo text-white shadow-sm' : 'text-slate-600'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span>Mis gastos ({comprasGastos.length})</span>
        </button>
      </div>

      {vista === 'cargar' && (
        <CargarComprobanteTab
          key={cliente?.CUIT || 'cargar'}
          cliente={cliente}
          planInfo={planInfo}
          comprasGastos={comprasGastos}
          unidades={unidades}
          unidadActiva={unidadActiva}
          modoDemo={modoDemo}
          soloLecturaMora={soloLecturaMora}
          sharedFileNonce={sharedFileNonce}
          gastoFijoPrecargado={gastoFijoPrecargado}
          onConsumirGastoFijoPrecargado={onConsumirGastoFijoPrecargado}
          clasificacionInicial={clasificacionInicial}
          onConsumirClasificacionInicial={onConsumirClasificacionInicial}
          onGastoFijoPagadoConBoleta={onGastoFijoPagadoConBoleta}
          onAnalizarComprobante={onAnalizarComprobante}
          onSubirComprobante={onSubirComprobante}
          onIrAMiMonotributoPago={onIrAMiMonotributoPago}
          onIrAHistorial={() => setVista('mis-gastos')}
          onAbrirUpgradePlan={onAbrirUpgradePlan}
          onToast={onToast}
        />
      )}

      {vista === 'mis-gastos' && (
        <section className="space-y-4">
          {/* Resumen Mensual: Compra de mercadería vs Gastos operativos */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-petroleo">Resumen de {periodoActual}</h3>
                <p className="text-[11px] text-slate-500">
                  Compra de mercadería vs. Gastos del negocio
                </p>
              </div>
              <strong className="text-base font-black text-ladrillo tabular-nums">
                {formatARS(resumenMensual.totalMes)}
              </strong>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-petroleo-50 border border-petroleo/20 p-3 space-y-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-petroleo">
                  <Package className="w-3.5 h-3.5 text-ladrillo shrink-0" />
                  Compra de mercadería
                </span>
                <strong className="text-sm sm:text-base font-black text-petroleo tabular-nums block">
                  {formatARS(resumenMensual.totalMercaderia)}
                </strong>
              </div>
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3 space-y-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-600">
                  <Receipt className="w-3.5 h-3.5 text-petroleo shrink-0" />
                  Gastos del negocio
                </span>
                <strong className="text-sm sm:text-base font-black text-slate-900 tabular-nums block">
                  {formatARS(resumenMensual.totalOperativos)}
                </strong>
              </div>
            </div>

            {(resumenMensual.totalPersonales > 0 || resumenMensual.totalBienesDeUso > 0) && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                {resumenMensual.totalPersonales > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-1 font-bold text-violet-900">
                    Personal: <strong className="tabular-nums">{formatARS(resumenMensual.totalPersonales)}</strong> (no suma al 40%/80%)
                  </span>
                )}
                {resumenMensual.totalBienesDeUso > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-1 font-bold text-sky-900">
                    Bien de uso: <strong className="tabular-nums">{formatARS(resumenMensual.totalBienesDeUso)}</strong> (no suma al 40%/80%)
                  </span>
                )}
              </div>
            )}
          </div>

          <HistorialTab
            key={cliente?.CUIT || 'hist-compras'}
            cliente={cliente}
            ventas={ventas}
            comprasGastos={comprasGastos}
            solicitudesDocumentos={solicitudesDocumentos}
            solapaInicial="compras"
            soloSolapa="compras"
            actualizando={actualizando}
            onRefrescar={onRefrescar}
            onToast={onToast}
          />
        </section>
      )}
    </div>
  );
}
