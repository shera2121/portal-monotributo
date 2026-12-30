import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  FileCheck2,
  Link2,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlink,
  XCircle
} from 'lucide-react';
import {
  disconnectMp,
  fetchMpPayments,
  getMpStatus,
  startMpOAuth,
  updateMpPaymentState
} from '../services/api.js';
import {
  compartirComprobantePorWhatsApp,
  descargarPdfComprobanteDesdeVenta
} from '../utils/facturaPdfActions.js';
import { formatARS } from '../utils/fiscalCalculations.js';
import {
  MP_ML_WARNING_LABEL,
  filtrarCobrosMpSeleccionablesRapido,
  formatearFechaHoraMp,
  resolverFacturaDeCobroMp,
  yaExisteCobroMpEnMovimientos
} from '../utils/mercadoPagoBridge.js';
import ComprobanteActionMenu from './ComprobanteActionMenu.jsx';
import ComprobantePreviewModal from './ComprobantePreviewModal.jsx';

export default function MercadoPagoCajaCard({
  cliente = null,
  sesionPin = '',
  unidadActiva = null,
  movimientos = [],
  ventas = [],
  permiteDisenoFactura = false,
  refreshNonce = 0,
  isDemo = false,
  queuedMpPaymentIds = [],
  onFacturarCobroMp,
  onFacturarCobrosMpAgrupados = null,
  onPasarCobroMpACaja,
  onDuplicarFactura = null,
  onAnularFacturaMp = null,
  onToast
}) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [conectando, setConectando] = useState(false);
  const [desconectando, setDesconectando] = useState(false);
  const [confirmarDesconectar, setConfirmarDesconectar] = useState(false);
  const [status, setStatus] = useState({ connected: false, sandbox: false });
  const [payments, setPayments] = useState([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState('PENDIENTE');
  const [procesandoId, setProcesandoId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [visorModal, setVisorModal] = useState(null); // { comprobante, notaCredito, resuelto }
  const [seleccionadosIds, setSeleccionadosIds] = useState([]);
  const [confirmandoYaFacturadoId, setConfirmandoYaFacturadoId] = useState('');
  const [refYaFacturadoInput, setRefYaFacturadoInput] = useState('');

  const cuit = cliente?.CUIT || '';

  const cargarCobros = useCallback(
    async ({ refresh = false } = {}) => {
      if (!cuit) return;
      setLoadingPayments(true);
      setErrorMsg('');
      try {
        const res = await fetchMpPayments({
          cuit,
          pin: sesionPin,
          refresh,
          days: 7,
          isDemo
        });
        if (!res.ok) {
          setErrorMsg(res.error || 'No se pudieron traer los cobros de Mercado Pago.');
          return;
        }
        setPayments(Array.isArray(res.payments) ? res.payments : []);
      } catch (err) {
        setErrorMsg(err?.message || 'Error leyendo cobros de Mercado Pago.');
      } finally {
        setLoadingPayments(false);
      }
    },
    [cuit, sesionPin, isDemo]
  );

  const cargarEstado = useCallback(async () => {
    if (!cuit) {
      setStatusLoading(false);
      return;
    }
    setStatusLoading(true);
    setErrorMsg('');
    try {
      const res = await getMpStatus({ cuit, pin: sesionPin, isDemo });
      if (res.ok && res.connected) {
        setStatus({
          connected: true,
          sandbox: Boolean(res.sandbox),
          mpUserId: res.mpUserId || null
        });
        await cargarCobros({ refresh: false });
      } else {
        setStatus({ connected: false, sandbox: Boolean(res.sandbox) });
        setPayments([]);
      }
    } catch {
      setStatus({ connected: false, sandbox: false });
    } finally {
      setStatusLoading(false);
    }
  }, [cuit, sesionPin, isDemo, cargarCobros]);

  useEffect(() => {
    cargarEstado();
  }, [cargarEstado, refreshNonce]);

  const handleConectar = async () => {
    if (!cuit || conectando) return;
    setConectando(true);
    setErrorMsg('');
    try {
      const res = await startMpOAuth({
        cuit,
        pin: sesionPin,
        unidadId: unidadActiva?.id || '',
        isDemo
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo iniciar la conexión con Mercado Pago.');
        return;
      }
      if (res.demo || res.simulated) {
        onToast?.('Modo Demo: Mercado Pago conectado con cobros de ejemplo.', 'exito');
        await cargarEstado();
        return;
      }
      if (res.authUrl && typeof window !== 'undefined') {
        window.location.assign(res.authUrl);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo conectar Mercado Pago.');
    } finally {
      setConectando(false);
    }
  };

  const handleDesconectar = async () => {
    if (!cuit || desconectando) return;
    setDesconectando(true);
    setErrorMsg('');
    try {
      const res = await disconnectMp({ cuit, pin: sesionPin, isDemo });
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo desconectar Mercado Pago.');
        return;
      }
      setStatus({ connected: false, sandbox: status.sandbox });
      setPayments([]);
      setConfirmarDesconectar(false);
      onToast?.('Mercado Pago desconectado.');
    } catch (err) {
      setErrorMsg(err?.message || 'Error al desconectar Mercado Pago.');
    } finally {
      setDesconectando(false);
    }
  };

  const handleDescartar = async (cobro) => {
    if (!cobro?.id || procesandoId) return;
    setProcesandoId(cobro.id);
    setErrorMsg('');
    try {
      const res = await updateMpPaymentState({
        cuit,
        pin: sesionPin,
        paymentId: cobro.id,
        state: 'DESCARTADO',
        motivo: 'No es venta / transferencia personal',
        isDemo
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo descartar el cobro.');
        return;
      }
      setPayments((prev) =>
        prev.map((p) => (p.id === cobro.id ? { ...p, estado: 'DESCARTADO' } : p))
      );
      onToast?.('Cobro marcado como "No es venta".');
    } finally {
      setProcesandoId('');
    }
  };

  const handleDevolverAPendientes = async (cobro, resuelto) => {
    if (!cobro?.id || !resuelto?.puedeDevolverAPendientes || procesandoId) return;
    setProcesandoId(cobro.id);
    setErrorMsg('');
    try {
      const res = await updateMpPaymentState({
        cuit,
        pin: sesionPin,
        paymentId: cobro.id,
        action: 'REOPEN_TO_PENDING',
        isDemo
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo devolver el cobro a pendientes.');
        return;
      }
      const nextHistory = Array.isArray(res.paymentState?.previousInvoices)
        ? res.paymentState.previousInvoices
        : [
            ...(resuelto.previousInvoices || []),
            {
              invoice: resuelto.factura || {},
              creditNote: resuelto.notaCredito,
              reopenedAt: new Date().toISOString()
            }
          ];
      setPayments((prev) =>
        prev.map((p) =>
          p.id === cobro.id
            ? {
                ...p,
                estado: 'PENDIENTE',
                cae: '',
                cbteNro: '',
                requestId: '',
                invoice: null,
                creditNote: null,
                previousInvoices: nextHistory
              }
            : p
        )
      );
      setFiltroEstado('PENDIENTE');
      onToast?.('Cobro devuelto a Pendientes. Ya podés volver a facturarlo.', 'exito');
    } finally {
      setProcesandoId('');
    }
  };

  const handleDescargarComprobante = async (cobroId, item) => {
    if (!item) return;
    setProcesandoId(cobroId);
    setErrorMsg('');
    try {
      const { filename } = await descargarPdfComprobanteDesdeVenta({
        item,
        cliente,
        permiteDisenoFactura
      });
      onToast?.(`PDF descargado: ${filename}`);
    } catch (err) {
      const msg = err?.message || 'No se pudo generar el PDF del comprobante.';
      setErrorMsg(msg);
      onToast?.(msg, 'error');
    } finally {
      setProcesandoId('');
    }
  };

  const handleCompartirComprobante = async (cobroId, item) => {
    if (!item) return;
    setProcesandoId(cobroId);
    setErrorMsg('');
    try {
      const res = await compartirComprobantePorWhatsApp({
        item,
        cliente,
        permiteDisenoFactura
      });
      if (res?.shared) {
        onToast?.(
          res.method === 'whatsapp-url'
            ? 'Abriendo WhatsApp con el resumen del comprobante.'
            : 'Comprobante listo para compartir.'
        );
      }
    } catch (err) {
      const msg = err?.message || 'No se pudo compartir el comprobante.';
      setErrorMsg(msg);
      onToast?.(msg, 'error');
    } finally {
      setProcesandoId('');
    }
  };

  const construirObjetoNcDesdeResuelto = (resuelto, cobro) => {
    const nc = resuelto?.notaCredito;
    if (!nc) return null;
    const fac = resuelto?.factura;
    return {
      id: `MP-NC-${cobro.id}`,
      tipoComprobante: 'Nota de Crédito C',
      cbteTipo: 13,
      puntoVenta: nc.ptoVta || fac?.puntoVenta || 1,
      ptoVta: nc.ptoVta || fac?.puntoVenta || 1,
      numeroComprobante: nc.cbteNro || 'Emitida',
      cbteNro: nc.cbteNro || 'Emitida',
      facturaAsociada: nc.facturaAsociada || fac?.numeroComprobante || '',
      cae: nc.cae || '',
      vtoCae: nc.caeVto || '',
      caeVto: nc.caeVto || '',
      fecha: nc.fecha || fac?.fecha || '',
      importe: Number(nc.importe) || Number(fac?.importe) || Number(cobro.montoFacturable) || 0,
      receptorNombre: fac?.receptorNombre || 'Consumidor Final',
      receptorDocumento: fac?.receptorDocumento || '',
      docTipo: fac?.docTipo ?? 99,
      docNro: fac?.docNro ?? 0,
      unidadExplotacion: fac?.unidadExplotacion || '',
      descripcion: nc.motivo
        ? `Anula Factura C ${nc.facturaAsociada || fac?.numeroComprobante || ''} - ${nc.motivo}`
        : `Anula Factura C ${nc.facturaAsociada || fac?.numeroComprobante || ''}`,
      motivo: nc.motivo || ''
    };
  };

  const queuedSet = useMemo(
    () =>
      new Set(
        (Array.isArray(queuedMpPaymentIds) ? queuedMpPaymentIds : [])
          .map((x) => String(x || '').trim())
          .filter(Boolean)
      ),
    [queuedMpPaymentIds]
  );

  const cobrosSeleccionables = useMemo(
    () =>
      filtrarCobrosMpSeleccionablesRapido(payments, {
        queuedPaymentIds: Array.from(queuedSet)
      }),
    [payments, queuedSet]
  );

  const idsSeleccionablesSet = useMemo(
    () => new Set(cobrosSeleccionables.map((c) => c.id)),
    [cobrosSeleccionables]
  );

  useEffect(() => {
    setSeleccionadosIds((prev) => {
      const next = prev.filter((id) => idsSeleccionablesSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [idsSeleccionablesSet]);

  const cobrosSeleccionados = useMemo(
    () => cobrosSeleccionables.filter((c) => seleccionadosIds.includes(c.id)),
    [cobrosSeleccionables, seleccionadosIds]
  );

  const totalesSeleccion = useMemo(() => {
    const bruto =
      Math.round(
        cobrosSeleccionados.reduce((acc, c) => acc + (Number(c.montoFacturable) || 0), 0) * 100
      ) / 100;
    const neto =
      Math.round(
        cobrosSeleccionados.reduce((acc, c) => acc + (Number(c.montoNetoAcreditado) || 0), 0) * 100
      ) / 100;
    return { bruto, neto, difiere: Math.abs(bruto - neto) >= 0.01 };
  }, [cobrosSeleccionados]);

  const todosSeleccionados =
    cobrosSeleccionables.length >= 2 &&
    cobrosSeleccionados.length === cobrosSeleccionables.length;

  const toggleSeleccion = (id) => {
    if (!idsSeleccionablesSet.has(id)) return;
    setSeleccionadosIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSeleccionarTodos = () => {
    if (todosSeleccionados) {
      setSeleccionadosIds([]);
    } else {
      setSeleccionadosIds(cobrosSeleccionables.map((c) => c.id));
    }
  };

  const handleConfirmarYaFacturado = async (cobro) => {
    if (!cobro?.id || procesandoId) return;
    setProcesandoId(cobro.id);
    setErrorMsg('');
    const refLimpia = String(refYaFacturadoInput || '').trim().slice(0, 80);
    try {
      const res = await updateMpPaymentState({
        cuit,
        pin: sesionPin,
        paymentId: cobro.id,
        state: 'YA_FACTURADO',
        referenciaComprobante: refLimpia,
        isDemo
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo marcar el cobro como Ya facturado.');
        return;
      }
      setPayments((prev) =>
        prev.map((p) =>
          p.id === cobro.id
            ? {
                ...p,
                estado: 'YA_FACTURADO',
                referenciaComprobante: refLimpia,
                marcadoYaFacturadoEn:
                  res.paymentState?.marcadoYaFacturadoEn || new Date().toISOString()
              }
            : p
        )
      );
      setSeleccionadosIds((prev) => prev.filter((id) => id !== cobro.id));
      setConfirmandoYaFacturadoId('');
      setRefYaFacturadoInput('');
      onToast?.('Cobro marcado como "Ya facturado" (no suma a ventas nuevas).');
    } finally {
      setProcesandoId('');
    }
  };

  const handleVolverAPendientesDesdeYaFacturado = async (cobro) => {
    if (!cobro?.id || procesandoId) return;
    setProcesandoId(cobro.id);
    setErrorMsg('');
    try {
      const res = await updateMpPaymentState({
        cuit,
        pin: sesionPin,
        paymentId: cobro.id,
        state: 'PENDIENTE',
        isDemo
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo devolver el cobro a pendientes.');
        return;
      }
      setPayments((prev) =>
        prev.map((p) =>
          p.id === cobro.id
            ? {
                ...p,
                estado: 'PENDIENTE',
                referenciaComprobante: '',
                marcadoYaFacturadoEn: ''
              }
            : p
        )
      );
      setFiltroEstado('PENDIENTE');
      onToast?.('Cobro devuelto a Pendientes.');
    } finally {
      setProcesandoId('');
    }
  };

  const contadores = useMemo(() => {
    let pendientes = 0;
    let totalPendienteFacturable = 0;
    let facturados = 0;
    let yaFacturados = 0;
    let descartados = 0;
    for (const p of payments) {
      if (p.estado === 'FACTURADO') facturados += 1;
      else if (p.estado === 'YA_FACTURADO') yaFacturados += 1;
      else if (p.estado === 'DESCARTADO') descartados += 1;
      else {
        pendientes += 1;
        totalPendienteFacturable += Number(p.montoFacturable) || 0;
      }
    }
    return {
      pendientes,
      totalPendienteFacturable: Math.round(totalPendienteFacturable * 100) / 100,
      facturados,
      yaFacturados,
      descartados
    };
  }, [payments]);

  const cobrosVisibles = useMemo(
    () => payments.filter((p) => p.estado === filtroEstado),
    [payments, filtroEstado]
  );

  return (
    <section className="bg-white dark:bg-night-card rounded-2xl shadow-sm border border-slate-200/80 dark:border-white/10 p-4 space-y-3.5 transition-colors">
      {/* Cabecera compacta de conexión */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-black text-petroleo dark:text-hueso flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-ladrillo shrink-0" />
              <span>Mercado Pago</span>
            </h4>
            {status.connected && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-400/30 px-2.5 py-0.5 rounded-full">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>Mercado Pago conectado</span>
              </span>
            )}
          </div>
          {!status.connected && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Solo lectura de tus cobros. Nada se factura sin tu confirmación.</span>
            </p>
          )}
        </div>

        {statusLoading ? (
          <div className="h-9 w-28 rounded-xl bg-slate-200 dark:bg-white/10 animate-pulse" aria-label="Verificando conexión" />
        ) : !status.connected ? (
          <button
            type="button"
            disabled={conectando}
            onClick={handleConectar}
            className="min-h-[44px] py-2 px-4 rounded-xl bg-petroleo hover:bg-petroleo-dark dark:bg-[#176b80] disabled:opacity-60 text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>{conectando ? 'Conectando...' : 'Conectar Mercado Pago'}</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loadingPayments}
              onClick={() => cargarCobros({ refresh: true })}
              className="min-h-[40px] py-2 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark dark:bg-[#176b80] disabled:opacity-60 text-white font-extrabold text-[11px] inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${loadingPayments ? 'animate-spin' : ''}`}
              />
              <span>{loadingPayments ? 'Actualizando...' : 'Traer cobros'}</span>
            </button>

            {!confirmarDesconectar ? (
              <button
                type="button"
                onClick={() => setConfirmarDesconectar(true)}
                className="min-h-[40px] py-2 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-night-elevated hover:bg-red-50 dark:hover:bg-red-500/10 hover:border-red-200 text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 font-bold text-[11px] inline-flex items-center gap-1 transition"
                title="Desconectar Mercado Pago"
              >
                <Unlink className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Desconectar</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={desconectando}
                  onClick={handleDesconectar}
                  className="min-h-[40px] py-1.5 px-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-[11px]"
                >
                  {desconectando ? '...' : 'Confirmar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmarDesconectar(false)}
                  className="min-h-[40px] py-1.5 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-night-elevated text-slate-600 dark:text-slate-300 font-bold text-[11px]"
                >
                  No
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-[11px] font-bold text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Bandeja de revisión solo cuando la cuenta está conectada */}
      {status.connected && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-white/10 space-y-3">
          {/* 2 KPI Cards compactas */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#F8FAFC] dark:bg-night-elevated border border-slate-200/80 dark:border-white/10 p-3">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Pendientes
              </span>
              <strong className="text-xl font-black text-petroleo dark:text-hueso tabular-nums mt-0.5 block">
                {contadores.pendientes}
              </strong>
            </div>
            <div className="rounded-2xl bg-[#F8FAFC] dark:bg-night-elevated border border-slate-200/80 dark:border-white/10 p-3">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Total a facturar
              </span>
              <strong className="text-lg font-black text-ladrillo tabular-nums mt-0.5 block truncate">
                {formatARS(contadores.totalPendienteFacturable)}
              </strong>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-black text-petroleo dark:text-hueso">
                Cobros de Mercado Pago por revisar
              </p>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[
                { id: 'PENDIENTE', label: `Pendientes (${contadores.pendientes})` },
                { id: 'FACTURADO', label: `Facturados (${contadores.facturados})` },
                { id: 'YA_FACTURADO', label: `Ya facturado (${contadores.yaFacturados})` },
                { id: 'DESCARTADO', label: `No es venta (${contadores.descartados})` }
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltroEstado(f.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-full text-[11px] font-extrabold border transition shrink-0 tabular-nums ${
                    filtroEstado === f.id
                      ? 'bg-petroleo dark:bg-[#176b80] text-white border-petroleo dark:border-[#176b80] shadow-sm'
                      : 'bg-slate-50 dark:bg-night-elevated text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-petroleo/30'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filtroEstado === 'PENDIENTE' && cobrosSeleccionables.length >= 2 && (
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {cobrosSeleccionables.length} cobros elegibles para agrupar
              </span>
              <button
                type="button"
                onClick={toggleSeleccionarTodos}
                className="min-h-[36px] px-2 text-[11px] font-extrabold text-[#0F4C5C] dark:text-hueso hover:text-[#E36414] underline"
              >
                {todosSeleccionados ? 'Quitar selección' : 'Seleccionar todos'}
              </button>
            </div>
          )}

          {loadingPayments && payments.length === 0 ? (
            <div className="space-y-2.5" aria-busy="true" aria-label="Cargando cobros de Mercado Pago">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-night-elevated space-y-2 animate-pulse"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="h-4 w-36 rounded-lg bg-slate-200 dark:bg-white/10" />
                    <div className="h-5 w-20 rounded-lg bg-slate-200 dark:bg-white/10" />
                  </div>
                  <div className="h-3.5 w-48 rounded bg-slate-200/80 dark:bg-white/5" />
                </div>
              ))}
            </div>
          ) : cobrosVisibles.length === 0 ? (
            <div className="text-center py-6 px-4 bg-[#F8FAFC] dark:bg-night-elevated rounded-2xl border border-slate-200/70 dark:border-white/10 space-y-2">
              <Receipt className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {filtroEstado === 'PENDIENTE'
                  ? 'No hay cobros pendientes de revisar.'
                  : filtroEstado === 'FACTURADO'
                    ? 'Todavía no marcaste cobros como facturados desde la app.'
                    : filtroEstado === 'YA_FACTURADO'
                      ? 'No tenés cobros marcados como "Ya facturado".'
                      : 'No hay cobros marcados como "No es venta".'}
              </p>
              {filtroEstado === 'PENDIENTE' && (
                <button
                  type="button"
                  disabled={loadingPayments}
                  onClick={() => cargarCobros({ refresh: true })}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-petroleo dark:bg-[#176b80] text-white text-[11px] font-extrabold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingPayments ? 'animate-spin' : ''}`} />
                  <span>Traer cobros</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {cobrosVisibles.map((cobro) => {
                const difiereNeto =
                  Math.abs((cobro.montoFacturable || 0) - (cobro.montoNetoAcreditado || 0)) >= 0.01;
                const yaEnCaja = yaExisteCobroMpEnMovimientos(movimientos, cobro.id, {
                  cuit,
                  isDemo
                });
                const enColaArca = queuedSet.has(cobro.id);
                const esSeleccionable = idsSeleccionablesSet.has(cobro.id);
                const estaSeleccionado = seleccionadosIds.includes(cobro.id);
                const ocupado = procesandoId === cobro.id;
                const resuelto = resolverFacturaDeCobroMp(cobro, ventas, cuit);
                const ncObj = construirObjetoNcDesdeResuelto(resuelto, cobro);
                const abriendoConfirmYaFacturado = confirmandoYaFacturadoId === cobro.id;

                return (
                  <div
                    key={cobro.id}
                    className={`p-3 rounded-2xl border space-y-2.5 transition ${
                      cobro.origenMercadoLibre
                        ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-400/35'
                        : cobro.estado === 'FACTURADO'
                          ? resuelto.yaAnulada
                            ? 'bg-red-50/40 dark:bg-red-500/10 border-red-200 dark:border-red-500/30'
                            : 'bg-emerald-50/50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-400/30'
                          : cobro.estado === 'YA_FACTURADO'
                            ? 'bg-petroleo-50/60 dark:bg-white/5 border-[#0F4C5C]/25 dark:border-white/15'
                            : enColaArca
                              ? 'bg-[#FBF8CC]/55 dark:bg-amber-500/10 border-[#E36414]/40'
                              : estaSeleccionado
                                ? 'bg-[#FBF8CC]/45 dark:bg-[#2A2410] border-[#E36414] shadow-sm'
                                : 'bg-[#F8FAFC] dark:bg-night-elevated border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        {cobro.estado === 'PENDIENTE' && esSeleccionable && (
                          <label className="min-w-[44px] min-h-[44px] -m-2 flex items-center justify-center shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={estaSeleccionado}
                              onChange={() => toggleSeleccion(cobro.id)}
                              aria-label={`Seleccionar cobro ${cobro.descripcion}`}
                              className="w-5 h-5 rounded accent-[#E36414] cursor-pointer"
                            />
                          </label>
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-extrabold bg-white dark:bg-night-card border border-slate-200 dark:border-white/15 text-petroleo dark:text-hueso px-2 py-0.5 rounded-full">
                              {cobro.metodoLegible}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatearFechaHoraMp(cobro.dateApproved || cobro.dateCreated)}
                            </span>
                            {enColaArca && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 dark:bg-amber-500/20 text-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-400/30 px-2 py-0.5 rounded-full">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>En cola ARCA</span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                            {cobro.descripcion}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <strong className="text-sm font-black text-petroleo dark:text-hueso tabular-nums block">
                          {formatARS(cobro.montoFacturable)}
                        </strong>
                        {difiereNeto && (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums block">
                            Neto: {formatARS(cobro.montoNetoAcreditado)}
                          </span>
                        )}
                      </div>
                    </div>

                    {cobro.origenMercadoLibre && (
                      <div className="flex items-start gap-1.5 p-2 rounded-xl bg-amber-100/90 border border-amber-300 text-[10px] font-bold text-amber-950">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          {cobro.etiquetaOrigen || MP_ML_WARNING_LABEL}. Excluido por defecto para
                          evitar doble facturación.
                        </span>
                      </div>
                    )}

                    {cobro.estado === 'FACTURADO' && (
                      <div className="space-y-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                              resuelto.yaAnulada
                                ? 'bg-red-100 text-red-800 border-red-200'
                                : resuelto.anulacionPedida
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {resuelto.yaAnulada ? (
                              <>
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>
                                  Anulada · NC C {resuelto.notaCredito?.cbteNro || 'Emitida'}
                                </span>
                              </>
                            ) : resuelto.anulacionPedida ? (
                              <>
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>Anulación pedida (en proceso)</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>
                                  Facturado
                                  {resuelto.factura?.numeroComprobante
                                    ? ` · ${resuelto.factura.numeroComprobante}`
                                    : cobro.cbteNro
                                      ? ` · ${cobro.cbteNro}`
                                      : ''}
                                </span>
                              </>
                            )}
                          </span>
                          {!resuelto.yaAnulada && (resuelto.factura?.cae || cobro.cae) && (
                            <span className="text-[10px] font-mono text-emerald-800 font-semibold">
                              CAE {resuelto.factura?.cae || cobro.cae}
                            </span>
                          )}
                          {resuelto.esAgrupada && (
                            <span className="text-[10px] font-extrabold bg-[#FBF8CC] text-[#0F4C5C] border border-[#E36414]/30 px-2 py-0.5 rounded-full">
                              Agrupada ({resuelto.factura?._mpPaymentIds?.length} cobros)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <ComprobanteActionMenu
                            comprobante={resuelto.factura}
                            puedeVer={Boolean(resuelto.puedeVer)}
                            puedeDescargarPdf={Boolean(resuelto.puedeDescargarPdf)}
                            puedeCompartir={Boolean(resuelto.puedeCompartir)}
                            puedeAnular={Boolean(resuelto.puedeAnular && onAnularFacturaMp)}
                            motivoNoAnular={resuelto.motivoNoAnular || ''}
                            estaAnulada={Boolean(resuelto.yaAnulada)}
                            anulacionPedida={Boolean(resuelto.anulacionPedida)}
                            ncNumero={resuelto.notaCredito?.cbteNro || ''}
                            notaCredito={resuelto.notaCredito || null}
                            ocupado={ocupado}
                            compact
                            onVer={() =>
                              setVisorModal({
                                cobroId: cobro.id,
                                comprobante: {
                                  ...(resuelto.factura || {}),
                                  descripcion:
                                    resuelto.factura?.descripcion ||
                                    cobro.descripcion ||
                                    'Cobro Mercado Pago',
                                  concepto:
                                    resuelto.factura?.concepto ||
                                    resuelto.factura?.descripcion ||
                                    cobro.descripcion ||
                                    'Servicios'
                                },
                                notaCredito: resuelto.notaCredito,
                                resuelto
                              })
                            }
                            onTicketTermico={() =>
                              setVisorModal({
                                cobroId: cobro.id,
                                formatoInicial: 'TICKET_80',
                                comprobante: {
                                  ...(resuelto.factura || {}),
                                  descripcion:
                                    resuelto.factura?.descripcion ||
                                    cobro.descripcion ||
                                    'Cobro Mercado Pago',
                                  concepto:
                                    resuelto.factura?.concepto ||
                                    resuelto.factura?.descripcion ||
                                    cobro.descripcion ||
                                    'Servicios'
                                },
                                notaCredito: resuelto.notaCredito,
                                resuelto
                              })
                            }
                            onDescargarPdf={() =>
                              handleDescargarComprobante(cobro.id, resuelto.factura)
                            }
                            onCompartirWhatsApp={() =>
                              handleCompartirComprobante(cobro.id, resuelto.factura)
                            }
                            onDuplicar={
                              resuelto.factura && onDuplicarFactura
                                ? () => onDuplicarFactura(resuelto.factura)
                                : undefined
                            }
                            onAnular={() =>
                              resuelto.factura && onAnularFacturaMp?.(resuelto.factura, cobro)
                            }
                            onVerNc={
                              ncObj
                                ? () =>
                                    setVisorModal({
                                      cobroId: cobro.id,
                                      comprobante: ncObj,
                                      notaCredito: resuelto.notaCredito,
                                      resuelto
                                    })
                                : undefined
                            }
                            onDescargarNcPdf={
                              ncObj
                                ? () => handleDescargarComprobante(cobro.id, ncObj)
                                : undefined
                            }
                          />

                          {resuelto.puedeDevolverAPendientes && (
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => handleDevolverAPendientes(cobro, resuelto)}
                              className="py-1.5 px-3 rounded-xl bg-hueso hover:bg-amber-200/70 disabled:opacity-60 border border-ladrillo/40 text-petroleo font-extrabold text-[11px] inline-flex items-center gap-1.5 transition"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-ladrillo shrink-0" />
                              <span>{ocupado ? 'Moviendo...' : 'Devolver a pendientes'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {cobro.estado === 'YA_FACTURADO' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-white dark:bg-night-card border border-[#0F4C5C]/30 dark:border-white/20 text-[#0F4C5C] dark:text-hueso">
                            <FileCheck2 className="w-3 h-3 shrink-0" />
                            <span>Ya facturado</span>
                          </span>
                          {cobro.referenciaComprobante && (
                            <span className="text-[10px] font-mono font-bold text-[#0F4C5C] dark:text-slate-200 tabular-nums">
                              Ref.: {cobro.referenciaComprobante}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => handleVolverAPendientesDesdeYaFacturado(cobro)}
                          className="min-h-[38px] py-1.5 px-2.5 rounded-xl bg-white dark:bg-night-card hover:bg-[#FBF8CC] dark:hover:bg-white/10 disabled:opacity-60 border border-[#0F4C5C]/25 dark:border-white/20 text-[#0F4C5C] dark:text-hueso font-extrabold text-[11px] inline-flex items-center gap-1 transition"
                        >
                          <RotateCcw className="w-3 h-3 shrink-0" />
                          <span>{ocupado ? 'Moviendo...' : 'Volver a pendientes'}</span>
                        </button>
                      </div>
                    )}

                    {cobro.estado === 'DESCARTADO' && (
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        Marcado como no es venta / transferencia personal.
                      </p>
                    )}

                    {cobro.estado === 'PENDIENTE' && (
                      <div className="space-y-1.5 pt-1">
                        {resuelto.ultimaAnulacionPrevia && (
                          <p className="inline-flex items-center gap-1 text-[10px] font-bold bg-hueso/80 dark:bg-amber-500/15 text-petroleo dark:text-hueso border border-hueso-border dark:border-amber-400/30 px-2.5 py-1 rounded-xl tabular-nums">
                            <RotateCcw className="w-3 h-3 text-ladrillo shrink-0" />
                            <span>
                              Factura anterior anulada · NC C{' '}
                              {resuelto.ultimaAnulacionPrevia.creditNote?.cbteNro || 'Emitida'}
                            </span>
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={enColaArca}
                            onClick={() => onFacturarCobroMp?.(cobro)}
                            className={`min-h-[40px] py-1.5 px-3 rounded-xl font-extrabold text-[11px] inline-flex items-center gap-1 shadow-sm transition disabled:opacity-45 ${
                              cobro.origenMercadoLibre
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : 'bg-ladrillo hover:bg-ladrillo-dark text-white'
                            }`}
                          >
                            <Receipt className="w-3.5 h-3.5 shrink-0" />
                            <span>{enColaArca ? 'En cola' : 'Facturar'}</span>
                          </button>

                          {!yaEnCaja ? (
                            <button
                              type="button"
                              onClick={() => onPasarCobroMpACaja?.(cobro)}
                              className="min-h-[40px] py-1.5 px-2.5 rounded-xl bg-petroleo-50 dark:bg-white/10 hover:bg-petroleo/15 border border-petroleo/25 dark:border-white/15 text-petroleo dark:text-hueso font-extrabold text-[11px] inline-flex items-center gap-1 transition"
                            >
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span>Pasar a Caja</span>
                            </button>
                          ) : (
                            <span className="min-h-[40px] py-1.5 px-2.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 font-bold text-[10px] inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>Ya en Caja</span>
                            </span>
                          )}

                          <button
                            type="button"
                            disabled={ocupado || enColaArca}
                            onClick={() => {
                              if (abriendoConfirmYaFacturado) {
                                setConfirmandoYaFacturadoId('');
                                setRefYaFacturadoInput('');
                              } else {
                                setConfirmandoYaFacturadoId(cobro.id);
                                setRefYaFacturadoInput('');
                              }
                            }}
                            className="min-h-[40px] py-1.5 px-2.5 rounded-xl border border-[#0F4C5C]/25 dark:border-white/15 bg-white dark:bg-night-card hover:bg-petroleo-50 dark:hover:bg-white/10 disabled:opacity-45 text-[#0F4C5C] dark:text-hueso font-extrabold text-[11px] inline-flex items-center gap-1 transition"
                          >
                            <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Ya facturado</span>
                          </button>

                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() => handleDescartar(cobro)}
                            className="min-h-[40px] py-1.5 px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-night-card hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 font-bold text-[11px] inline-flex items-center gap-1 ml-auto transition"
                          >
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>No es venta</span>
                          </button>
                        </div>

                        {abriendoConfirmYaFacturado && (
                          <div className="p-2.5 rounded-xl bg-white dark:bg-night-card border border-[#0F4C5C]/25 dark:border-white/15 space-y-2">
                            <p className="text-[11px] font-bold text-[#0F4C5C] dark:text-hueso">
                              Se marcará como cobro de una factura ya emitida (no suma a ventas nuevas).
                            </p>
                            <input
                              type="text"
                              value={refYaFacturadoInput}
                              onChange={(e) => setRefYaFacturadoInput(e.target.value)}
                              placeholder="N° de factura (opcional)"
                              maxLength={80}
                              className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-night-elevated text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0F4C5C]"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmandoYaFacturadoId('');
                                  setRefYaFacturadoInput('');
                                }}
                                className="min-h-[38px] py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-night-elevated text-slate-600 dark:text-slate-300 font-bold text-[11px]"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={ocupado}
                                onClick={() => handleConfirmarYaFacturado(cobro)}
                                className="py-1.5 px-3 rounded-lg bg-[#0F4C5C] hover:bg-petroleo-dark disabled:opacity-60 text-white font-extrabold text-[11px]"
                              >
                                {ocupado ? 'Guardando...' : 'Confirmar'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* STICKY ACTION BAR FLOTANTE CUANDO HAY 1+ COBROS SELECCIONADOS */}
      {status.connected &&
        filtroEstado === 'PENDIENTE' &&
        cobrosSeleccionados.length >= 1 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="region"
            aria-label="Acciones para cobros seleccionados"
            className="fixed inset-x-0 z-[45] flex justify-center px-3 bottom-[calc(4.6rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 pointer-events-none"
          >
            <div className="pointer-events-auto w-full max-w-xl rounded-2xl bg-[#0F4C5C] dark:bg-night-elevated border border-white/15 text-white shadow-[0_10px_30px_rgba(15,76,92,0.35)] px-3.5 py-2.5 flex items-center justify-between gap-2.5 animate-sheet-up">
              <div className="min-w-0">
                <p className="text-xs font-black text-hueso leading-tight tabular-nums truncate">
                  {cobrosSeleccionados.length}{' '}
                  {cobrosSeleccionados.length === 1 ? 'seleccionado' : 'seleccionados'} ·{' '}
                  {formatARS(totalesSeleccion.bruto)}
                </p>
                {totalesSeleccion.difiere && (
                  <p className="text-[10px] font-semibold text-white/75 tabular-nums truncate">
                    Bruto facturable (Neto: {formatARS(totalesSeleccion.neto)})
                  </p>
                )}
                {totalesSeleccion.bruto >= 10_000_000 && (
                  <p className="text-[10px] font-extrabold text-amber-200 leading-tight mt-0.5">
                    ⚠️ Supera $10.000.000: ARCA exige identificar DNI o CUIT del comprador.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSeleccionadosIds([])}
                  className="min-h-[42px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-[11px] transition"
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const lote = [...cobrosSeleccionados];
                    setSeleccionadosIds([]);
                    onFacturarCobrosMpAgrupados?.(lote);
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#E36414] hover:bg-ladrillo-dark text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                >
                  <Receipt className="w-3.5 h-3.5 shrink-0" />
                  <span>Facturar seleccionados ({cobrosSeleccionados.length})</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <ComprobantePreviewModal
        abierto={Boolean(visorModal)}
        cliente={cliente}
        permiteDisenoFactura={permiteDisenoFactura}
        isDemo={String(cliente?.CUIT || '').replace(/\D/g, '') === '20000000000'}
        formatoInicial={visorModal?.formatoInicial || null}
        comprobante={visorModal?.comprobante || null}
        notaCredito={visorModal?.notaCredito || null}
        ocupado={Boolean(visorModal?.cobroId && procesandoId === visorModal.cobroId)}
        onDescargarPdf={() =>
          visorModal && handleDescargarComprobante(visorModal.cobroId, visorModal.comprobante)
        }
        onCompartirWhatsApp={() =>
          visorModal && handleCompartirComprobante(visorModal.cobroId, visorModal.comprobante)
        }
        onDuplicar={
          visorModal?.comprobante &&
          Number(visorModal?.comprobante?.cbteTipo) !== 13 &&
          onDuplicarFactura
            ? () => {
                const target = visorModal.comprobante;
                setVisorModal(null);
                onDuplicarFactura(target);
              }
            : null
        }
        onAnular={
          visorModal?.resuelto?.puedeAnular &&
          Number(visorModal?.comprobante?.cbteTipo) !== 13 &&
          onAnularFacturaMp
            ? () => {
                const fac = visorModal.resuelto.factura;
                const targetCobro = payments.find((p) => p.id === visorModal.cobroId);
                setVisorModal(null);
                if (fac && targetCobro) onAnularFacturaMp(fac, targetCobro);
              }
            : null
        }
        onCerrar={() => setVisorModal(null)}
      />
    </section>
  );
}
