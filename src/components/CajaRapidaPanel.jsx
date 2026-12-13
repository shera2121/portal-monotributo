import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  CreditCard,
  Delete,
  FileText,
  Layers,
  Lock,
  Plus,
  QrCode,
  ShieldAlert,
  Square,
  Wallet,
  X
} from 'lucide-react';
import {
  ESTADOS_FISCALES,
  MEDIOS_COBRO_CUADERNO,
  MEDIOS_COBRO_EFECTIVOS,
  calcularTableroDia,
  construirResumenCierreDiario,
  esCobroDigital,
  mapearMedioCobroACondicionVenta
} from '../utils/cuadernoVentas.js';
import {
  formatARS,
  formatFechaAR,
  getHoyISO,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import {
  PRECIO_UNITARIO_MAXIMO_BIENES,
  validarPrecioUnitarioComercio
} from '../utils/unidadesExplotacion.js';

const ICONOS_MEDIO = {
  Efectivo: Banknote,
  'Transferencia / QR': QrCode,
  Tarjeta: CreditCard,
  'A cobrar / Fiado': ClockIconFallback
};

function ClockIconFallback(props) {
  return <Wallet {...props} />;
}

export default function CajaRapidaPanel({
  unidadActiva = null,
  movimientos = [],
  subTabInicial = 'caja',
  onAgregarMovimiento,
  onCobrarFiado,
  onFacturarMovimiento,
  onFacturarAgrupados,
  onCerrarCajaDiaria,
  onNotificarAlertaEstudio,
  onToast
}) {
  const [subTab, setSubTab] = useState(subTabInicial === 'pendientes' ? 'pendientes' : 'caja');
  const [importeStr, setImporteStr] = useState('');
  const [medioCobro, setMedioCobro] = useState('Efectivo');
  const [detalle, setDetalle] = useState('');
  const [clienteFiado, setClienteFiado] = useState('');
  const [errorCarga, setErrorCarga] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Selección para facturación agrupada (permite efectivo y cobros digitales sin facturar)
  const [seleccionadosIds, setSeleccionadosIds] = useState([]);

  // Modal cobrar fiado
  const [fiadoACobrar, setFiadoACobrar] = useState(null);
  const [medioCobroFiado, setMedioCobroFiado] = useState('Efectivo');

  // Modal cierre diario
  const [modalCierreAbierto, setModalCierreAbierto] = useState(false);
  const [cerrandoCaja, setCerrandoCaja] = useState(false);

  const hoyISO = getHoyISO();
  const esComercio = (unidadActiva?.tipo || 'COMERCIO') === 'COMERCIO';

  const tablero = useMemo(
    () => calcularTableroDia(movimientos, hoyISO, unidadActiva?.id || ''),
    [movimientos, hoyISO, unidadActiva?.id]
  );

  // Movimientos del cuaderno sin facturar elegibles para agrupar (efectivo y digitales de esta unidad)
  const movimientosSinFacturar = useMemo(
    () =>
      (Array.isArray(movimientos) ? movimientos : []).filter((m) => {
        if (!m || typeof m !== 'object') return false;
        if (unidadActiva?.id && m.unidadId && m.unidadId !== unidadActiva.id) return false;
        return m.estadoFiscal === ESTADOS_FISCALES.ANOTADO_CUADERNO;
      }),
    [movimientos, unidadActiva?.id]
  );

  const movimientosListaDia = useMemo(() => {
    const listaUnidad = (Array.isArray(movimientos) ? movimientos : []).filter((m) => {
      if (!m || typeof m !== 'object') return false;
      if (unidadActiva?.id && m.unidadId && m.unidadId !== unidadActiva.id) return false;
      return m.estadoFiscal !== ESTADOS_FISCALES.FIADO_PENDIENTE;
    });
    return listaUnidad;
  }, [movimientos, unidadActiva?.id]);

  const seleccionadosSet = useMemo(() => new Set(seleccionadosIds), [seleccionadosIds]);
  const movimientosSeleccionados = useMemo(
    () => movimientosSinFacturar.filter((m) => seleccionadosSet.has(m.id)),
    [movimientosSinFacturar, seleccionadosSet]
  );
  const totalSeleccionado = useMemo(
    () =>
      Math.round(
        movimientosSeleccionados.reduce((acc, m) => acc + parseMontoSeguro(m.importe, 0), 0) * 100
      ) / 100,
    [movimientosSeleccionados]
  );

  const importeNum = parseMontoSeguro(importeStr, 0);

  const handleTecla = (tecla) => {
    setErrorCarga('');
    if (tecla === 'C') {
      setImporteStr('');
      return;
    }
    if (tecla === 'BACK') {
      setImporteStr((prev) => prev.slice(0, -1));
      return;
    }
    if (tecla === '.') {
      setImporteStr((prev) => {
        if (!prev) return '0.';
        if (prev.includes('.')) return prev;
        return `${prev}.`;
      });
      return;
    }
    setImporteStr((prev) => {
      if (prev.length >= 11) return prev;
      if (prev === '0' && tecla !== '.') return tecla === '00' ? '0' : tecla;
      return `${prev}${tecla}`;
    });
  };

  const handleAnotarVenta = async (e) => {
    e?.preventDefault?.();
    setErrorCarga('');

    if (!(importeNum > 0)) {
      setErrorCarga('Ingresá un importe mayor a $ 0.');
      return;
    }

    // Bloqueo de Precio Unitario Máximo ($716.840,77) en unidades COMERCIO
    if (esComercio) {
      const checkPu = validarPrecioUnitarioComercio({
        tipoUnidad: 'COMERCIO',
        concepto: 'Productos',
        importe: importeNum
      });
      if (!checkPu.ok) {
        setErrorCarga(checkPu.mensaje);
        onNotificarAlertaEstudio?.({
          tipoAlerta: 'PRECIO_UNITARIO_EXCEDIDO',
          importe: importeNum,
          limite: PRECIO_UNITARIO_MAXIMO_BIENES,
          unidadExplotacion: unidadActiva?.nombreComercial || 'Local / Comercio',
          tipoUnidad: 'COMERCIO',
          detalle: detalle.trim() || 'Intento de registro en Caja Rápida'
        });
        return;
      }
    }

    setGuardando(true);
    try {
      await onAgregarMovimiento?.({
        importe: importeNum,
        medioCobro,
        detalle: detalle.trim(),
        clienteNombre: medioCobro === 'A cobrar / Fiado' ? clienteFiado.trim() : '',
        unidadId: unidadActiva?.id || 'U-1',
        unidadExplotacion: unidadActiva?.nombreComercial || 'Local / Comercio',
        tipoUnidad: unidadActiva?.tipo || 'COMERCIO',
        puntoVentaArca: unidadActiva?.puntoVentaArca || 1
      });
      setImporteStr('');
      setDetalle('');
      setClienteFiado('');
    } catch (err) {
      setErrorCarga(err?.message || 'No se pudo anotar la venta.');
    } finally {
      setGuardando(false);
    }
  };

  const toggleSeleccion = (id) => {
    setSeleccionadosIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const seleccionarTodosSinFacturar = () => {
    if (seleccionadosIds.length === movimientosSinFacturar.length) {
      setSeleccionadosIds([]);
    } else {
      setSeleccionadosIds(movimientosSinFacturar.map((m) => m.id));
    }
  };

  const handleAgruparEnFacturaC = () => {
    if (movimientosSeleccionados.length === 0) return;
    onFacturarAgrupados?.(movimientosSeleccionados);
    setSeleccionadosIds([]);
  };

  const handleConfirmarCobroFiado = async (emitirFacturaLuego = false) => {
    if (!fiadoACobrar) return;
    const res = await onCobrarFiado?.(fiadoACobrar.id, medioCobroFiado);
    const movActualizado = res?.movimiento || {
      ...fiadoACobrar,
      medioCobro: medioCobroFiado,
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
      fecha: hoyISO
    };
    setFiadoACobrar(null);
    if (emitirFacturaLuego) {
      onFacturarMovimiento?.(movActualizado);
    } else {
      setSubTab('caja');
    }
  };

  const resumenCierre = useMemo(
    () => construirResumenCierreDiario(movimientos, hoyISO, unidadActiva),
    [movimientos, hoyISO, unidadActiva]
  );

  const handleConfirmarCierreCaja = async () => {
    setCerrandoCaja(true);
    try {
      await onCerrarCajaDiaria?.(resumenCierre);
      setModalCierreAbierto(false);
    } finally {
      setCerrandoCaja(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. TABLERO DEL DÍA EN VIVO */}
      <section className="bg-gradient-to-br from-petroleo to-petroleo-dark text-white rounded-3xl p-4 shadow-md space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-hueso shrink-0" />
            <h3 className="text-sm font-black truncate">
              Caja de Hoy · {unidadActiva?.nombreComercial || 'Local / Comercio'}
            </h3>
          </div>
          <span className="text-[10px] font-extrabold bg-white/15 text-hueso px-2.5 py-0.5 rounded-full shrink-0">
            {formatFechaAR(hoyISO)}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-white/15 border border-white/15 p-2.5">
            <span className="text-[10px] font-bold uppercase text-hueso/90 block">
              Vendido hoy
            </span>
            <strong className="text-sm sm:text-base font-black text-white tabular-nums block mt-0.5 truncate">
              {formatARS(tablero.vendidoHoy)}
            </strong>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 p-2.5">
            <span className="text-[10px] font-bold uppercase text-hueso/90 block">
              Banco / Billetera
            </span>
            <strong className="text-sm sm:text-base font-black text-emerald-300 tabular-nums block mt-0.5 truncate">
              {formatARS(tablero.cobradoDigital)}
            </strong>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 p-2.5">
            <span className="text-[10px] font-bold uppercase text-hueso/90 block">
              Efectivo en caja
            </span>
            <strong className="text-sm sm:text-base font-black text-hueso tabular-nums block mt-0.5 truncate">
              {formatARS(tablero.efectivoEnCaja)}
            </strong>
          </div>
        </div>
      </section>

      {/* SUB-PESTAÑAS CAJA DEL DÍA | PENDIENTES (FIADOS) */}
      <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
        <button
          type="button"
          onClick={() => setSubTab('caja')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
            subTab === 'caja' ? 'bg-petroleo text-white shadow-sm' : 'text-slate-600'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>Caja del día</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pendientes')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
            subTab === 'pendientes' ? 'bg-ladrillo text-white shadow-sm' : 'text-slate-600'
          }`}
        >
          <Wallet className="w-4 h-4 shrink-0" />
          <span>Pendientes / Fiados</span>
          {tablero.fiadosPendientesCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                subTab === 'pendientes' ? 'bg-white text-ladrillo' : 'bg-ladrillo text-white'
              }`}
            >
              {tablero.fiadosPendientesCount}
            </span>
          )}
        </button>
      </div>

      {subTab === 'pendientes' ? (
        /* LIBRETA DE FIADOS Y SEÑAS */
        <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-petroleo">Libreta de Fiados y Señas</h4>
              <p className="text-[11px] text-slate-500">
                No suman a la caja hasta que los marques como cobrados
              </p>
            </div>
            <span className="text-xs font-black text-ladrillo bg-ladrillo-50 border border-ladrillo/25 px-2.5 py-1 rounded-xl">
              {formatARS(tablero.fiadosTotalMonto)}
            </span>
          </div>

          {tablero.fiadosPendientes.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-50 text-center text-xs text-slate-500 space-y-1">
              <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
              <p className="font-bold text-slate-700">No tenés fiados ni señas pendientes.</p>
              <p>Cuando anotes una venta como "A cobrar / Fiado" aparecerá acá.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {tablero.fiadosPendientes.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-amber-300/80 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-petroleo truncate">
                        {item.clienteNombre || 'Cliente sin nombre'}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-600 truncate">
                        {item.detalle} · {formatFechaAR(item.fecha)}
                      </p>
                    </div>
                    <strong className="text-sm font-black text-ladrillo whitespace-nowrap tabular-nums">
                      {formatARS(item.importe)}
                    </strong>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setFiadoACobrar(item);
                      setMedioCobroFiado('Efectivo');
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Marcar como cobrado</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* 2. CARGA RÁPIDA EN 3 TOQUES */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-black text-petroleo">Anotar venta en 3 toques</h4>
              {esComercio && (
                <span className="text-[10px] font-extrabold text-slate-500">
                  Tope unitario: {formatARS(PRECIO_UNITARIO_MAXIMO_BIENES)}
                </span>
              )}
            </div>

            <form onSubmit={handleAnotarVenta} className="space-y-3">
              {/* Visor / Input numérico grande */}
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-black text-petroleo">
                  $
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={importeStr}
                  onChange={(e) => {
                    setErrorCarga('');
                    setImporteStr(e.target.value.replace(/[^\d.,]/g, ''));
                  }}
                  placeholder="0"
                  aria-label="Importe de la venta"
                  className="w-full pl-10 pr-4 py-3.5 rounded-2xl border-2 border-petroleo/30 bg-[#F8FAFC] focus:bg-white text-2xl font-black text-petroleo text-right tabular-nums focus:outline-none focus:border-petroleo"
                />
              </div>

              {/* Teclado numérico táctil grande */}
              <div className="grid grid-cols-3 gap-1.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'BACK'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTecla(t)}
                    className="py-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-petroleo font-black text-base flex items-center justify-center transition"
                  >
                    {t === 'BACK' ? <Delete className="w-5 h-5 text-ladrillo" /> : t}
                  </button>
                ))}
              </div>

              {/* Selector de medio de cobro en 1 toque */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-600 block">
                  ¿Cómo cobraste?
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {MEDIOS_COBRO_CUADERNO.map((m) => {
                    const Icono = ICONOS_MEDIO[m] || Banknote;
                    const activo = medioCobro === m;
                    const esFiado = m === 'A cobrar / Fiado';
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMedioCobro(m)}
                        className={`py-2.5 px-3 rounded-xl border-2 text-xs font-extrabold flex items-center gap-2 transition ${
                          activo
                            ? esFiado
                              ? 'bg-amber-100 border-amber-500 text-amber-950'
                              : 'bg-petroleo text-white border-petroleo shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <Icono className="w-4 h-4 shrink-0" />
                        <span className="truncate">{m}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {medioCobro === 'A cobrar / Fiado' && (
                <input
                  type="text"
                  value={clienteFiado}
                  onChange={(e) => setClienteFiado(e.target.value)}
                  placeholder="Nombre del cliente que queda debiendo (opcional)"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-amber-300 bg-amber-50/50 text-xs font-bold text-slate-800 focus:outline-none focus:border-amber-500"
                />
              )}

              <input
                type="text"
                value={detalle}
                onChange={(e) => setDetalle(e.target.value)}
                placeholder="Detalle corto opcional (ej: Remera, Café, Seña)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:border-petroleo"
              />

              {errorCarga && (
                <div className="p-3 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{errorCarga}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={guardando}
                className="w-full py-3.5 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                <Plus className="w-5 h-5" />
                <span>
                  {guardando
                    ? 'Anotando...'
                    : medioCobro === 'A cobrar / Fiado'
                      ? 'Guardar en Libreta de Fiados'
                      : 'Anotar Venta en Caja'}
                </span>
              </button>
            </form>
          </section>

          {/* 3. MOVIMIENTOS DEL CUADERNO + FACTURACIÓN 1 TOQUE + AGRUPADA */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h4 className="text-sm font-black text-petroleo">
                  Movimientos anotados ({movimientosListaDia.length})
                </h4>
                <p className="text-[11px] text-slate-500">
                  Marcá ventas en efectivo o digitales sin facturar para agruparlas en 1 Factura C
                </p>
              </div>
              {movimientosSinFacturar.length > 0 && (
                <button
                  type="button"
                  onClick={seleccionarTodosSinFacturar}
                  className="text-[11px] font-extrabold text-petroleo bg-petroleo-50 hover:bg-petroleo/10 border border-petroleo/20 px-2.5 py-1.5 rounded-xl"
                >
                  {seleccionadosIds.length === movimientosSinFacturar.length
                    ? 'Deseleccionar'
                    : `Seleccionar sin facturar (${movimientosSinFacturar.length})`}
                </button>
              )}
            </div>

            {movimientosSeleccionados.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-hueso border-2 border-ladrillo space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-petroleo">
                    {movimientosSeleccionados.length}{' '}
                    {movimientosSeleccionados.length === 1 ? 'venta elegida' : 'ventas elegidas'}
                  </span>
                  <strong className="text-base font-black text-ladrillo tabular-nums">
                    {formatARS(totalSeleccionado)}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={handleAgruparEnFacturaC}
                  className="w-full py-3 px-4 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs shadow-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <Layers className="w-4 h-4 shrink-0" />
                  <span>Agrupar en 1 Factura C a Consumidor Final</span>
                </button>
              </div>
            )}

            {movimientosListaDia.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-2xl">
                Todavía no anotaste ventas en esta unidad. Usá el teclado de arriba para cargar en 3 toques.
              </p>
            ) : (
              <div className="space-y-2.5">
                {movimientosListaDia.map((mov) => {
                  const yaFacturado = mov.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA;
                  const digital = esCobroDigital(mov.medioCobro);
                  const elegido = seleccionadosSet.has(mov.id);

                  return (
                    <div
                      key={mov.id}
                      className={`p-3 rounded-2xl border transition space-y-2 ${
                        yaFacturado
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : digital
                            ? 'bg-amber-50/50 border-amber-300'
                            : 'bg-[#F8FAFC] border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {!yaFacturado ? (
                            <button
                              type="button"
                              onClick={() => toggleSeleccion(mov.id)}
                              aria-label="Seleccionar para facturación agrupada"
                              className="mt-0.5 text-petroleo hover:text-ladrillo shrink-0"
                            >
                              {elegido ? (
                                <CheckSquare className="w-5 h-5 text-ladrillo" />
                              ) : (
                                <Square className="w-5 h-5 text-slate-400" />
                              )}
                            </button>
                          ) : (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 truncate">
                              {mov.detalle}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {formatFechaAR(mov.fecha)} {mov.hora ? `· ${mov.hora}` : ''} · {mov.medioCobro}
                            </p>
                          </div>
                        </div>

                        <strong className="text-sm font-black text-petroleo whitespace-nowrap tabular-nums shrink-0">
                          {formatARS(mov.importe)}
                        </strong>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        {yaFacturado ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            Facturado ARCA {mov.numeroComprobante ? `(${mov.numeroComprobante})` : ''}
                          </span>
                        ) : digital ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full">
                            <AlertTriangle className="w-3 h-3 text-amber-700" />
                            Cobro digital · Conviene facturar
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-slate-200/70 text-slate-700 px-2.5 py-0.5 rounded-full">
                            Anotado en cuaderno
                          </span>
                        )}

                        {!yaFacturado && (
                          <button
                            type="button"
                            onClick={() =>
                              onFacturarMovimiento?.({
                                ...mov,
                                condicionVentaSugerida: mapearMedioCobroACondicionVenta(mov.medioCobro)
                              })
                            }
                            className="py-1.5 px-3 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-[11px] inline-flex items-center gap-1 shadow-sm transition active:scale-95"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Facturar ahora</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* BOTÓN CIERRE DIARIO */}
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setModalCierreAbierto(true)}
                className="w-full py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-2 transition"
              >
                <Lock className="w-4 h-4 text-hueso" />
                <span>Cerrar caja del día</span>
              </button>
            </div>
          </section>
        </>
      )}

      {/* MODAL MARCAR FIADO COMO COBRADO */}
      {fiadoACobrar && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-base">Cobrar fiado</h4>
              <button
                type="button"
                onClick={() => setFiadoACobrar(null)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-1">
                <p className="font-black text-petroleo">
                  {fiadoACobrar.clienteNombre || 'Cliente'} · {formatARS(fiadoACobrar.importe)}
                </p>
                <p className="text-slate-600">{fiadoACobrar.detalle}</p>
              </div>

              <div className="space-y-2">
                <label className="block font-extrabold text-slate-700">
                  ¿Cómo te pagaron?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {MEDIOS_COBRO_EFECTIVOS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMedioCobroFiado(m)}
                      className={`py-2.5 px-2 rounded-xl border-2 text-[11px] font-extrabold transition ${
                        medioCobroFiado === m
                          ? 'bg-petroleo text-white border-petroleo'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleConfirmarCobroFiado(true)}
                  className="w-full py-3.5 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs shadow-md"
                >
                  Cobrar y Emitir Factura C ahora
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmarCobroFiado(false)}
                  className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs"
                >
                  Solo anotar en la caja de hoy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CIERRE DIARIO CONSOLIDADO */}
      {modalCierreAbierto && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo">
              <h4 className="font-extrabold text-base">Resumen Cierre de Caja</h4>
              <button
                type="button"
                onClick={() => setModalCierreAbierto(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-4 space-y-2">
                <FilaCierre label="Unidad" valor={resumenCierre.unidadExplotacion} />
                <FilaCierre label="Fecha" valor={formatFechaAR(resumenCierre.fecha)} />
                <FilaCierre label="Operaciones cobradas" valor={String(resumenCierre.cantidadOperaciones)} />
                <FilaCierre label="Efectivo en caja" valor={formatARS(resumenCierre.totalEfectivo)} />
                <FilaCierre label="Digital (Banco / Billetera)" valor={formatARS(resumenCierre.totalDigital)} />
                <FilaCierre label="Facturado en ARCA" valor={formatARS(resumenCierre.totalFacturado)} />
                <FilaCierre label="Sin facturar del día" valor={formatARS(resumenCierre.totalAnotadoSinFacturar)} />
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                  <span className="font-black text-petroleo">Total vendido hoy</span>
                  <strong className="text-base font-black text-ladrillo">
                    {formatARS(resumenCierre.totalVendidoHoy)}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalCierreAbierto(false)}
                  className="py-3 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={cerrandoCaja}
                  onClick={handleConfirmarCierreCaja}
                  className="py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-60 text-white font-extrabold"
                >
                  {cerrandoCaja ? 'Enviando...' : 'Enviar Cierre al Estudio'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FilaCierre({ label, valor }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-500 font-semibold">{label}:</span>
      <span className="font-black text-slate-900">{valor}</span>
    </div>
  );
}
