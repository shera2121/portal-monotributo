import React, { useEffect, useMemo, useState } from 'react';
import {
  findMinPlanForFeature,
  isFeatureEnabled,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  Clock,
  CreditCard,
  Delete,
  Download,
  Edit3,
  FileText,
  Layers,
  Lock,
  Plus,
  QrCode,
  ShieldAlert,
  Square,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import {
  ESTADOS_FISCALES,
  FILTROS_AGRUPACION_DIA,
  MEDIOS_COBRO_CUADERNO,
  MEDIOS_COBRO_EFECTIVOS,
  MENSAJE_BLOQUEO_FACTURADO_ARCA,
  MENSAJE_BLOQUEO_FACTURA_PEDIDA,
  SUBTIPOS_AJUSTE_EFECTIVO,
  calcularTableroDia,
  construirResumenCierreDiario,
  esAjusteEfectivo,
  esCobroDigital,
  evaluarAgrupacionFacturaDia,
  filtrarVentasAgrupablesDia,
  mapearMedioCobroACondicionVenta
} from '../utils/cuadernoVentas.js';
import { descargarBlob, generarPdfMovimientosCaja } from '../utils/documentHelpers.js';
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
  cliente = null,
  planInfo = null,
  unidadActiva = null,
  movimientos = [],
  subTabInicial = 'caja',
  esModoAutomatico = false,
  onAgregarMovimiento,
  onAgregarAjusteEfectivo,
  onEditarMovimiento,
  onEliminarMovimiento,
  onCobrarFiado,
  onFacturarMovimiento,
  onFacturarAgrupados,
  onLiberarFacturaPedida,
  onAnularFacturaMovimiento = null,
  onIrANuevaFactura,
  onCerrarCajaDiaria,
  onNotificarAlertaEstudio,
  onAbrirUpgradePlan,
  onToast
}) {
  const planCfg = resolvePlanConfig({ ...(planInfo || {}), planInfo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo });
  const permiteAgruparDia = isFeatureEnabled(planCfg, 'habilitaAgruparVentasDia');
  const minPlanAgrupar = findMinPlanForFeature(planesComparativa, 'habilitaAgruparVentasDia');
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

  // Modal agrupar ventas del día en 1 Factura C (Consumidor Final)
  const [modalAgruparDiaAbierto, setModalAgruparDiaAbierto] = useState(false);
  const [filtroAgruparDia, setFiltroAgruparDia] = useState(FILTROS_AGRUPACION_DIA.TODAS);
  const [idsAgruparDia, setIdsAgruparDia] = useState([]);

  // Modal ajuste de efectivo (± cambio / retiro)
  const [modalAjusteAbierto, setModalAjusteAbierto] = useState(false);
  const [subtipoAjuste, setSubtipoAjuste] = useState(SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO);
  const [importeAjusteStr, setImporteAjusteStr] = useState('');
  const [detalleAjuste, setDetalleAjuste] = useState('');
  const [guardandoAjuste, setGuardandoAjuste] = useState(false);

  // Modales editar / eliminar movimiento
  const [movAEditar, setMovAEditar] = useState(null);
  const [editImporteStr, setEditImporteStr] = useState('');
  const [editDetalle, setEditDetalle] = useState('');
  const [editMedioCobro, setEditMedioCobro] = useState('Efectivo');
  const [editSubtipoAjuste, setEditSubtipoAjuste] = useState(SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO);
  const [guardandoEdit, setGuardandoEdit] = useState(false);
  const [movAEliminar, setMovAEliminar] = useState(null);

  const hoyISO = getHoyISO();
  const esComercio = (unidadActiva?.tipo || 'COMERCIO') === 'COMERCIO';

  const tablero = useMemo(
    () => calcularTableroDia(movimientos, hoyISO, unidadActiva?.id || ''),
    [movimientos, hoyISO, unidadActiva?.id]
  );

  // Movimientos del cuaderno sin facturar elegibles para agrupar (solo ventas, nunca ajustes de efectivo)
  const movimientosSinFacturar = useMemo(
    () =>
      (Array.isArray(movimientos) ? movimientos : []).filter((m) => {
        if (!m || typeof m !== 'object') return false;
        if (esAjusteEfectivo(m)) return false;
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
    if (!permiteAgruparDia) {
      onAbrirUpgradePlan?.({
        motivo: `Agrupar ventas del día en 1 Factura C está ${minPlanAgrupar.label.toLowerCase()}.`,
        recursoBloqueado: 'Agrupar ventas del día'
      });
      return;
    }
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

  const ventasAgrupablesHoyTodas = useMemo(
    () =>
      filtrarVentasAgrupablesDia(movimientos, {
        fechaISO: hoyISO,
        unidadId: unidadActiva?.id || '',
        filtro: FILTROS_AGRUPACION_DIA.TODAS
      }),
    [movimientos, hoyISO, unidadActiva?.id]
  );

  const ventasAgrupablesHoyFiltradas = useMemo(
    () =>
      filtrarVentasAgrupablesDia(movimientos, {
        fechaISO: hoyISO,
        unidadId: unidadActiva?.id || '',
        filtro: filtroAgruparDia
      }),
    [movimientos, hoyISO, unidadActiva?.id, filtroAgruparDia]
  );

  const seleccionadosAgruparDia = useMemo(() => {
    const idsSet = new Set(idsAgruparDia);
    return ventasAgrupablesHoyFiltradas.filter((m) => idsSet.has(m.id));
  }, [ventasAgrupablesHoyFiltradas, idsAgruparDia]);

  const evalAgrupacionDia = useMemo(
    () =>
      evaluarAgrupacionFacturaDia(seleccionadosAgruparDia, {
        fechaISO: hoyISO,
        filtro: filtroAgruparDia
      }),
    [seleccionadosAgruparDia, hoyISO, filtroAgruparDia]
  );

  useEffect(() => {
    if (!modalAgruparDiaAbierto && !modalCierreAbierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (modalAgruparDiaAbierto) setModalAgruparDiaAbierto(false);
        if (modalCierreAbierto && !cerrandoCaja) setModalCierreAbierto(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalAgruparDiaAbierto, modalCierreAbierto, cerrandoCaja]);

  const abrirModalAgruparDia = (filtroInicial = FILTROS_AGRUPACION_DIA.TODAS) => {
    if (!permiteAgruparDia) {
      onAbrirUpgradePlan?.({
        motivo: `Agrupar ventas del día en 1 Factura C está ${minPlanAgrupar.label.toLowerCase()}.`,
        recursoBloqueado: 'Agrupar ventas del día'
      });
      return;
    }
    const iniciales = filtrarVentasAgrupablesDia(movimientos, {
      fechaISO: hoyISO,
      unidadId: unidadActiva?.id || '',
      filtro: filtroInicial
    });
    setFiltroAgruparDia(filtroInicial);
    setIdsAgruparDia(iniciales.map((m) => m.id));
    setModalAgruparDiaAbierto(true);
  };

  const cambiarFiltroAgruparDia = (nuevoFiltro) => {
    const filtradas = filtrarVentasAgrupablesDia(movimientos, {
      fechaISO: hoyISO,
      unidadId: unidadActiva?.id || '',
      filtro: nuevoFiltro
    });
    setFiltroAgruparDia(nuevoFiltro);
    setIdsAgruparDia(filtradas.map((m) => m.id));
  };

  const toggleIdAgruparDia = (id) => {
    setIdsAgruparDia((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmarAgruparDia = () => {
    if (evalAgrupacionDia.cantidad === 0 || evalAgrupacionDia.superaTopeRG5866) return;
    onFacturarAgrupados?.(seleccionadosAgruparDia, {
      filtro: filtroAgruparDia,
      fechaISO: hoyISO,
      descripcion: evalAgrupacionDia.descripcion,
      condicionVenta: evalAgrupacionDia.condicionVenta,
      medioCobro: evalAgrupacionDia.medioCobro,
      items: evalAgrupacionDia.items,
      movimientosCajaOrigenIds: evalAgrupacionDia.ids
    });
    setModalAgruparDiaAbierto(false);
  };

  const handleConfirmarCierreCaja = async () => {
    setCerrandoCaja(true);
    try {
      await onCerrarCajaDiaria?.(resumenCierre);
      setModalCierreAbierto(false);
    } finally {
      setCerrandoCaja(false);
    }
  };

  const handleGuardarAjusteEfectivo = async (e) => {
    e.preventDefault();
    const imp = Math.abs(parseMontoSeguro(importeAjusteStr, 0));
    if (!(imp > 0)) {
      onToast?.('Ingresá un importe mayor a $ 0 para el ajuste.', 'error');
      return;
    }
    setGuardandoAjuste(true);
    try {
      await onAgregarAjusteEfectivo?.({
        subtipoAjuste,
        importe: imp,
        detalle: detalleAjuste.trim(),
        unidadId: unidadActiva?.id || 'U-1',
        unidadExplotacion: unidadActiva?.nombreComercial || 'Local / Comercio',
        tipoUnidad: unidadActiva?.tipo || 'COMERCIO',
        puntoVentaArca: unidadActiva?.puntoVentaArca || 1
      });
      setImporteAjusteStr('');
      setDetalleAjuste('');
      setModalAjusteAbierto(false);
    } finally {
      setGuardandoAjuste(false);
    }
  };

  const intentarAbrirEdicion = (mov) => {
    if (!mov) return;
    if (mov.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA) {
      onToast?.(MENSAJE_BLOQUEO_FACTURADO_ARCA, 'error');
      return;
    }
    if (mov.estadoFiscal === ESTADOS_FISCALES.FACTURA_PEDIDA) {
      onToast?.(MENSAJE_BLOQUEO_FACTURA_PEDIDA, 'error');
      return;
    }
    setMovAEditar(mov);
    setEditImporteStr(String(mov.importe || ''));
    setEditDetalle(mov.detalle || '');
    setEditMedioCobro(mov.medioCobro || 'Efectivo');
    setEditSubtipoAjuste(mov.subtipoAjuste || SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO);
  };

  const intentarConfirmarEliminacion = (mov) => {
    if (!mov) return;
    if (mov.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA) {
      onToast?.(MENSAJE_BLOQUEO_FACTURADO_ARCA, 'error');
      return;
    }
    if (mov.estadoFiscal === ESTADOS_FISCALES.FACTURA_PEDIDA) {
      onToast?.(MENSAJE_BLOQUEO_FACTURA_PEDIDA, 'error');
      return;
    }
    setMovAEliminar(mov);
  };

  const handleGuardarEdicion = async (e) => {
    e.preventDefault();
    if (!movAEditar) return;
    const imp = Math.abs(parseMontoSeguro(editImporteStr, 0));
    if (!(imp > 0)) {
      onToast?.('Ingresá un importe mayor a $ 0.', 'error');
      return;
    }
    if (!esAjusteEfectivo(movAEditar) && esComercio) {
      const checkPu = validarPrecioUnitarioComercio({
        tipoUnidad: 'COMERCIO',
        concepto: 'Productos',
        importe: imp
      });
      if (!checkPu.ok) {
        onToast?.(checkPu.mensaje, 'error');
        return;
      }
    }
    setGuardandoEdit(true);
    try {
      const cambios = esAjusteEfectivo(movAEditar)
        ? { importe: imp, detalle: editDetalle.trim(), subtipoAjuste: editSubtipoAjuste }
        : { importe: imp, detalle: editDetalle.trim(), medioCobro: editMedioCobro };
      const res = await onEditarMovimiento?.(movAEditar.id, cambios);
      if (res?.ok !== false) {
        setMovAEditar(null);
      }
    } finally {
      setGuardandoEdit(false);
    }
  };

  const handleEliminarDefinitivo = async () => {
    if (!movAEliminar) return;
    const res = await onEliminarMovimiento?.(movAEliminar.id);
    if (res?.ok !== false) {
      setSeleccionadosIds((prev) => prev.filter((x) => x !== movAEliminar.id));
      setMovAEliminar(null);
    }
  };

  const handleDescargarPdfCaja = () => {
    const blob = generarPdfMovimientosCaja({
      cliente,
      unidadActiva,
      fechaISO: hoyISO,
      tablero,
      movimientos: movimientosListaDia
    });
    const unidadSlug = String(unidadActiva?.nombreComercial || 'Comercio')
      .replace(/[^A-Za-z0-9_-]+/g, '_')
      .slice(0, 28);
    descargarBlob(blob, `Caja_Rapida_${unidadSlug}_${hoyISO}.pdf`);
    onToast?.('Reporte PDF de Caja Rápida descargado.');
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
            {(tablero.ingresosCambioHoy > 0 || tablero.retirosEfectivoHoy > 0) && (
              <span className="text-[9px] font-bold text-hueso/80 block truncate">
                +{Math.round(tablero.ingresosCambioHoy)} / -{Math.round(tablero.retirosEfectivoHoy)}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setSubtipoAjuste(SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO);
              setImporteAjusteStr('');
              setDetalleAjuste('');
              setModalAjusteAbierto(true);
            }}
            className="py-2 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5 border border-white/20 transition"
          >
            <Banknote className="w-3.5 h-3.5 text-hueso shrink-0" />
            <span>± Cambio / Retiro</span>
          </button>
          <button
            type="button"
            onClick={handleDescargarPdfCaja}
            className="py-2 px-2.5 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5 shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Descargar PDF</span>
          </button>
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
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
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl border-2 border-petroleo/30 bg-[#F8FAFC] focus:bg-white text-xl sm:text-2xl font-black text-petroleo text-right tabular-nums focus:outline-none focus:border-petroleo"
                />
              </div>

              {/* Teclado numérico táctil compacto */}
              <div className="grid grid-cols-3 gap-1.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'BACK'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTecla(t)}
                    className="py-2 sm:py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-petroleo font-black text-sm sm:text-base flex items-center justify-center transition"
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
              <div className="flex flex-wrap items-center gap-1.5">
                {onIrANuevaFactura && (
                  <button
                    type="button"
                    onClick={onIrANuevaFactura}
                    className="text-[11px] font-extrabold text-petroleo bg-petroleo-50 hover:bg-petroleo/15 border border-petroleo/25 px-2.5 py-1.5 rounded-xl inline-flex items-center gap-1 transition"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>Nueva factura</span>
                  </button>
                )}
                {ventasAgrupablesHoyTodas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => abrirModalAgruparDia(FILTROS_AGRUPACION_DIA.TODAS)}
                    className="text-[11px] font-extrabold text-white bg-ladrillo hover:bg-ladrillo-dark px-2.5 py-1.5 rounded-xl inline-flex items-center gap-1 shadow-sm transition"
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span>Agrupar del día en 1 Factura C</span>
                  </button>
                )}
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
                  const facturaPedida = mov.estadoFiscal === ESTADOS_FISCALES.FACTURA_PEDIDA;
                  const anulacionPedida = mov.estadoFiscal === ESTADOS_FISCALES.ANULACION_PEDIDA;
                  const anuladaNc = mov.estadoFiscal === ESTADOS_FISCALES.ANULADA_NC;
                  const bloqueadoPorFactura =
                    yaFacturado || facturaPedida || anulacionPedida || anuladaNc;
                  const esAjuste = esAjusteEfectivo(mov);
                  const esRetiro = mov.subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA;
                  const digital = !esAjuste && esCobroDigital(mov.medioCobro);
                  const elegido = seleccionadosSet.has(mov.id);

                  return (
                    <div
                      key={mov.id}
                      className={`p-3 rounded-2xl border transition space-y-2 ${
                        yaFacturado
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : facturaPedida
                            ? 'bg-amber-50/60 border-amber-300'
                            : esAjuste
                              ? esRetiro
                                ? 'bg-rose-50/50 border-rose-200'
                                : 'bg-sky-50/50 border-sky-200'
                              : digital
                                ? 'bg-amber-50/50 border-amber-300'
                                : 'bg-[#F8FAFC] border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {esAjuste ? (
                            esRetiro ? (
                              <ArrowUpCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                            ) : (
                              <ArrowDownCircle className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                            )
                          ) : yaFacturado ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                          ) : facturaPedida ? (
                            <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                          ) : (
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
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 truncate">
                              {mov.detalle}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {formatFechaAR(mov.fecha)} {mov.hora ? `· ${mov.hora}` : ''} · {mov.medioCobro}
                              {mov.presupuestoOrigenNumero ? ` · Presup. ${mov.presupuestoOrigenNumero}` : ''}
                            </p>
                          </div>
                        </div>

                        <strong
                          className={`text-sm font-black whitespace-nowrap tabular-nums shrink-0 ${
                            esAjuste
                              ? esRetiro
                                ? 'text-rose-700'
                                : 'text-sky-700'
                              : 'text-petroleo'
                          }`}
                        >
                          {esAjuste ? (esRetiro ? '- ' : '+ ') : ''}
                          {formatARS(mov.importe)}
                        </strong>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        {anuladaNc ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-red-100 text-red-900 border border-red-200 px-2.5 py-0.5 rounded-full">
                            Anulada (NC C){mov.ncNumero ? ` · ${mov.ncNumero}` : ''}
                          </span>
                        ) : anulacionPedida ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-950 border border-amber-300 px-2.5 py-0.5 rounded-full">
                            <Clock className="w-3 h-3" />
                            Anulación pedida
                          </span>
                        ) : yaFacturado ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            Facturada {mov.numeroComprobante ? `(${mov.numeroComprobante})` : ''}
                          </span>
                        ) : facturaPedida ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full">
                            <Clock className="w-3 h-3" />
                            Factura pedida (en proceso)
                          </span>
                        ) : esAjuste ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                              esRetiro
                                ? 'bg-rose-100 text-rose-800 border-rose-200'
                                : 'bg-sky-100 text-sky-800 border-sky-200'
                            }`}
                          >
                            {esRetiro
                              ? 'Retiro de efectivo (-) · Solo caja'
                              : 'Ingreso de cambio (+) · Solo caja'}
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

                        <div className="flex items-center gap-1.5 ml-auto">
                          <button
                            type="button"
                            onClick={() => intentarAbrirEdicion(mov)}
                            title={
                              yaFacturado
                                ? MENSAJE_BLOQUEO_FACTURADO_ARCA
                                : facturaPedida
                                  ? MENSAJE_BLOQUEO_FACTURA_PEDIDA
                                  : 'Editar movimiento'
                            }
                            aria-label="Editar movimiento"
                            className={`p-1.5 rounded-xl border transition ${
                              bloqueadoPorFactura
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                : 'bg-white border-slate-200 text-petroleo hover:bg-petroleo-50'
                            }`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => intentarConfirmarEliminacion(mov)}
                            title={
                              yaFacturado
                                ? MENSAJE_BLOQUEO_FACTURADO_ARCA
                                : facturaPedida
                                  ? MENSAJE_BLOQUEO_FACTURA_PEDIDA
                                  : 'Eliminar movimiento'
                            }
                            aria-label="Eliminar movimiento"
                            className={`p-1.5 rounded-xl border transition ${
                              bloqueadoPorFactura
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                : 'bg-white border-red-200 text-red-600 hover:bg-red-50'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          {yaFacturado && onAnularFacturaMovimiento && mov.numeroComprobante && (
                            <button
                              type="button"
                              onClick={() => onAnularFacturaMovimiento(mov)}
                              className="py-1.5 px-2.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 font-extrabold text-[10px] transition"
                            >
                              Anular
                            </button>
                          )}

                          {facturaPedida && onLiberarFacturaPedida && (
                            <button
                              type="button"
                              onClick={() => onLiberarFacturaPedida(mov.id)}
                              title="Si el pedido al Estudio fue cancelado o rechazado sin emitirse en ARCA, destrabá la venta para volver a facturarla"
                              className="py-1.5 px-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 font-extrabold text-[10px] transition"
                            >
                              Destrabar
                            </button>
                          )}

                          {!bloqueadoPorFactura && !esAjuste && (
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
                              <span>{esModoAutomatico ? 'Hacer factura' : 'Pedir factura'}</span>
                            </button>
                          )}
                        </div>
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
          </div>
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

      {/* MODAL AJUSTE DE EFECTIVO (± CAMBIO / RETIRO DE CAJA) */}
      {modalAjusteAbierto && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo">
              <h4 className="font-extrabold text-base">± Cambio / Retiro de Efectivo</h4>
              <button
                type="button"
                onClick={() => setModalAjusteAbierto(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleGuardarAjusteEfectivo} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSubtipoAjuste(SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO)}
                  className={`py-2.5 px-3 rounded-xl border-2 font-extrabold flex items-center justify-center gap-1.5 ${
                    subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <ArrowDownCircle className="w-4 h-4" />
                  <span>Ingreso cambio (+)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubtipoAjuste(SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA)}
                  className={`py-2.5 px-3 rounded-xl border-2 font-extrabold flex items-center justify-center gap-1.5 ${
                    subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <ArrowUpCircle className="w-4 h-4" />
                  <span>Retiro efectivo (-)</span>
                </button>
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">Importe ($)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={importeAjusteStr}
                  onChange={(e) => setImporteAjusteStr(e.target.value)}
                  placeholder="Ej: 15000"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 text-base font-black text-petroleo"
                />
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">Motivo / Detalle (opcional)</label>
                <input
                  type="text"
                  value={detalleAjuste}
                  onChange={(e) => setDetalleAjuste(e.target.value)}
                  placeholder={
                    subtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA
                      ? 'Ej: Pago proveedor en efectivo / Retiro personal'
                      : 'Ej: Saldo inicial de caja / Cambio en billetes chicos'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <p className="text-[11px] font-semibold text-slate-600 bg-hueso/70 border border-hueso-border rounded-xl p-2.5">
                Solo ajusta <strong>Efectivo en Caja</strong>. No suma a Vendido Hoy ni al tope anual del Monotributo.
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalAjusteAbierto(false)}
                  className="py-3 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoAjuste}
                  className="py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-black"
                >
                  {guardandoAjuste ? 'Guardando...' : 'Guardar Ajuste'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR MOVIMIENTO */}
      {movAEditar && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-base">Editar movimiento</h4>
              <button
                type="button"
                onClick={() => setMovAEditar(null)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleGuardarEdicion} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-extrabold text-slate-700 mb-1">Importe ($)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={editImporteStr}
                  onChange={(e) => setEditImporteStr(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 text-base font-black text-petroleo"
                />
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">Detalle</label>
                <input
                  type="text"
                  value={editDetalle}
                  onChange={(e) => setEditDetalle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              {esAjusteEfectivo(movAEditar) ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditSubtipoAjuste(SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO)}
                    className={`py-2 px-2.5 rounded-xl border-2 font-extrabold ${
                      editSubtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    Ingreso cambio (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditSubtipoAjuste(SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA)}
                    className={`py-2 px-2.5 rounded-xl border-2 font-extrabold ${
                      editSubtipoAjuste === SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    Retiro efectivo (-)
                  </button>
                </div>
              ) : (
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">Medio de cobro</label>
                  <select
                    value={editMedioCobro}
                    onChange={(e) => setEditMedioCobro(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold"
                  >
                    {MEDIOS_COBRO_CUADERNO.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setMovAEditar(null)}
                  className="py-3 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoEdit}
                  className="py-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black"
                >
                  {guardandoEdit ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR ELIMINACIÓN */}
      {movAEliminar && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-sm rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-red-600 text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-base">Eliminar movimiento</h4>
              <button
                type="button"
                onClick={() => setMovAEliminar(null)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700 font-semibold">
                ¿Seguro que querés eliminar <strong>{movAEliminar.detalle}</strong> ({formatARS(movAEliminar.importe)}) de Caja Rápida y de tu planilla personal?
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMovAEliminar(null)}
                  className="py-3 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleEliminarDefinitivo}
                  className="py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black"
                >
                  Sí, eliminar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CIERRE DIARIO CONSOLIDADO */}
      {modalCierreAbierto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !cerrandoCaja && setModalCierreAbierto(false)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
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

              {resumenCierre.totalAnotadoSinFacturar > 0 && ventasAgrupablesHoyTodas.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setModalCierreAbierto(false);
                    abrirModalAgruparDia(FILTROS_AGRUPACION_DIA.TODAS);
                  }}
                  className="w-full py-2.5 px-3 rounded-2xl bg-hueso hover:bg-hueso-border/60 border border-hueso-border text-petroleo font-black text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <Layers className="w-4 h-4 text-ladrillo shrink-0" />
                  <span>Agrupar del día en 1 Factura C</span>
                </button>
              )}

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

      {/* MODAL AGRUPAR VENTAS DEL DÍA EN 1 FACTURA C (CONSUMIDOR FINAL) */}
      {modalAgruparDiaAbierto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalAgruparDiaAbierto(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Agrupar ventas del día en 1 Factura C"
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo shrink-0">
              <div className="min-w-0">
                <h4 className="font-extrabold text-base leading-tight">
                  Agrupar ventas del día en 1 Factura C
                </h4>
                <p className="text-[11px] text-petroleo-100 mt-0.5">
                  Consumidor Final · {formatFechaAR(hoyISO)} · {unidadActiva?.nombreComercial || 'Local / Comercio'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalAgruparDiaAbierto(false)}
                aria-label="Cerrar agrupación del día"
                className="p-1.5 rounded-lg hover:bg-white/15 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
              {/* 3 chips de filtro rápido */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: FILTROS_AGRUPACION_DIA.TODAS, label: 'Todas sin facturar' },
                  { id: FILTROS_AGRUPACION_DIA.EFECTIVO, label: 'Solo Efectivo' },
                  {
                    id: FILTROS_AGRUPACION_DIA.DIGITAL,
                    label: 'Solo Digital (Transferencia / MP / Tarjeta)',
                    recomendado: true
                  }
                ].map((chip) => {
                  const activo = filtroAgruparDia === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => cambiarFiltroAgruparDia(chip.id)}
                      className={`px-3 py-2 rounded-xl border-2 text-[11px] font-extrabold inline-flex items-center gap-1.5 transition ${
                        activo
                          ? 'bg-petroleo text-white border-petroleo shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-petroleo/40'
                      }`}
                    >
                      <span>{chip.label}</span>
                      {chip.recomendado && (
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                            activo ? 'bg-ladrillo text-white' : 'bg-hueso text-petroleo border border-hueso-border'
                          }`}
                        >
                          Recomendado
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Lista con checkboxes individuales */}
              {ventasAgrupablesHoyFiltradas.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center text-slate-500 font-semibold">
                  No hay ventas cobradas sin facturar hoy para este filtro.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {ventasAgrupablesHoyFiltradas.map((mov) => {
                    const marcado = idsAgruparDia.includes(mov.id);
                    return (
                      <label
                        key={mov.id}
                        className={`p-3 rounded-2xl border-2 flex items-center justify-between gap-2.5 cursor-pointer transition ${
                          marcado
                            ? 'bg-petroleo-50/70 border-petroleo/40'
                            : 'bg-[#F8FAFC] border-slate-200 opacity-70'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() => toggleIdAgruparDia(mov.id)}
                            className="w-4 h-4 rounded accent-[#0F4C5C] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 truncate">{mov.detalle}</p>
                            <p className="text-[10px] font-semibold text-slate-500">
                              {mov.hora ? `${mov.hora} · ` : ''}
                              {mov.medioCobro}
                            </p>
                          </div>
                        </div>
                        <strong className="font-black text-petroleo tabular-nums shrink-0">
                          {formatARS(mov.importe)}
                        </strong>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* Total agrupado */}
              <div className="rounded-2xl bg-hueso/80 border border-hueso-border p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-petroleo block">
                    Total agrupado ({evalAgrupacionDia.cantidad}{' '}
                    {evalAgrupacionDia.cantidad === 1 ? 'venta' : 'ventas'})
                  </span>
                  <span className="text-[11px] font-bold text-slate-600">
                    {evalAgrupacionDia.descripcion}
                  </span>
                </div>
                <strong className="text-lg font-black text-ladrillo tabular-nums shrink-0">
                  {formatARS(evalAgrupacionDia.total)}
                </strong>
              </div>

              {/* Nota de resguardo profesional ARCA */}
              <p className="text-[11px] font-semibold text-petroleo bg-petroleo-50/70 border border-petroleo/20 rounded-xl p-2.5 leading-snug">
                Solo para ventas a Consumidor Final que no pidieron factura individual. Si un cliente pidió factura con CUIT/DNI, facturala aparte.
              </p>

              {/* Bloqueo tope RG 5866 */}
              {evalAgrupacionDia.superaTopeRG5866 && (
                <div className="p-3 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{evalAgrupacionDia.mensajeTopeRG5866}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setModalAgruparDiaAbierto(false)}
                  className="py-3 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={evalAgrupacionDia.cantidad === 0 || evalAgrupacionDia.superaTopeRG5866}
                  onClick={handleConfirmarAgruparDia}
                  className="py-3 px-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-50 text-white font-black shadow-md transition"
                >
                  Ir a Factura C con este total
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
