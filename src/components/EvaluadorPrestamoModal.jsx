import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Landmark,
  Lightbulb,
  MessageCircle,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import {
  construirUrlWhatsappPrestamo,
  crearPrestamoActivo,
  evaluarPrestamo
} from '../utils/evaluadorPrestamo.js';
import {
  formatARS,
  formatFechaAR,
  formatearImporteInputAR,
  getHoyISO,
  getPeriodoActual,
  parseImporteInputAR,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import { obtenerNombreMes } from '../utils/resumenFinancieroInicio.js';

const CUOTAS_RAPIDAS = [3, 6, 12, 18, 24];

export default function EvaluadorPrestamoModal({
  abierto = false,
  solapaInicial = 'evaluar',
  cliente = null,
  resumenFinanciero = null,
  prestamos = [],
  onCerrar,
  onAgregarPrestamo,
  onRegistrarPagoCuota,
  onDeshacerPagoCuota,
  onEliminarPrestamo,
  onToast
}) {
  const [solapa, setSolapa] = useState(solapaInicial); // 'evaluar' | 'mis'
  const hoyISO = useMemo(() => getHoyISO(), []);
  const periodoActual = useMemo(() => getPeriodoActual(), []);
  const nombreMesActual = useMemo(() => obtenerNombreMes(periodoActual), [periodoActual]);

  // Solapa 1: Evaluador
  const [montoStr, setMontoStr] = useState('');
  const [cuotasStr, setCuotasStr] = useState('12');
  const [modoCuotasOtro, setModoCuotasOtro] = useState(false);
  const [cuotaValorStr, setCuotaValorStr] = useState('');
  const [destino, setDestino] = useState('INVERSION'); // 'INVERSION' | 'GASTOS_DEUDAS'
  const [mostrarCftOpcional, setMostrarCftOpcional] = useState(false);
  const [cftInformadoStr, setCftInformadoStr] = useState('');

  // Confirmación inline "Lo saqué"
  const [confirmandoRegistro, setConfirmandoRegistro] = useState(false);
  const [nombrePrestamo, setNombrePrestamo] = useState('');
  const [medioIngreso, setMedioIngreso] = useState('BANCO');
  const [fechaIngreso, setFechaIngreso] = useState(hoyISO);
  const [registrarIngresoEnCaja, setRegistrarIngresoEnCaja] = useState(true);
  const [cuotasYaPagadasStr, setCuotasYaPagadasStr] = useState('0');

  // Solapa 2: Mis préstamos (alta directa + pago 1-toque + historial + finalizados)
  const [altaDirectaAbierta, setAltaDirectaAbierta] = useState(false);
  const [altaNombre, setAltaNombre] = useState('');
  const [altaMontoStr, setAltaMontoStr] = useState('');
  const [altaCuotasStr, setAltaCuotasStr] = useState('12');
  const [altaValorCuotaStr, setAltaValorCuotaStr] = useState('');
  const [altaMedioIngreso, setAltaMedioIngreso] = useState('BANCO');
  const [altaFechaIngreso, setAltaFechaIngreso] = useState(hoyISO);
  const [altaSumarIngreso, setAltaSumarIngreso] = useState(true);
  const [altaCuotasPagadasStr, setAltaCuotasPagadasStr] = useState('0');

  const [prestamoPagandoId, setPrestamoPagandoId] = useState('');
  const [pagoMedio, setPagoMedio] = useState('BANCO');
  const [pagoFecha, setPagoFecha] = useState(hoyISO);
  const [pagosExpandidoId, setPagosExpandidoId] = useState('');
  const [finalizadosAbierto, setFinalizadosAbierto] = useState(false);

  useEffect(() => {
    if (abierto) {
      setSolapa(solapaInicial === 'mis' ? 'mis' : 'evaluar');
      setConfirmandoRegistro(false);
      setPrestamoPagandoId('');
    }
  }, [abierto, solapaInicial]);

  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCerrar?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, onCerrar]);

  const montoNum = parseImporteInputAR(montoStr);
  const cuotasNum = Math.max(0, Math.round(parseMontoSeguro(cuotasStr, 0)));
  const cuotaValorNum = parseImporteInputAR(cuotaValorStr);
  const cftInfNum = parseMontoSeguro(cftInformadoStr, 0);

  const tieneDatosCompletos = montoNum > 0 && cuotasNum > 0 && cuotaValorNum > 0;

  const evaluacion = useMemo(
    () =>
      evaluarPrestamo({
        montoRecibido: montoNum,
        cantidadCuotas: cuotasNum,
        valorCuota: cuotaValorNum,
        destino,
        cftInformado: cftInfNum,
        resumenMes: resumenFinanciero
      }),
    [montoNum, cuotasNum, cuotaValorNum, destino, cftInfNum, resumenFinanciero]
  );

  const listaPrestamos = Array.isArray(prestamos) ? prestamos : [];
  const prestamosActivos = useMemo(
    () =>
      listaPrestamos.filter(
        (p) => p && p.estado !== 'FINALIZADO' && (Number(p.cuotasPagadas) || 0) < (Number(p.cantidadCuotas) || 1)
      ),
    [listaPrestamos]
  );
  const prestamosFinalizados = useMemo(
    () =>
      listaPrestamos.filter(
        (p) => p && (p.estado === 'FINALIZADO' || (Number(p.cuotasPagadas) || 0) >= (Number(p.cantidadCuotas) || 1))
      ),
    [listaPrestamos]
  );

  if (!abierto) return null;

  const handleConfirmarDesdeEvaluador = (e) => {
    e.preventDefault();
    if (!tieneDatosCompletos) return;
    const nuevo = crearPrestamoActivo({
      nombre: nombrePrestamo.trim() || 'Préstamo comercial',
      montoRecibido: montoNum,
      cantidadCuotas: cuotasNum,
      valorCuota: cuotaValorNum,
      destino,
      cftEstimadoAnual: evaluacion.cftEstimadoAnual,
      medioIngreso,
      fechaIngreso: fechaIngreso || hoyISO,
      registrarIngresoEnCaja,
      cuotasYaPagadas: registrarIngresoEnCaja ? 0 : parseMontoSeguro(cuotasYaPagadasStr, 0)
    });
    onAgregarPrestamo?.(nuevo);
    setConfirmandoRegistro(false);
    setNombrePrestamo('');
    setMontoStr('');
    setCuotaValorStr('');
    setCftInformadoStr('');
    setSolapa('mis');
  };

  const handleGuardarAltaDirecta = (e) => {
    e.preventDefault();
    const m = parseImporteInputAR(altaMontoStr);
    const c = Math.max(1, Math.round(parseMontoSeguro(altaCuotasStr, 1)));
    const v = parseImporteInputAR(altaValorCuotaStr);
    if (!(m > 0 && v > 0)) {
      onToast?.('Ingresá el monto recibido y el valor de la cuota.', 'error');
      return;
    }
    const nuevo = crearPrestamoActivo({
      nombre: altaNombre.trim() || 'Préstamo otorgado',
      montoRecibido: m,
      cantidadCuotas: c,
      valorCuota: v,
      destino: 'INVERSION',
      medioIngreso: altaMedioIngreso,
      fechaIngreso: altaFechaIngreso || hoyISO,
      registrarIngresoEnCaja: altaSumarIngreso,
      cuotasYaPagadas: altaSumarIngreso ? 0 : parseMontoSeguro(altaCuotasPagadasStr, 0)
    });
    onAgregarPrestamo?.(nuevo);
    setAltaDirectaAbierta(false);
    setAltaNombre('');
    setAltaMontoStr('');
    setAltaValorCuotaStr('');
    setAltaCuotasPagadasStr('0');
  };

  const estilosSemaforo =
    evaluacion.semaforo === 'ROJO'
      ? {
          wrap: 'bg-red-50 border-red-300 text-red-950',
          badge: 'bg-red-600 text-white',
          Icon: ShieldAlert
        }
      : evaluacion.semaforo === 'AMARILLO'
        ? {
            wrap: 'bg-amber-50 border-amber-300 text-amber-950',
            badge: 'bg-ladrillo text-white',
            Icon: AlertTriangle
          }
        : {
            wrap: 'bg-emerald-50 border-emerald-300 text-emerald-950',
            badge: 'bg-emerald-600 text-white',
            Icon: ShieldCheck
          };

  const IconoSemaforo = estilosSemaforo.Icon;
  const whatsappUrl = construirUrlWhatsappPrestamo({
    cliente,
    evaluacion,
    nombre: nombrePrestamo.trim()
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Evaluador de Préstamos y CFT"
        className="bg-[#F8FAFC] w-full max-w-lg lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* CABECERA */}
        <header className="bg-petroleo text-white px-5 py-4 border-b-4 border-ladrillo flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5 text-hueso" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black leading-tight">
                Préstamos y Costo Real (CFT)
              </h3>
              <p className="text-[11px] text-petroleo-100 leading-snug">
                Evaluá si te conviene sin mezclar tus ventas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar evaluador de préstamos"
            className="p-1.5 rounded-xl hover:bg-white/15 shrink-0 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* 2 SOLAPAS */}
        <div className="px-4 pt-3 pb-2 bg-white border-b border-slate-200 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl">
            <button
              type="button"
              onClick={() => setSolapa('evaluar')}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold transition ${
                solapa === 'evaluar' ? 'bg-petroleo text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              Evaluar préstamo
            </button>
            <button
              type="button"
              onClick={() => setSolapa('mis')}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold transition ${
                solapa === 'mis' ? 'bg-ladrillo text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              Mis préstamos ({prestamosActivos.length})
            </button>
          </div>
        </div>

        {/* CONTENIDO SCROLLEABLE */}
        <div
          className="flex-1 overflow-y-auto p-4 space-y-4"
          style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {solapa === 'evaluar' ? (
            <>
              {/* 4 DATOS SIMPLES */}
              <section className="bg-white rounded-3xl border border-slate-200/90 p-4 space-y-3.5 shadow-sm">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    ¿Cuánta plata te dan en mano? ($)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-black text-petroleo text-base">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={montoStr}
                      onChange={(e) => setMontoStr(formatearImporteInputAR(e.target.value))}
                      placeholder="Ej: 1.000.000"
                      className="w-full pl-8 pr-4 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-base font-black text-petroleo tabular-nums focus:outline-none focus:border-petroleo"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    ¿En cuántas cuotas?
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CUOTAS_RAPIDAS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setCuotasStr(String(q));
                          setModoCuotasOtro(false);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 transition ${
                          !modoCuotasOtro && cuotasNum === q
                            ? 'bg-petroleo text-white border-petroleo'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                    <input
                      type="number"
                      min="1"
                      max="120"
                      placeholder="Otro"
                      value={!modoCuotasOtro && CUOTAS_RAPIDAS.includes(cuotasNum) ? '' : cuotasStr}
                      onFocus={() => setModoCuotasOtro(true)}
                      onChange={(e) => {
                        setModoCuotasOtro(true);
                        setCuotasStr(e.target.value);
                      }}
                      onBlur={() => {
                        const v = Math.round(parseMontoSeguro(cuotasStr, 0));
                        if (!v) {
                          setCuotasStr('12');
                          setModoCuotasOtro(false);
                        } else if (CUOTAS_RAPIDAS.includes(v)) {
                          setModoCuotasOtro(false);
                        }
                      }}
                      aria-label="Cantidad de cuotas personalizada"
                      className="w-16 px-2.5 py-1.5 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-center text-petroleo focus:outline-none focus:border-petroleo placeholder:text-slate-400 placeholder:font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    ¿Cuánto pagás por cuota? ($)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-black text-petroleo text-base">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={cuotaValorStr}
                      onChange={(e) => setCuotaValorStr(formatearImporteInputAR(e.target.value))}
                      placeholder="Ej: 120.000"
                      className="w-full pl-8 pr-4 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-base font-black text-petroleo tabular-nums focus:outline-none focus:border-petroleo"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    ¿Para qué lo vas a usar?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'INVERSION', label: 'Invertir en el negocio' },
                      { id: 'GASTOS_DEUDAS', label: 'Cubrir gastos o deudas' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDestino(opt.id)}
                        className={`py-2 px-2.5 rounded-xl text-xs font-extrabold border-2 transition leading-tight ${
                          destino === opt.id
                            ? 'bg-petroleo-50 border-petroleo text-petroleo'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setMostrarCftOpcional((p) => !p)}
                    className="text-[11px] font-extrabold text-petroleo hover:text-ladrillo underline"
                  >
                    {mostrarCftOpcional
                      ? 'Ocultar CFT informado'
                      : '+ ¿Te mostraron un % de CFT?'}
                  </button>
                  {mostrarCftOpcional && (
                    <div className="mt-2">
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={cftInformadoStr}
                        onChange={(e) => setCftInformadoStr(e.target.value)}
                        placeholder="Ej: 65 (CFT anual que te dijeron)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:outline-none focus:border-petroleo"
                      />
                    </div>
                  )}
                </div>
              </section>

              {/* RESULTADO EN VIVO */}
              {tieneDatosCompletos ? (
                <section className="space-y-3">
                  {/* Semáforo + Consejo GR Estudio */}
                  <div className={`rounded-3xl border-2 p-4 space-y-2 ${estilosSemaforo.wrap}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-black px-2.5 py-1 rounded-full ${estilosSemaforo.badge}`}
                      >
                        <IconoSemaforo className="w-3.5 h-3.5 shrink-0" />
                        <span>{evaluacion.tituloVeredicto}</span>
                      </span>
                      <span className="text-[10px] font-black uppercase tracking-wider opacity-75">
                        Consejo GR Estudio
                      </span>
                    </div>
                    <p className="text-xs font-bold leading-relaxed">{evaluacion.consejoEstudio}</p>
                  </div>

                  {/* Por cada $100 + 3 mini tarjetas */}
                  <div className="bg-white rounded-3xl border border-slate-200/90 p-4 space-y-3 shadow-sm">
                    <p className="text-xs font-black text-petroleo text-center bg-hueso/80 border border-hueso-border rounded-2xl px-3 py-2">
                      Por cada $ 100 que pedís, devolvés{' '}
                      <strong className="text-ladrillo-dark text-sm">
                        $ {evaluacion.devolvesPorCada100}
                      </strong>
                    </p>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-2.5">
                        <span className="text-[10px] font-bold text-slate-500 block">Recibís</span>
                        <strong className="text-xs font-black text-petroleo tabular-nums">
                          {formatARS(evaluacion.montoRecibido)}
                        </strong>
                      </div>
                      <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-2.5">
                        <span className="text-[10px] font-bold text-slate-500 block">
                          Devolvés total
                        </span>
                        <strong className="text-xs font-black text-slate-900 tabular-nums">
                          {formatARS(evaluacion.totalADevolver)}
                        </strong>
                      </div>
                      <div className="rounded-2xl bg-ladrillo-50 border border-ladrillo/20 p-2.5">
                        <span className="text-[10px] font-bold text-ladrillo-dark block">
                          Pagás extra
                        </span>
                        <strong className="text-xs font-black text-ladrillo-dark tabular-nums">
                          {formatARS(evaluacion.costoExtra)}
                        </strong>
                      </div>
                    </div>

                    {/* CFT Estimado */}
                    <div className="rounded-2xl bg-petroleo-50/70 border border-petroleo/20 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-black text-petroleo">
                          CFT estimado: {evaluacion.cftEstimadoAnual.toFixed(1)}% anual
                        </span>
                        {evaluacion.nivelCft && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-petroleo/20 text-petroleo">
                            {evaluacion.nivelCft}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        El CFT es el costo real total: interés + IVA + gastos.
                      </p>
                      <p className="text-[10px] font-semibold text-petroleo/90 bg-white/80 border border-petroleo/15 rounded-xl px-2.5 py-1.5 leading-snug">
                        Referencia bancos Argentina (Dic. 2026): Piso preferencial ~60%–95% · Bancos estándar ~100%–145% · Caros / billeteras &gt; 195%
                      </p>
                      {evaluacion.alertaCftOculto && (
                        <p className="text-[11px] font-extrabold text-red-700 pt-1">
                          Atención: el CFT real calculado es más de 10 puntos mayor al {evaluacion.cftInformado}% informado (puede haber gastos o IVA ocultos).
                        </p>
                      )}
                    </div>

                    {/* Mini barra: Así quedaría tu mes si lo sacás */}
                    {(resumenFinanciero?.totalCobradoMes || 0) > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-100">
                        <div className="flex items-center justify-between text-[11px] font-extrabold text-petroleo">
                          <span>Así quedaría tu mes si lo sacás</span>
                          <span className="tabular-nums">
                            Libre: {formatARS(evaluacion.nuevoLimiteLibre)}
                          </span>
                        </div>
                        <div className="w-full h-3 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex">
                          {evaluacion.barraSimulada.pctGastos > 0 && (
                            <div
                              className="bg-ladrillo h-full"
                              style={{ width: `${evaluacion.barraSimulada.pctGastos}%` }}
                            />
                          )}
                          {evaluacion.barraSimulada.pctReservaColchon > 0 && (
                            <div
                              className="bg-petroleo h-full"
                              style={{ width: `${evaluacion.barraSimulada.pctReservaColchon}%` }}
                            />
                          )}
                          {evaluacion.barraSimulada.pctLibre > 0 && (
                            <div
                              className="bg-emerald-500 h-full"
                              style={{ width: `${evaluacion.barraSimulada.pctLibre}%` }}
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* CONFIRMACIÓN INLINE "LO SAQUÉ" */}
                  {!confirmandoRegistro ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmandoRegistro(true);
                        setFechaIngreso(hoyISO);
                        setRegistrarIngresoEnCaja(true);
                        setMedioIngreso('BANCO');
                      }}
                      className="w-full py-3.5 px-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs sm:text-sm shadow-md transition active:scale-[0.99]"
                    >
                      Lo saqué — Registrar ingreso y sumar cuota a Reserva
                    </button>
                  ) : (
                    <form
                      onSubmit={handleConfirmarDesdeEvaluador}
                      className="bg-white rounded-3xl border-2 border-ladrillo/40 p-4 space-y-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black text-petroleo">
                          Registrar préstamo recibido
                        </h4>
                        <button
                          type="button"
                          onClick={() => setConfirmandoRegistro(false)}
                          className="text-[11px] font-bold text-slate-500 underline"
                        >
                          Cancelar
                        </button>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Nombre corto
                        </label>
                        <input
                          type="text"
                          value={nombrePrestamo}
                          onChange={(e) => setNombrePrestamo(e.target.value)}
                          placeholder="Ej: Préstamo Mercado Pago, Banco Macro..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:outline-none focus:border-petroleo"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          ¿Dónde recibiste el dinero?
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { id: 'BANCO', label: 'Banco / Billetera' },
                            { id: 'EFECTIVO', label: 'Efectivo en caja' }
                          ].map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setMedioIngreso(m.id)}
                              className={`py-2 px-2 rounded-xl text-xs font-extrabold border-2 transition ${
                                medioIngreso === m.id
                                  ? 'bg-petroleo text-white border-petroleo'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Fecha de ingreso
                          </label>
                          <input
                            type="date"
                            value={fechaIngreso}
                            onChange={(e) => setFechaIngreso(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                        {!registrarIngresoEnCaja && (
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Cuotas ya pagadas
                            </label>
                            <input
                              type="number"
                              min="0"
                              max={cuotasNum}
                              value={cuotasYaPagadasStr}
                              onChange={(e) => setCuotasYaPagadasStr(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:outline-none focus:border-petroleo"
                            />
                          </div>
                        )}
                      </div>

                      <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-petroleo-50/70 border border-petroleo/20 text-xs text-petroleo font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={registrarIngresoEnCaja}
                          onChange={(e) => setRegistrarIngresoEnCaja(e.target.checked)}
                          className="mt-0.5 accent-petroleo w-4 h-4 shrink-0"
                        />
                        <span className="leading-snug">
                          Sumar {formatARS(montoNum)} a mi saldo de este mes (no suma a Monotributo)
                        </span>
                      </label>

                      <button
                        type="submit"
                        className="w-full py-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-black text-xs shadow-sm transition"
                      >
                        Confirmar y guardar préstamo
                      </button>
                    </form>
                  )}

                  {/* CONSULTAR CON GR ESTUDIO POR WHATSAPP */}
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-emerald-50 border-2 border-emerald-600/35 text-emerald-800 font-extrabold text-xs flex items-center justify-center gap-2 transition"
                  >
                    <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Consultar este préstamo con GR Estudio</span>
                  </a>
                </section>
              ) : (
                <div className="bg-white rounded-3xl border border-slate-200/80 p-5 text-center space-y-1.5">
                  <Lightbulb className="w-6 h-6 text-ladrillo mx-auto" />
                  <p className="text-xs font-black text-petroleo">
                    Completá monto, cuotas y valor de cuota
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Te mostramos al instante el costo real (CFT) y si te alcanza sin tocar tu colchón del 15%.
                  </p>
                </div>
              )}
            </>
          ) : (
            /* SOLAPA 2: MIS PRÉSTAMOS */
            <div className="space-y-3.5">
              {!altaDirectaAbierta ? (
                <button
                  type="button"
                  onClick={() => setAltaDirectaAbierta(true)}
                  className="w-full py-3 px-4 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Registrar préstamo ya otorgado</span>
                </button>
              ) : (
                <form
                  onSubmit={handleGuardarAltaDirecta}
                  className="bg-white rounded-3xl border-2 border-petroleo/30 p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-petroleo">
                      Cargar préstamo ya otorgado
                    </h4>
                    <button
                      type="button"
                      onClick={() => setAltaDirectaAbierta(false)}
                      className="text-[11px] font-bold text-slate-500 underline"
                    >
                      Cancelar
                    </button>
                  </div>
                  <input
                    type="text"
                    value={altaNombre}
                    onChange={(e) => setAltaNombre(e.target.value)}
                    placeholder="Nombre (Ej: Banco Macro, Mercado Pago)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:outline-none focus:border-petroleo"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-1">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        Monto ($)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={altaMontoStr}
                        onChange={(e) => setAltaMontoStr(formatearImporteInputAR(e.target.value))}
                        placeholder="500.000"
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-black text-petroleo"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        Cuotas
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="120"
                        required
                        value={altaCuotasStr}
                        onChange={(e) => setAltaCuotasStr(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-black text-petroleo"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        Cuota ($)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={altaValorCuotaStr}
                        onChange={(e) =>
                          setAltaValorCuotaStr(formatearImporteInputAR(e.target.value))
                        }
                        placeholder="60.000"
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-black text-petroleo"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'BANCO', label: 'Banco / Billetera' },
                      { id: 'EFECTIVO', label: 'Efectivo en caja' }
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAltaMedioIngreso(m.id)}
                        className={`py-2 rounded-xl text-xs font-extrabold border-2 ${
                          altaMedioIngreso === m.id
                            ? 'bg-petroleo text-white border-petroleo'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        Fecha ingreso
                      </label>
                      <input
                        type="date"
                        value={altaFechaIngreso}
                        onChange={(e) => setAltaFechaIngreso(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold"
                      />
                    </div>
                    {!altaSumarIngreso && (
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                          Cuotas ya pagadas
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={altaCuotasPagadasStr}
                          onChange={(e) => setAltaCuotasPagadasStr(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                        />
                      </div>
                    )}
                  </div>
                  <label className="flex items-start gap-2 text-[11px] font-bold text-petroleo cursor-pointer">
                    <input
                      type="checkbox"
                      checked={altaSumarIngreso}
                      onChange={(e) => setAltaSumarIngreso(e.target.checked)}
                      className="mt-0.5 accent-petroleo"
                    />
                    <span>Sumar monto al saldo de este mes (no suma a Monotributo)</span>
                  </label>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs"
                  >
                    Guardar préstamo
                  </button>
                </form>
              )}

              {prestamosActivos.length === 0 ? (
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 text-center space-y-2">
                  <Wallet className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="text-xs font-black text-petroleo">
                    No tenés préstamos activos registrados
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Podés evaluar uno nuevo en la primera solapa o cargar un préstamo ya otorgado arriba.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {prestamosActivos.map((p) => {
                    const pagadas = Number(p.cuotasPagadas) || 0;
                    const totalC = Math.max(1, Number(p.cantidadCuotas) || 1);
                    const quedan = Math.max(0, totalC - pagadas);
                    const pct = Math.min(100, Math.round((pagadas / totalC) * 100));
                    const pagos = Array.isArray(p.pagos) ? p.pagos : [];
                    const pagoMesActual = pagos.find((pg) => pg?.mesKey === periodoActual);
                    const abriendoPago = prestamoPagandoId === p.id;
                    const historialAbierto = pagosExpandidoId === p.id;

                    return (
                      <article
                        key={p.id}
                        className="bg-white rounded-3xl border border-slate-200/90 p-4 space-y-3 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-sm font-black text-petroleo truncate">{p.nombre}</h4>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full mt-1">
                              {p.medioIngreso === 'EFECTIVO' ? (
                                <Banknote className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Landmark className="w-3 h-3 text-petroleo" />
                              )}
                              Ingresó {formatARS(p.montoRecibido)} en{' '}
                              {p.medioIngreso === 'EFECTIVO' ? 'Efectivo' : 'Banco / Billetera'}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-[10px] font-bold text-slate-500 block">
                              Cuota mensual
                            </span>
                            <strong className="text-sm font-black text-ladrillo tabular-nums">
                              {formatARS(p.valorCuota)}
                            </strong>
                          </div>
                        </div>

                        {/* Progreso visual */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-extrabold text-petroleo">
                            <span>
                              Cuota {pagadas} de {totalC}
                            </span>
                            <span className="text-slate-500">Quedan {quedan}</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-petroleo rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {/* Acción del mes actual */}
                        {pagoMesActual ? (
                          <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-900">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>
                                Cuota de {nombreMesActual} pagada ✓ (
                                {pagoMesActual.medioPago === 'EFECTIVO' ? 'Efectivo' : 'Banco'})
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeshacerPagoCuota?.(p.id, periodoActual)}
                              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-600 hover:text-red-700 underline shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Deshacer</span>
                            </button>
                          </div>
                        ) : !abriendoPago ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPrestamoPagandoId(p.id);
                              setPagoMedio('BANCO');
                              setPagoFecha(hoyISO);
                            }}
                            className="w-full py-2.5 px-3 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-sm transition"
                          >
                            Pagar cuota de este mes ({formatARS(p.valorCuota)})
                          </button>
                        ) : (
                          <div className="rounded-2xl bg-[#F8FAFC] border border-petroleo/25 p-3 space-y-2.5">
                            <span className="text-[11px] font-extrabold text-petroleo block">
                              ¿Con qué pagaste?
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              {[
                                { id: 'BANCO', label: 'Banco / Billetera' },
                                { id: 'EFECTIVO', label: 'Efectivo en caja' }
                              ].map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setPagoMedio(m.id)}
                                  className={`py-2 rounded-xl text-xs font-extrabold border-2 ${
                                    pagoMedio === m.id
                                      ? 'bg-petroleo text-white border-petroleo'
                                      : 'bg-white text-slate-700 border-slate-200'
                                  }`}
                                >
                                  {m.label}
                                </button>
                              ))}
                            </div>
                            <input
                              type="date"
                              value={pagoFecha}
                              onChange={(e) => setPagoFecha(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setPrestamoPagandoId('')}
                                className="py-2 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onRegistrarPagoCuota?.(p.id, {
                                    fecha: pagoFecha || hoyISO,
                                    mesKey: String(pagoFecha || hoyISO).slice(0, 7) || periodoActual,
                                    medioPago: pagoMedio,
                                    monto: p.valorCuota
                                  });
                                  setPrestamoPagandoId('');
                                }}
                                className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs"
                              >
                                Confirmar pago
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Ver pagos + Eliminar */}
                        <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              setPagosExpandidoId(historialAbierto ? '' : p.id)
                            }
                            className="inline-flex items-center gap-1 font-bold text-petroleo hover:underline"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>Ver pagos realizados ({pagos.length})</span>
                            {historialAbierto ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onEliminarPrestamo?.(p.id)}
                            className="inline-flex items-center gap-1 font-bold text-red-600 hover:text-red-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar préstamo</span>
                          </button>
                        </div>

                        {historialAbierto && (
                          <div className="space-y-1.5 pt-1">
                            {pagos.length === 0 ? (
                              <p className="text-[11px] text-slate-500 bg-slate-50 rounded-xl px-3 py-2">
                                Todavía no registraste pagos desde la app.
                              </p>
                            ) : (
                              pagos.map((pg) => (
                                <div
                                  key={pg.id}
                                  className="flex items-center justify-between text-[11px] bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-1.5"
                                >
                                  <span className="font-semibold text-slate-700">
                                    Cuota #{pg.numeroCuota} · {formatFechaAR(pg.fecha)} ·{' '}
                                    {pg.medioPago === 'EFECTIVO' ? 'Efectivo' : 'Banco'}
                                  </span>
                                  <strong className="font-black text-petroleo tabular-nums">
                                    {formatARS(pg.monto)}
                                  </strong>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {/* PRÉSTAMOS FINALIZADOS (COLAPSADO) */}
              {prestamosFinalizados.length > 0 && (
                <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setFinalizadosAbierto((p) => !p)}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-extrabold text-slate-600"
                  >
                    <span>Préstamos finalizados ({prestamosFinalizados.length})</span>
                    {finalizadosAbierto ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {finalizadosAbierto && (
                    <div className="p-3 pt-0 space-y-2 border-t border-slate-100">
                      {prestamosFinalizados.map((pf) => (
                        <div
                          key={pf.id}
                          className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-black text-emerald-950 truncate">{pf.nombre}</p>
                            <p className="text-[10px] text-emerald-800">
                              {pf.cantidadCuotas} cuotas completadas ✓ · {formatARS(pf.montoRecibido)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onEliminarPrestamo?.(pf.id)}
                            aria-label="Eliminar préstamo finalizado"
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
