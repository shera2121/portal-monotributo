import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BellRing,
  Calculator,
  CalendarClock,
  ChevronRight,
  Clock,
  Landmark,
  Lightbulb,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  TrendingDown
} from 'lucide-react';
import { formatARS } from '../utils/fiscalCalculations.js';
import { calcularResumenFinancieroInicio } from '../utils/resumenFinancieroInicio.js';
import EvaluadorPrestamoModal from './EvaluadorPrestamoModal.jsx';
import GastosFijosModal from './GastosFijosModal.jsx';
import InstallPwaBanner from './InstallPwaBanner.jsx';
import NovedadesBanner from './NovedadesBanner.jsx';
import {
  findMinPlanForFeature,
  isFeatureEnabled,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';

export default function InicioTab({
  cliente,
  planInfo = null,
  esSesionDemo = false,
  calculos,
  reglasMixtas = null,
  hasComercio = true,
  ventas = [],
  comprasGastos = [],
  movimientosCuaderno = [],
  prestamosActivos = [],
  gastosFijos = [],
  pendientesACobrarBackend = null,
  alertasAccionables = [],
  novedades = [],
  onAgregarPrestamo,
  onRegistrarPagoCuota,
  onDeshacerPagoCuota,
  onEliminarPrestamo,
  onAgregarGastoFijo,
  onEditarGastoFijo,
  onEliminarGastoFijo,
  onMarcarGastoFijoPagado,
  onDeshacerPagoGastoFijo,
  onPagarGastoFijoConBoleta,
  modalExterno = null,
  onConsumirModalExterno,
  onModalAbiertoChange,
  onAbrirUpgradePlan,
  onIrAVentas,
  onIrAGastos,
  onIrASubirExtracto,
  onIrAMisGastos,
  onIrACobros,
  onIrAMiMonotributo,
  onEjecutarAccionAlerta,
  onToast
}) {
  const [modalPrestamosAbierto, setModalPrestamosAbierto] = useState(false);
  const [solapaPrestamosInicial, setSolapaPrestamosInicial] = useState('evaluar');
  const [modalGastosFijosAbierto, setModalGastosFijosAbierto] = useState(false);

  const planActivo = planInfo || cliente?.planInfo || null;
  const planCfg = resolvePlanConfig({ ...(planActivo || {}), planInfo: planActivo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo: planActivo });
  const tieneIaGastos = isFeatureEnabled(planCfg, 'habilitaLecturaIaGastos', { esSesionDemo });
  const permiteSubidaExtractos = isFeatureEnabled(planCfg, 'habilitaSubidaExtractos', { esSesionDemo });
  const permiteGastosFijos = isFeatureEnabled(planCfg, 'habilitaGastosFijos', { esSesionDemo });
  const permiteEvaluadorPrestamos = isFeatureEnabled(planCfg, 'habilitaEvaluadorPrestamos', { esSesionDemo });
  const permiteSemaforoTopes = isFeatureEnabled(planCfg, 'habilitaSemaforoTopes', { esSesionDemo });
  const permiteAlertasDfe = isFeatureEnabled(planCfg, 'habilitaAlertasDfe', { esSesionDemo });
  const minPlanExtractos = findMinPlanForFeature(planesComparativa, 'habilitaSubidaExtractos', planCfg);
  const minPlanGastosFijos = findMinPlanForFeature(planesComparativa, 'habilitaGastosFijos', planCfg);
  const minPlanPrestamos = findMinPlanForFeature(planesComparativa, 'habilitaEvaluadorPrestamos', planCfg);
  const minPlanSemaforo = findMinPlanForFeature(planesComparativa, 'habilitaSemaforoTopes', planCfg);
  const minPlanIaGastos = findMinPlanForFeature(planesComparativa, 'habilitaLecturaIaGastos', planCfg);

  useEffect(() => {
    if (!modalExterno?.nonce) return;
    if (modalExterno.tipo === 'gastosFijos') {
      if (!permiteGastosFijos) {
        onAbrirUpgradePlan?.({
          motivo: `El seguimiento de Gastos Fijos está ${minPlanGastosFijos.label.toLowerCase()}.`,
          recursoBloqueado: 'Gastos Fijos'
        });
      } else {
        setModalGastosFijosAbierto(true);
      }
    } else if (modalExterno.tipo === 'prestamos') {
      if (!permiteEvaluadorPrestamos) {
        onAbrirUpgradePlan?.({
          motivo: `El Evaluador de Préstamos / CFT está ${minPlanPrestamos.label.toLowerCase()}.`,
          recursoBloqueado: 'Evaluador de Préstamos / CFT'
        });
      } else {
        setSolapaPrestamosInicial(modalExterno.solapa || 'evaluar');
        setModalPrestamosAbierto(true);
      }
    }
    onConsumirModalExterno?.();
  }, [modalExterno?.nonce]);

  useEffect(() => {
    onModalAbiertoChange?.(modalPrestamosAbierto || modalGastosFijosAbierto);
    return () => onModalAbiertoChange?.(false);
  }, [modalPrestamosAbierto, modalGastosFijosAbierto, onModalAbiertoChange]);

  const alertasFiltradasPlan = useMemo(() => {
    const base = Array.isArray(alertasAccionables) ? alertasAccionables : [];
    return base.filter((al) => {
      if (!permiteAlertasDfe && (al?.tipo === 'arca' || al?.origen === 'DFE')) return false;
      if (!permiteSemaforoTopes && (al?.tipo === 'critica' || al?.tipo === 'radar')) return false;
      return true;
    });
  }, [alertasAccionables, permiteAlertasDfe, permiteSemaforoTopes]);
  const porcentajeConsumido = Math.max(
    0,
    Math.round(((reglasMixtas?.pctTopeCategoria ?? calculos?.porcentaje ?? 0) * 10)) / 10
  );
  const ventasAcumuladas =
    reglasMixtas?.facturacion12mOficial ??
    reglasMixtas?.totalIngresosUnificado ??
    calculos?.ventasTotales ??
    0;
  const topeCategoria = reglasMixtas?.topeCat ?? calculos?.topeCat ?? 1;

  const superaTope = ventasAcumuladas > topeCategoria || calculos?.alertaExclusionGastos;
  const enPrecaucion =
    !superaTope && (porcentajeConsumido >= 80 || calculos?.alertaPrecaucionGastos);

  const textoEstadoCorto = superaTope
    ? 'Superaste el tope'
    : enPrecaucion
      ? 'Cerca del tope'
      : 'Todo en regla';

  const barraColor = superaTope
    ? 'bg-red-500'
    : enPrecaucion
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const estiloBadge = superaTope
    ? 'bg-red-500/25 text-red-100 border-red-300/40'
    : enPrecaucion
      ? 'bg-amber-400/25 text-hueso border-amber-300/40'
      : 'bg-emerald-400/20 text-hueso border-emerald-300/40';

  const resumenFinanciero = useMemo(
    () =>
      calcularResumenFinancieroInicio({
        cliente,
        ventas,
        comprasGastos,
        movimientosCuaderno,
        prestamosActivos,
        gastosFijos,
        pendientesACobrarBackend,
        hasComercio
      }),
    [
      cliente,
      ventas,
      comprasGastos,
      movimientosCuaderno,
      prestamosActivos,
      gastosFijos,
      pendientesACobrarBackend,
      hasComercio
    ]
  );

  const iconoAlerta = (tipo) => {
    if (tipo === 'critica' || tipo === 'radar') return ShieldAlert;
    if (tipo === 'fiados' || tipo === 'digitales') return Receipt;
    if (tipo === 'arca') return BellRing;
    return AlertTriangle;
  };

  const { barra, recomendacion } = resumenFinanciero;

  return (
    <div className="space-y-4">
      <InstallPwaBanner />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          {/* 1. TIRA COMPACTA DE MONOTRIBUTO (SEMÁFORO O CANDADO UPGRADE EN PLAN 1) */}
      {permiteSemaforoTopes ? (
      <button
        type="button"
        onClick={onIrAMiMonotributo}
        aria-label="Ver detalle de Mi Monotributo"
        className="w-full text-left bg-petroleo hover:bg-petroleo-dark text-white rounded-2xl px-3.5 py-2.5 shadow-sm border border-petroleo-light/30 space-y-1.5 transition active:scale-[0.99]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full border shrink-0 ${estiloBadge}`}
            >
              Cat. {cliente?.Categoria_Actual || 'A'}
            </span>
            <span className="text-xs font-extrabold truncate">
              {porcentajeConsumido.toFixed(1).replace('.', ',')}% del tope · {textoEstadoCorto}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-hueso/80 shrink-0" />
        </div>

        <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barraColor}`}
            style={{ width: `${Math.min(100, Math.max(2, porcentajeConsumido))}%` }}
          />
        </div>
      </button>
      ) : (
      <button
        type="button"
        data-testid="inicio-semaforo-locked"
        onClick={() =>
          onAbrirUpgradePlan?.({
            motivo: `El Semáforo de Monotributo y las alertas de recategorización se activan desde ${minPlanSemaforo.nombreVisible}.`,
            recursoBloqueado: 'Semáforo de Monotributo (12 meses)'
          })
        }
        className="w-full text-left bg-petroleo/95 hover:bg-petroleo-dark text-white rounded-2xl px-3.5 py-3 shadow-sm border border-amber-300/35 flex items-center justify-between gap-3 transition active:scale-[0.99]"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400/20 text-hueso border border-amber-300/40 shrink-0">
              Cat. {cliente?.Categoria_Actual || 'A'} · {planCfg.nombreVisible}
            </span>
          </div>
          <p className="text-xs font-extrabold text-white leading-snug">
            Semáforo de Monotributo y alertas de recategorización
          </p>
          <p className="text-[11px] text-petroleo-100 leading-snug">
            Disponible desde <strong>{minPlanSemaforo.nombreVisible}</strong> · Tocá para ver planes
          </p>
        </div>
        <ChevronRight className="w-4 h-4 text-hueso shrink-0" />
      </button>
      )}

      {/* 2. BOTONES RÁPIDOS PRINCIPALES */}
      <section className="grid grid-cols-2 gap-2.5 items-stretch">
        <button
          type="button"
          onClick={onIrAVentas}
          className="h-full rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white p-3 sm:p-3.5 shadow-md flex items-center justify-between gap-2 transition active:scale-[0.98] text-left"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-[13px] sm:text-sm font-black leading-tight truncate">
              {hasComercio ? '+ Vender / Facturar' : '+ Factura C'}
            </p>
            <p className="text-[11px] text-white/90 font-medium leading-tight truncate">
              {hasComercio ? 'Caja, presup. o ARCA' : 'ARCA o presupuestos'}
            </p>
          </div>
          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4 text-white" />
          </div>
        </button>

        <button
          type="button"
          onClick={onIrAGastos}
          className="h-full rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white p-3 sm:p-3.5 shadow-md flex items-center justify-between gap-2 transition active:scale-[0.98] text-left"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-[13px] sm:text-sm font-black leading-tight truncate">+ Cargar Gasto</p>
            <p className="text-[11px] text-white/90 font-medium leading-tight truncate">
              {tieneIaGastos ? 'Foto, ticket o PDF (IA)' : `${minPlanIaGastos.label}`}
            </p>
          </div>
          <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4 text-hueso" />
          </div>
        </button>
      </section>

      {onIrASubirExtracto && (
        <button
          type="button"
          onClick={onIrASubirExtracto}
          className="w-full min-h-[44px] py-2.5 px-3.5 rounded-2xl bg-white dark:bg-night-card hover:bg-hueso/60 dark:hover:bg-night-elevated border border-slate-200 dark:border-white/15 hover:border-petroleo/35 text-petroleo dark:text-[#F1F5F9] font-extrabold text-xs flex items-center justify-between gap-2 shadow-sm transition active:scale-[0.99]"
        >
          <span className="truncate">
            📄 Subir extracto Banco / Mercado Pago (PDF o CSV)
            {!permiteSubidaExtractos ? ` · ${minPlanExtractos.label}` : ''}
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-ladrillo dark:text-[#FB923C] shrink-0" />
        </button>
      )}

      {/* 3. TABLERO FINANCIERO MENSUAL: TU PLATA · [MES ACTUAL] */}
      <section
        aria-label="Tu plata este mes"
        className="bg-white dark:bg-night-card rounded-3xl shadow-sm border border-slate-200/90 dark:border-white/10 p-4 sm:p-5 space-y-4 transition-colors"
      >
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-base sm:text-lg font-black text-petroleo dark:text-[#F1F5F9] leading-tight">
              Tu plata · {resumenFinanciero.nombreMes}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Según los movimientos registrados este mes
            </p>
          </div>
          {resumenFinanciero.totalCobradoMes > 0 && (
            <span className="text-[11px] font-extrabold bg-petroleo-50 dark:bg-white/10 text-petroleo dark:text-[#5EEAD4] border border-petroleo/20 dark:border-white/15 px-2.5 py-1 rounded-full shrink-0 tabular-nums">
              Cobrado: {formatARS(resumenFinanciero.totalCobradoMes)}
            </span>
          )}
        </div>

        {resumenFinanciero.ingresoPrestamosMes > 0 && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold bg-hueso/85 dark:bg-amber-500/15 text-petroleo dark:text-[#FBF8CC] border border-hueso-border dark:border-amber-400/30 px-2.5 py-1 rounded-xl">
            <Banknote className="w-3.5 h-3.5 text-ladrillo dark:text-[#FB923C] shrink-0" />
            <span>
              Ingreso préstamo: +{formatARS(resumenFinanciero.ingresoPrestamosMes)} · No suma a Monotributo
            </span>
          </div>
        )}

        {/* Grilla 2x2 en móvil, 4 columnas en PC con los 4 indicadores clave */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-night-elevated border border-slate-200 dark:border-white/10 p-3 space-y-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500 dark:text-[#94A3B8]">
              <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Efectivo en caja
            </span>
            <strong className="text-sm sm:text-base font-black text-petroleo dark:text-[#F1F5F9] block tabular-nums">
              {formatARS(resumenFinanciero.efectivoEnCaja)}
            </strong>
            {resumenFinanciero.ingresoPrestamosEfectivo > 0 && (
              <span className="text-[10px] font-bold text-petroleo/80 dark:text-[#5EEAD4] block leading-tight tabular-nums">
                Incluye +{formatARS(resumenFinanciero.ingresoPrestamosEfectivo)} de préstamo
              </span>
            )}
          </div>

          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-night-elevated border border-slate-200 dark:border-white/10 p-3 space-y-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500 dark:text-[#94A3B8]">
              <Landmark className="w-3.5 h-3.5 text-petroleo dark:text-[#5EEAD4] shrink-0" />
              Banco / Billetera
            </span>
            <strong className="text-sm sm:text-base font-black text-petroleo dark:text-[#F1F5F9] block tabular-nums">
              {formatARS(resumenFinanciero.bancoBilletera)}
            </strong>
            {resumenFinanciero.ingresoPrestamosBanco > 0 && (
              <span className="text-[10px] font-bold text-petroleo/80 dark:text-[#5EEAD4] block leading-tight tabular-nums">
                Incluye +{formatARS(resumenFinanciero.ingresoPrestamosBanco)} de préstamo
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onIrACobros || onIrAVentas}
            className="rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 hover:bg-amber-50 dark:hover:bg-amber-500/15 border border-amber-200 dark:border-amber-400/25 p-3 space-y-1 text-left transition active:scale-[0.99]"
          >
            <span className="inline-flex items-center justify-between w-full text-[10px] font-extrabold uppercase text-amber-900 dark:text-amber-200">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-ladrillo dark:text-[#FB923C] shrink-0" />
                Te deben
              </span>
              <ChevronRight className="w-3.5 h-3.5 opacity-70" />
            </span>
            <strong className="text-sm sm:text-base font-black text-ladrillo-dark dark:text-[#FDBA74] block tabular-nums">
              {formatARS(resumenFinanciero.teDeben)}
            </strong>
          </button>

          <button
            type="button"
            onClick={onIrAMisGastos || onIrAGastos}
            className="rounded-2xl bg-[#F8FAFC] dark:bg-night-elevated hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 p-3 space-y-1 text-left transition active:scale-[0.99]"
          >
            <span className="inline-flex items-center justify-between w-full text-[10px] font-extrabold uppercase text-slate-600 dark:text-[#CBD5E1]">
              <span className="inline-flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5 text-ladrillo dark:text-[#FB923C] shrink-0" />
                Tus gastos
              </span>
              <ChevronRight className="w-3.5 h-3.5 opacity-70" />
            </span>
            <strong className="text-sm sm:text-base font-black text-slate-900 dark:text-[#F1F5F9] block tabular-nums">
              {formatARS(resumenFinanciero.gastosMes)}
            </strong>
          </button>
        </div>

        {/* Gráfico horizontal simple apilado (hasta 5 tramos) + Desglose vertical compacto */}
        <div className="space-y-3 pt-1 border-t border-slate-100">
          {resumenFinanciero.totalCobradoMes > 0 ? (
            <>
              <div
                role="img"
                aria-label="Distribución mensual de gastos, gastos fijos, cuota de préstamo, reserva y disponible"
                className="w-full h-3.5 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex"
              >
                {barra.pctGastos > 0 && (
                  <div
                    className={`${barra.alertaRojo ? 'bg-red-500' : 'bg-ladrillo'} h-full transition-all duration-500`}
                    style={{ width: `${barra.pctGastos}%` }}
                  />
                )}
                {barra.pctGastosFijos > 0 && (
                  <div
                    className="bg-[#7C3AED] h-full transition-all duration-500"
                    style={{ width: `${barra.pctGastosFijos}%` }}
                  />
                )}
                {barra.pctPrestamo > 0 && (
                  <div
                    className="bg-sky-600 h-full transition-all duration-500"
                    style={{ width: `${barra.pctPrestamo}%` }}
                  />
                )}
                {barra.pctMonotributoColchon > 0 && (
                  <div
                    className="bg-petroleo h-full transition-all duration-500"
                    style={{ width: `${barra.pctMonotributoColchon}%` }}
                  />
                )}
                {barra.pctLibre > 0 && (
                  <div
                    className="bg-emerald-600 h-full transition-all duration-500"
                    style={{ width: `${barra.pctLibre}%` }}
                  />
                )}
              </div>

              {/* Desglose vertical compacto (1 fila por concepto) */}
              <div className="divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        barra.alertaRojo ? 'bg-red-500' : 'bg-ladrillo'
                      }`}
                    />
                    <span className="min-w-0">
                      <span className="font-bold text-slate-700 block leading-tight">
                        Gastos del mes
                      </span>
                      {(resumenFinanciero.pagosCuotasMes > 0 ||
                        resumenFinanciero.gastosFijosPagadosSinComprobante > 0) && (
                        <span className="text-[10px] text-slate-500 font-semibold block leading-tight">
                          Incluye{' '}
                          {[
                            resumenFinanciero.pagosCuotasMes > 0
                              ? `${formatARS(resumenFinanciero.pagosCuotasMes)} cuotas`
                              : '',
                            resumenFinanciero.gastosFijosPagadosSinComprobante > 0
                              ? `${formatARS(resumenFinanciero.gastosFijosPagadosSinComprobante)} fijos sin boleta`
                              : ''
                          ]
                            .filter(Boolean)
                            .join(' y ')}
                        </span>
                      )}
                    </span>
                  </span>
                  <strong className="font-black text-slate-900 tabular-nums shrink-0">
                    {formatARS(resumenFinanciero.gastosEfectivosMes)}
                  </strong>
                </div>

                {resumenFinanciero.gastosFijosCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!permiteGastosFijos) {
                        onAbrirUpgradePlan?.({
                          motivo: `El seguimiento de Gastos Fijos está ${minPlanGastosFijos.label.toLowerCase()}.`,
                          recursoBloqueado: 'Gastos Fijos'
                        });
                        return;
                      }
                      setModalGastosFijosAbierto(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 py-1.5 hover:bg-slate-50 rounded-lg px-1 -mx-1 transition text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          resumenFinanciero.gastosFijosPendientesCount > 0
                            ? 'bg-[#7C3AED]'
                            : 'bg-emerald-600'
                        }`}
                      />
                      <span className="font-bold text-slate-700 truncate">
                        {resumenFinanciero.gastosFijosPendientesCount > 0
                          ? `Gastos fijos pendientes (${resumenFinanciero.gastosFijosPendientesCount})`
                          : 'Gastos fijos'}
                      </span>
                      {resumenFinanciero.gastosFijosPendientesCount === 0 && (
                        <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-md shrink-0">
                          Pagos ✓
                        </span>
                      )}
                    </span>
                    <strong className="font-black text-[#7C3AED] tabular-nums shrink-0">
                      {formatARS(resumenFinanciero.gastosFijosPendientes)}
                    </strong>
                  </button>
                ) : (
                  <div className="py-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (!permiteGastosFijos) {
                          onAbrirUpgradePlan?.({
                            motivo: `El seguimiento de Gastos Fijos está ${minPlanGastosFijos.label.toLowerCase()}.`,
                            recursoBloqueado: 'Gastos Fijos'
                          });
                          return;
                        }
                        setModalGastosFijosAbierto(true);
                      }}
                      className="text-[11px] font-extrabold text-petroleo dark:text-[#5EEAD4] hover:text-ladrillo dark:hover:text-[#FDBA74] underline text-left"
                    >
                      + Agregar gastos fijos del mes (alquiler, luz, internet...)
                    </button>
                  </div>
                )}

                {resumenFinanciero.prestamosActivosCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!permiteEvaluadorPrestamos) {
                        onAbrirUpgradePlan?.({
                          motivo: `El Evaluador de Préstamos / CFT está ${minPlanPrestamos.label.toLowerCase()}.`,
                          recursoBloqueado: 'Evaluador de Préstamos / CFT'
                        });
                        return;
                      }
                      setSolapaPrestamosInicial('mis');
                      setModalPrestamosAbierto(true);
                    }}
                    className="w-full flex items-center justify-between gap-2 py-1.5 hover:bg-slate-50 rounded-lg px-1 -mx-1 transition text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-600 shrink-0" />
                      <span className="font-bold text-slate-700 truncate">
                        Cuota préstamo
                        {resumenFinanciero.detalleCuotaPrestamo
                          ? ` · ${resumenFinanciero.detalleCuotaPrestamo.replace(/^Cuota\s+/i, '')}`
                          : ''}
                      </span>
                      {resumenFinanciero.todasCuotasPrestamoPagadasMes && (
                        <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-md shrink-0">
                          Pagada ✓
                        </span>
                      )}
                    </span>
                    <strong className="font-black text-sky-700 tabular-nums shrink-0">
                      {formatARS(
                        resumenFinanciero.todasCuotasPrestamoPagadasMes
                          ? resumenFinanciero.pagosCuotasMes
                          : resumenFinanciero.reservaPrestamos
                      )}
                    </strong>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2 py-1.5">
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-petroleo shrink-0" />
                    <span className="font-bold text-slate-700">Monotributo + Colchón 15%</span>
                  </span>
                  <strong className="font-black text-petroleo tabular-nums shrink-0">
                    {formatARS(resumenFinanciero.reservaMonotributoYColchon)}
                  </strong>
                </div>

                <div className="flex items-center justify-between gap-2 py-1.5">
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0" />
                    <span className="font-bold text-emerald-800">Disponible libre</span>
                  </span>
                  <strong className="font-black text-emerald-700 tabular-nums shrink-0">
                    {formatARS(resumenFinanciero.limiteLibre)}
                  </strong>
                </div>
              </div>

              {resumenFinanciero.gastosSuperanCobrado ? (
                <p className="text-xs font-extrabold text-red-800 bg-red-50 border border-red-200 rounded-2xl px-3 py-2">
                  Faltan <strong>{formatARS(resumenFinanciero.faltanteParaCubrir)}</strong> por cobrar para cubrir gastos, fijos y obligaciones del mes.
                </p>
              ) : resumenFinanciero.ingresoPrestamosMes > 0 ? (
                <div className="text-xs font-extrabold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2 space-y-0.5">
                  <p>
                    De tus ventas podés gastar o retirar hasta{' '}
                    <strong className="text-emerald-950">{formatARS(resumenFinanciero.limiteLibre)}</strong>{' '}
                    sin tocar tus pagos ni tu colchón.
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-800">
                    Aparte tenés <strong>{formatARS(resumenFinanciero.ingresoPrestamosMes)}</strong> del préstamo acreditado{' '}
                    {resumenFinanciero.ingresoPrestamosBanco > 0 &&
                    resumenFinanciero.ingresoPrestamosEfectivo > 0
                      ? 'en Banco y Efectivo'
                      : resumenFinanciero.ingresoPrestamosBanco > 0
                        ? 'en Banco'
                        : 'en Efectivo'}
                    .
                  </p>
                </div>
              ) : (
                <p className="text-xs font-extrabold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2">
                  Podés gastar o retirar hasta{' '}
                  <strong className="text-emerald-950">{formatARS(resumenFinanciero.limiteLibre)}</strong>{' '}
                  sin tocar tus pagos ni tu colchón.
                </p>
              )}
            </>
          ) : (
            <p className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200/80 rounded-2xl px-3 py-2.5">
              Al registrar tu primera venta o factura del mes se calculará tu límite disponible y tu colchón del 15%.
            </p>
          )}
        </div>

        {/* Franja inferior — Recomendación automática GR Estudio ($0 IA) */}
        <div
          className={`rounded-2xl p-3 border text-xs space-y-2 ${
            recomendacion.tono === 'alerta'
              ? 'bg-red-50/80 border-red-200 text-red-950'
              : recomendacion.tono === 'ok'
                ? 'bg-hueso/75 border-hueso-border text-petroleo'
                : 'bg-petroleo-50/60 border-petroleo/20 text-petroleo'
          }`}
        >
          <div className="flex items-start gap-2">
            <div className="w-6 h-6 rounded-lg bg-petroleo text-hueso flex items-center justify-center shrink-0 mt-0.5">
              {recomendacion.tono === 'alerta' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Lightbulb className="w-3.5 h-3.5 text-hueso" />
              )}
            </div>
            <div className="space-y-0.5 min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider opacity-80">
                <ShieldCheck className="w-3 h-3" />
                Consejo GR Estudio
              </span>
              <p className="font-bold leading-snug">{recomendacion.texto}</p>
            </div>
          </div>

          {recomendacion.accion?.tipo === 'cobros' && (onIrACobros || onIrAVentas) && (
            <button
              type="button"
              onClick={onIrACobros || onIrAVentas}
              className="inline-flex items-center gap-1 text-[11px] font-black text-ladrillo hover:underline pl-8"
            >
              <span>{recomendacion.accion.label}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Accesos rápidos compactos: Gastos fijos y Préstamos / CFT */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              if (!permiteGastosFijos) {
                onAbrirUpgradePlan?.({
                  motivo: `El seguimiento de Gastos Fijos está ${minPlanGastosFijos.label.toLowerCase()}.`,
                  recursoBloqueado: 'Gastos Fijos'
                });
                return;
              }
              setModalGastosFijosAbierto(true);
            }}
            className="py-2.5 px-3 rounded-2xl bg-[#F8FAFC] hover:bg-petroleo-50 border border-slate-200 text-petroleo font-extrabold text-xs flex items-center justify-between gap-1.5 transition"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <CalendarClock className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
              <span className="text-left leading-tight">
                Gastos fijos
                {!permiteGastosFijos
                  ? ` (${minPlanGastosFijos.label})`
                  : resumenFinanciero.gastosFijosPendientesCount > 0
                    ? ` (${resumenFinanciero.gastosFijosPendientesCount})`
                    : resumenFinanciero.gastosFijosCount > 0
                      ? ' ✓'
                      : ''}
              </span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-ladrillo shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!permiteEvaluadorPrestamos) {
                onAbrirUpgradePlan?.({
                  motivo: `El Evaluador de Préstamos / CFT está ${minPlanPrestamos.label.toLowerCase()}.`,
                  recursoBloqueado: 'Evaluador de Préstamos / CFT'
                });
                return;
              }
              setSolapaPrestamosInicial(
                resumenFinanciero.prestamosActivosCount > 0 ? 'mis' : 'evaluar'
              );
              setModalPrestamosAbierto(true);
            }}
            className="py-2.5 px-3 rounded-2xl bg-[#F8FAFC] hover:bg-petroleo-50 border border-slate-200 text-petroleo font-extrabold text-xs flex items-center justify-between gap-1.5 transition"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Calculator className="w-3.5 h-3.5 text-ladrillo shrink-0" />
              <span className="text-left leading-tight">
                Préstamos / CFT
                {!permiteEvaluadorPrestamos
                  ? ` (${minPlanPrestamos.label})`
                  : resumenFinanciero.prestamosActivosCount > 0
                    ? ` (${resumenFinanciero.prestamosActivosCount})`
                    : ''}
              </span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-ladrillo shrink-0" />
          </button>
        </div>
      </section>
        </div>

        <div className="lg:col-span-4 space-y-4">
          {/* 4. ALERTAS ACCIONABLES: PARA REVISAR HOY */}
      {alertasFiltradasPlan.length > 0 && (
        <section className="bg-white rounded-3xl shadow-sm border-2 border-ladrillo/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-petroleo">
              Para revisar hoy
            </h3>
            <span className="text-[10px] font-black bg-ladrillo text-white px-2 py-0.5 rounded-full">
              {alertasFiltradasPlan.length}
            </span>
          </div>

          <div className="space-y-2">
            {alertasFiltradasPlan.map((alerta) => {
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

      {/* 5. CARRUSEL AUTOMÁTICO INFO ARCA */}
      <NovedadesBanner novedades={novedades} />
        </div>
      </div>

      <EvaluadorPrestamoModal
        abierto={modalPrestamosAbierto}
        solapaInicial={solapaPrestamosInicial}
        cliente={cliente}
        resumenFinanciero={resumenFinanciero}
        prestamos={prestamosActivos}
        onCerrar={() => setModalPrestamosAbierto(false)}
        onAgregarPrestamo={onAgregarPrestamo}
        onRegistrarPagoCuota={onRegistrarPagoCuota}
        onDeshacerPagoCuota={onDeshacerPagoCuota}
        onEliminarPrestamo={onEliminarPrestamo}
        onToast={onToast}
      />

      <GastosFijosModal
        abierto={modalGastosFijosAbierto}
        gastosFijos={gastosFijos}
        onCerrar={() => setModalGastosFijosAbierto(false)}
        onAgregarGastoFijo={onAgregarGastoFijo}
        onEditarGastoFijo={onEditarGastoFijo}
        onEliminarGastoFijo={onEliminarGastoFijo}
        onPagarConBoleta={(gasto) => onPagarGastoFijoConBoleta?.(gasto)}
        onMarcarPagadoSinBoleta={onMarcarGastoFijoPagado}
        onDeshacerPago={onDeshacerPagoGastoFijo}
        onToast={onToast}
      />
    </div>
  );
}
