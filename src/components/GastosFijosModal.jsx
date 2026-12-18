import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  Check,
  CheckCircle2,
  Landmark,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import {
  formatARS,
  formatearImporteInputAR,
  getHoyISO,
  getPeriodoActual,
  parseImporteInputAR,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import {
  PLANTILLAS_GASTOS_FIJOS,
  normalizarClasificacionGastoFijo,
  obtenerPagoGastoFijoMes
} from '../utils/gastosFijos.js';
import { obtenerNombreMes } from '../utils/resumenFinancieroInicio.js';

export default function GastosFijosModal({
  abierto = false,
  gastosFijos = [],
  onCerrar,
  onAgregarGastoFijo,
  onEditarGastoFijo,
  onEliminarGastoFijo,
  onPagarConBoleta,
  onMarcarPagadoSinBoleta,
  onDeshacerPago,
  onToast
}) {
  const hoyISO = useMemo(() => getHoyISO(), []);
  const periodoActual = useMemo(() => getPeriodoActual(), []);
  const nombreMesActual = useMemo(() => obtenerNombreMes(periodoActual), [periodoActual]);
  const nombreInputRef = useRef(null);

  const [plantillaActiva, setPlantillaActiva] = useState('alquiler');
  const [nombre, setNombre] = useState('Alquiler');
  const [clasificacionGasto, setClasificacionGasto] = useState('Gasto operativo');
  const [montoStr, setMontoStr] = useState('');

  // Edición de monto inline
  const [editandoId, setEditandoId] = useState('');
  const [editMontoStr, setEditMontoStr] = useState('');

  // Pago sin boleta inline (1 toque: Banco vs Efectivo)
  const [pagandoSinBoletaId, setPagandoSinBoletaId] = useState('');
  const [medioSinBoleta, setMedioSinBoleta] = useState('BANCO');

  useEffect(() => {
    if (abierto) {
      setEditandoId('');
      setPagandoSinBoletaId('');
    }
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCerrar?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, onCerrar]);

  const listaActivos = useMemo(
    () => (Array.isArray(gastosFijos) ? gastosFijos : []).filter((g) => g && g.activo !== false),
    [gastosFijos]
  );

  const resumenLista = useMemo(() => {
    let totalMensual = 0;
    let totalPendiente = 0;
    let faltanPagar = 0;
    listaActivos.forEach((g) => {
      const m = Math.max(0, parseMontoSeguro(g.monto, 0));
      totalMensual += m;
      if (!obtenerPagoGastoFijoMes(g, periodoActual)) {
        totalPendiente += m;
        faltanPagar += 1;
      }
    });
    return {
      totalMensual: Math.round(totalMensual * 100) / 100,
      totalPendiente: Math.round(totalPendiente * 100) / 100,
      faltanPagar,
      totalItems: listaActivos.length
    };
  }, [listaActivos, periodoActual]);

  if (!abierto) return null;

  const handleSeleccionarPlantilla = (tpl) => {
    setPlantillaActiva(tpl.id);
    setClasificacionGasto(normalizarClasificacionGastoFijo(tpl.clasificacionGasto));
    if (tpl.id === 'otro') {
      setNombre('');
      setTimeout(() => nombreInputRef.current?.focus(), 20);
    } else {
      setNombre(tpl.nombre);
    }
  };

  const handleCrear = (e) => {
    e.preventDefault();
    const nombreFinal = String(nombre || '').trim();
    const montoNum = parseImporteInputAR(montoStr);
    if (!nombreFinal) {
      onToast?.('Escribí el nombre del gasto fijo.', 'error');
      return;
    }
    if (!(montoNum > 0)) {
      onToast?.('Ingresá un monto mensual mayor a $ 0.', 'error');
      return;
    }
    onAgregarGastoFijo?.({
      nombre: nombreFinal,
      monto: montoNum,
      clasificacionGasto
    });
    setMontoStr('');
    if (plantillaActiva === 'otro') {
      setNombre('');
    }
  };

  const handleGuardarEdicionMonto = (gastoId) => {
    const nuevoMonto = parseImporteInputAR(editMontoStr);
    if (!(nuevoMonto > 0)) {
      onToast?.('Ingresá un monto válido mayor a $ 0.', 'error');
      return;
    }
    onEditarGastoFijo?.(gastoId, { monto: nuevoMonto });
    setEditandoId('');
    setEditMontoStr('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Gastos fijos mensuales"
        className="bg-[#F8FAFC] w-full max-w-lg lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* CABECERA */}
        <header className="bg-petroleo text-white px-5 py-4 border-b-4 border-ladrillo flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5 text-hueso" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black leading-tight">
                Gastos fijos mensuales
              </h3>
              <p className="text-[11px] text-petroleo-100 leading-snug">
                Se reinician solos cada mes sin cargarlos de nuevo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar gastos fijos"
            className="p-1.5 rounded-xl hover:bg-white/15 shrink-0 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* CONTENIDO */}
        <div
          className="flex-1 overflow-y-auto p-4 space-y-4"
          style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {/* AGREGAR EN 2 TOQUES */}
          <form
            onSubmit={handleCrear}
            className="bg-white rounded-3xl border border-slate-200/90 p-4 space-y-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-petroleo">
                Agregar gasto fijo
              </span>
              <span className="text-[11px] font-bold text-slate-500">En 2 toques</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PLANTILLAS_GASTOS_FIJOS.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSeleccionarPlantilla(tpl)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 transition ${
                    plantillaActiva === tpl.id
                      ? 'bg-petroleo text-white border-petroleo'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-petroleo/40'
                  }`}
                >
                  {tpl.nombre}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Nombre del gasto
                </label>
                <input
                  ref={nombreInputRef}
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej: Alquiler local"
                  className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold text-petroleo focus:outline-none focus:border-petroleo"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Monto mensual ($)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-black text-petroleo text-sm">
                    $
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={montoStr}
                    onChange={(e) => setMontoStr(formatearImporteInputAR(e.target.value))}
                    placeholder="Ej: 180.000"
                    className="w-full pl-7 pr-3 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-sm font-black text-petroleo tabular-nums focus:outline-none focus:border-petroleo"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.99]"
            >
              <Plus className="w-4 h-4" />
              <span>+ Guardar gasto fijo</span>
            </button>
          </form>

          {/* RESUMEN Y LISTA DEL MES ACTUAL */}
          <section className="space-y-2.5">
            <div className="rounded-2xl bg-hueso/80 border border-hueso-border p-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-black text-petroleo">
                  Fijos de {nombreMesActual}: {formatARS(resumenLista.totalMensual)}
                </p>
                <p className="text-[11px] font-bold text-slate-600">
                  {resumenLista.totalItems === 0
                    ? 'Todavía no agregaste gastos fijos'
                    : resumenLista.faltanPagar > 0
                      ? `Faltan pagar ${resumenLista.faltanPagar} de ${resumenLista.totalItems} (${formatARS(resumenLista.totalPendiente)})`
                      : 'Todos pagos este mes ✓'}
                </p>
              </div>
              {resumenLista.totalItems > 0 && resumenLista.faltanPagar === 0 && (
                <span className="text-[10px] font-black bg-emerald-600 text-white px-2.5 py-1 rounded-full shrink-0">
                  Al día ✓
                </span>
              )}
            </div>

            {listaActivos.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-5 text-center space-y-1.5">
                <Receipt className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-xs font-black text-petroleo">
                  Anotá tus gastos fijos de todos los meses
                </p>
                <p className="text-[11px] text-slate-500">
                  Ejemplo: alquiler, luz, internet u honorarios. Se descuentan de tu disponible hasta que los marques pagados.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {listaActivos.map((gasto) => {
                  const pagoMes = obtenerPagoGastoFijoMes(gasto, periodoActual);
                  const estaEditando = editandoId === gasto.id;
                  const estaPagandoSinBoleta = pagandoSinBoletaId === gasto.id;

                  return (
                    <div
                      key={gasto.id}
                      className="bg-white rounded-3xl border border-slate-200/90 p-3.5 shadow-sm space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-black text-petroleo leading-tight">
                            {gasto.nombre}
                          </p>
                          <span className="text-[10px] font-bold text-slate-500">
                            {gasto.clasificacionGasto === 'Pago Honorarios'
                              ? 'Pago Honorarios'
                              : 'Gastos del negocio'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {estaEditando ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editMontoStr}
                                onChange={(e) => setEditMontoStr(formatearImporteInputAR(e.target.value))}
                                aria-label={`Nuevo monto de ${gasto.nombre}`}
                                className="w-24 px-2 py-1 rounded-lg border-2 border-petroleo text-xs font-black text-petroleo tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => handleGuardarEdicionMonto(gasto.id)}
                                aria-label="Confirmar monto"
                                className="p-1.5 rounded-lg bg-emerald-600 text-white"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditandoId('')}
                                aria-label="Cancelar edición"
                                className="p-1.5 rounded-lg bg-slate-100 text-slate-600"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <strong className="text-sm font-black text-slate-900 tabular-nums">
                                {formatARS(gasto.monto)}
                              </strong>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditandoId(gasto.id);
                                  setEditMontoStr(formatearImporteInputAR(String(gasto.monto)));
                                }}
                                aria-label={`Editar monto de ${gasto.nombre}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-petroleo hover:bg-slate-100 transition"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onEliminarGastoFijo?.(gasto.id)}
                                aria-label={`Eliminar ${gasto.nombre}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {pagoMes ? (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              Pagado ✓{' '}
                              {pagoMes.viaComprobante
                                ? '(con boleta)'
                                : `(sin boleta · ${
                                    pagoMes.medioPago === 'EFECTIVO' ? 'Efectivo' : 'Banco'
                                  })`}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => onDeshacerPago?.(gasto.id, periodoActual)}
                            className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-500 hover:text-ladrillo underline"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Deshacer</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2 pt-1 border-t border-slate-100">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onCerrar?.();
                                onPagarConBoleta?.(gasto);
                              }}
                              className="py-2 px-2.5 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition"
                            >
                              <Upload className="w-3.5 h-3.5 shrink-0" />
                              <span>Pagar y subir boleta</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setPagandoSinBoletaId((prev) =>
                                  prev === gasto.id ? '' : gasto.id
                                )
                              }
                              className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-petroleo font-extrabold text-[11px] border border-slate-200 transition"
                            >
                              Pagado sin boleta
                            </button>
                          </div>

                          {estaPagandoSinBoleta && (
                            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                              <p className="text-[11px] font-extrabold text-petroleo">
                                ¿Con qué pagaste {gasto.nombre}? (no envía boleta al estudio)
                              </p>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setMedioSinBoleta('BANCO')}
                                  className={`py-2 px-2 rounded-xl text-[11px] font-extrabold border-2 flex items-center justify-center gap-1 transition ${
                                    medioSinBoleta === 'BANCO'
                                      ? 'bg-petroleo text-white border-petroleo'
                                      : 'bg-white text-slate-700 border-slate-200'
                                  }`}
                                >
                                  <Landmark className="w-3.5 h-3.5" />
                                  <span>Banco / Billetera</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMedioSinBoleta('EFECTIVO')}
                                  className={`py-2 px-2 rounded-xl text-[11px] font-extrabold border-2 flex items-center justify-center gap-1 transition ${
                                    medioSinBoleta === 'EFECTIVO'
                                      ? 'bg-petroleo text-white border-petroleo'
                                      : 'bg-white text-slate-700 border-slate-200'
                                  }`}
                                >
                                  <Banknote className="w-3.5 h-3.5" />
                                  <span>Efectivo en caja</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onMarcarPagadoSinBoleta?.(gasto.id, {
                                    mesKey: periodoActual,
                                    medioPago: medioSinBoleta,
                                    fecha: hoyISO
                                  });
                                  setPagandoSinBoletaId('');
                                }}
                                className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition"
                              >
                                Confirmar pago sin boleta
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
