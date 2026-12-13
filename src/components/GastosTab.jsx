import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Clock,
  Package,
  Receipt,
  ShoppingBag
} from 'lucide-react';
import {
  formatARS,
  formatFechaAR,
  getPeriodoActual,
  normalizarTextoSinAcentos,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import CargarComprobanteTab from './CargarComprobanteTab.jsx';
import HistorialTab from './HistorialTab.jsx';
import SelectorUnidadesBar from './SelectorUnidadesBar.jsx';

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
  sharedFileNonce = 0,
  subTabExterna = '',
  subTabNonce = 0,
  onAnalizarComprobante,
  onSubirComprobante,
  onRefrescar,
  actualizando = false,
  onAbrirUpgradePlan,
  onToast
}) {
  const [vista, setVista] = useState('cargar'); // 'cargar' | 'mensual' | 'historial'

  useEffect(() => {
    if (subTabExterna === 'mensual' || subTabExterna === 'historial' || subTabExterna === 'cargar') {
      setVista(subTabExterna);
    }
  }, [subTabExterna, subTabNonce]);

  const periodoActual = getPeriodoActual();

  const resumenMensual = useMemo(() => {
    const delMes = (Array.isArray(comprasGastos) ? comprasGastos : []).filter((g) => {
      if (!g || typeof g !== 'object') return false;
      if (String(g.estado || '').toLowerCase().includes('duplicado')) return false;
      if (String(g.tipoOperacion || '').toUpperCase() === 'CONCILIACION') return false;
      const p = g.periodo || String(g.fecha || '').slice(0, 7);
      return p === periodoActual;
    });

    let totalMercaderia = 0;
    let totalOperativos = 0;

    const items = delMes.map((g) => {
      const imp = parseMontoSeguro(g.importe ?? g.total, 0);
      const txt = normalizarTextoSinAcentos(g.categoriaGasto || g.clasificacion || '');
      const esMercaderia =
        txt.includes('mercader') || txt.includes('compra / proveedor') || txt.includes('compra/proveedor');
      if (esMercaderia) totalMercaderia += imp;
      else totalOperativos += imp;
      return {
        ...g,
        importeNum: imp,
        tipoGastoEtiqueta: esMercaderia ? 'Compra de mercadería' : 'Gastos operativos',
        esMercaderia
      };
    });

    return {
      items,
      totalMercaderia: Math.round(totalMercaderia * 100) / 100,
      totalOperativos: Math.round(totalOperativos * 100) / 100,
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

      {/* Sub-navegación Mis Gastos */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-2xl">
        <button
          type="button"
          onClick={() => setVista('cargar')}
          className={`py-2.5 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
            vista === 'cargar' ? 'bg-petroleo text-white shadow-sm' : 'text-slate-600'
          }`}
        >
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Cargar Gasto</span>
        </button>
        <button
          type="button"
          onClick={() => setVista('mensual')}
          className={`py-2.5 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
            vista === 'mensual' ? 'bg-ladrillo text-white shadow-sm' : 'text-slate-600'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Gastos del Mes</span>
        </button>
        <button
          type="button"
          onClick={() => setVista('historial')}
          className={`py-2.5 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
            vista === 'historial' ? 'bg-petroleo text-white shadow-sm' : 'text-slate-600'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Historial</span>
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
          sharedFileNonce={sharedFileNonce}
          onAnalizarComprobante={onAnalizarComprobante}
          onSubirComprobante={onSubirComprobante}
          onIrAHistorial={() => setVista('mensual')}
          onAbrirUpgradePlan={onAbrirUpgradePlan}
          onToast={onToast}
        />
      )}

      {vista === 'mensual' && (
        <section className="space-y-4">
          {/* Resumen Mensual: Compra de mercadería vs Gastos operativos */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-petroleo">Mis Gastos de {periodoActual}</h3>
                <p className="text-[11px] text-slate-500">
                  Separados entre Compra de mercadería y Gastos operativos
                </p>
              </div>
              <strong className="text-base font-black text-ladrillo tabular-nums">
                {formatARS(resumenMensual.totalMes)}
              </strong>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-petroleo-50 border border-petroleo/20 p-3 space-y-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-petroleo">
                  <Package className="w-3.5 h-3.5 text-ladrillo" />
                  Compra de mercadería
                </span>
                <strong className="text-sm sm:text-base font-black text-petroleo tabular-nums block">
                  {formatARS(resumenMensual.totalMercaderia)}
                </strong>
              </div>
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3 space-y-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-600">
                  <Receipt className="w-3.5 h-3.5 text-petroleo" />
                  Gastos operativos
                </span>
                <strong className="text-sm sm:text-base font-black text-slate-900 tabular-nums block">
                  {formatARS(resumenMensual.totalOperativos)}
                </strong>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
              Comprobantes del mes ({resumenMensual.items.length})
            </h4>

            {resumenMensual.items.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6 bg-slate-50 rounded-2xl">
                Todavía no cargaste gastos en el período {periodoActual}.
              </p>
            ) : (
              <div className="space-y-2">
                {resumenMensual.items.map((g, idx) => (
                  <div
                    key={g.id || idx}
                    className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                            g.esMercaderia
                              ? 'bg-petroleo-50 text-petroleo border-petroleo/20'
                              : 'bg-hueso text-petroleo border-hueso-border'
                          }`}
                        >
                          {g.tipoGastoEtiqueta}
                        </span>
                        {g.unidadExplotacion && (
                          <span className="text-[10px] font-bold text-slate-500">
                            · {g.unidadExplotacion}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-black text-slate-900 truncate">
                        {g.proveedor || 'Comprobante sin proveedor'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {formatFechaAR(g.fecha)} {g.numeroComprobante ? `· ${g.numeroComprobante}` : ''}
                      </p>
                    </div>
                    <strong className="text-sm font-black text-petroleo whitespace-nowrap tabular-nums shrink-0">
                      {formatARS(g.importeNum)}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {vista === 'historial' && (
        <HistorialTab
          key={cliente?.CUIT || 'hist-compras'}
          cliente={cliente}
          ventas={ventas}
          comprasGastos={comprasGastos}
          solicitudesDocumentos={solicitudesDocumentos}
          solapaInicial="compras"
          actualizando={actualizando}
          onRefrescar={onRefrescar}
          onToast={onToast}
        />
      )}
    </div>
  );
}
