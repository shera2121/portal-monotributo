import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
    let facturados = 0;
    let yaFacturados = 0;
    let descartados = 0;
    for (const p of payments) {
      if (p.estado === 'FACTURADO') facturados += 1;
      else if (p.estado === 'YA_FACTURADO') yaFacturados += 1;
      else if (p.estado === 'DESCARTADO') descartados += 1;
      else pendientes += 1;
    }
    return { pendientes, facturados, yaFacturados, descartados };
  }, [payments]);

  const cobrosVisibles = useMemo(
    () => payments.filter((p) => p.estado === filtroEstado),
    [payments, filtroEstado]
  );

  return (
    <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
      {/* Cabecera compacta de conexión */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-black text-petroleo flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-ladrillo shrink-0" />
              <span>Mercado Pago</span>
            </h4>
            {status.connected && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>Mercado Pago conectado</span>
              </span>
            )}
            {status.connected && status.sandbox && (
              <span className="text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
                Sandbox
              </span>
            )}
          </div>
          {!status.connected && (
            <p className="text-[11px] text-slate-600 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Solo lectura de tus cobros. Nada se factura sin tu confirmación.</span>
            </p>
          )}
        </div>

        {statusLoading ? (
          <span className="text-[11px] font-bold text-slate-400">Verificando...</span>
        ) : !status.connected ? (
          <button
            type="button"
            disabled={conectando}
            onClick={handleConectar}
            className="py-2 px-3.5 rounded-xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-60 text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition"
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
              className="py-2 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-60 text-white font-extrabold text-[11px] inline-flex items-center gap-1.5 transition"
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
                className="py-2 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-red-50 hover:border-red-200 text-slate-600 hover:text-red-700 font-bold text-[11px] inline-flex items-center gap-1 transition"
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
                  className="py-1.5 px-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-[11px]"
                >
                  {desconectando ? '...' : 'Confirmar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmarDesconectar(false)}
                  className="py-1.5 px-2 rounded-xl border border-slate-200 bg-white text-slate-600 font-bold text-[11px]"
                >
                  No
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-2xl bg-red-50 border border-red-200 text-[11px] font-bold text-red-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Bandeja de revisión solo cuando la cuenta está conectada */}
      {status.connected && (
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-black text-petroleo">
              Cobros de Mercado Pago por revisar
            </p>
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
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
                  className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border transition shrink-0 ${
                    filtroEstado === f.id
                      ? 'bg-petroleo text-white border-petroleo'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-petroleo/30'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filtroEstado === 'PENDIENTE' && cobrosSeleccionables.length >= 2 && (
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-bold text-slate-500">
                {cobrosSeleccionables.length} cobros elegibles para agrupar
              </span>
              <button
                type="button"
                onClick={toggleSeleccionarTodos}
                className="text-[11px] font-extrabold text-[#0F4C5C] hover:text-[#E36414] underline"
              >
                {todosSeleccionados ? 'Quitar selección' : 'Seleccionar todos'}
              </button>
            </div>
          )}

          {filtroEstado === 'PENDIENTE' && cobrosSeleccionados.length >= 1 && (
            <div className="rounded-2xl bg-[#FBF8CC] border-2 border-[#E36414]/45 p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
              <div className="min-w-0">
                <p className="text-xs font-black text-[#0F4C5C]">
                  {cobrosSeleccionados.length}{' '}
                  {cobrosSeleccionados.length === 1 ? 'cobro seleccionado' : 'cobros seleccionados'} ·{' '}
                  <span className="tabular-nums">{formatARS(totalesSeleccion.bruto)}</span>
                </p>
                {totalesSeleccion.difiere && (
                  <p className="text-[10px] font-semibold text-[#0F4C5C]/80 tabular-nums">
                    Importe bruto facturable (Neto aprox.: {formatARS(totalesSeleccion.neto)})
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSeleccionadosIds([])}
                  className="py-1.5 px-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#0F4C5C]/25 text-[#0F4C5C] font-bold text-[11px]"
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
                  className="py-2 px-3.5 rounded-xl bg-[#E36414] hover:bg-ladrillo-dark text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition"
                >
                  <Receipt className="w-3.5 h-3.5 shrink-0" />
                  <span>Facturar seleccionados ({cobrosSeleccionados.length})</span>
                </button>
              </div>
            </div>
          )}

          {cobrosVisibles.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-2xl">
              {filtroEstado === 'PENDIENTE'
                ? 'No hay cobros pendientes de revisar. Tocá "Traer cobros" para actualizar.'
                : filtroEstado === 'FACTURADO'
                  ? 'Todavía no marcaste cobros como facturados desde la app.'
                  : filtroEstado === 'YA_FACTURADO'
                    ? 'No tenés cobros marcados como "Ya facturado".'
                    : 'No hay cobros marcados como "No es venta".'}
            </p>
          ) : (
            <div className="space-y-2">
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
                    className={`p-3 rounded-2xl border space-y-2 transition ${
                      cobro.origenMercadoLibre
                        ? 'bg-amber-50/70 border-amber-300'
                        : cobro.estado === 'FACTURADO'
                          ? resuelto.yaAnulada
                            ? 'bg-red-50/40 border-red-200'
                            : 'bg-emerald-50/50 border-emerald-200'
                          : cobro.estado === 'YA_FACTURADO'
                            ? 'bg-petroleo-50/60 border-[#0F4C5C]/25'
                            : enColaArca
                              ? 'bg-[#FBF8CC]/55 border-[#E36414]/40'
                              : estaSeleccionado
                                ? 'bg-[#FBF8CC]/45 border-[#E36414]'
                                : 'bg-[#F8FAFC] border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {cobro.estado === 'PENDIENTE' && esSeleccionable && (
                          <input
                            type="checkbox"
                            checked={estaSeleccionado}
                            onChange={() => toggleSeleccion(cobro.id)}
                            aria-label={`Seleccionar cobro ${cobro.descripcion}`}
                            className="mt-1 w-4 h-4 rounded accent-[#E36414] shrink-0 cursor-pointer"
                          />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-extrabold bg-white border border-slate-200 text-petroleo px-2 py-0.5 rounded-full">
                              {cobro.metodoLegible}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">
                              {formatearFechaHoraMp(cobro.dateApproved || cobro.dateCreated)}
                            </span>
                            {enColaArca && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-950 border border-amber-300 px-2 py-0.5 rounded-full">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>En cola ARCA</span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {cobro.descripcion}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <strong className="text-sm font-black text-petroleo tabular-nums block">
                          {formatARS(cobro.montoFacturable)}
                        </strong>
                        {difiereNeto && (
                          <span className="text-[10px] font-semibold text-slate-500 tabular-nums block">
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
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-white border border-[#0F4C5C]/30 text-[#0F4C5C]">
                            <FileCheck2 className="w-3 h-3 shrink-0" />
                            <span>Ya facturado</span>
                          </span>
                          {cobro.referenciaComprobante && (
                            <span className="text-[10px] font-mono font-bold text-[#0F4C5C]">
                              Ref.: {cobro.referenciaComprobante}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => handleVolverAPendientesDesdeYaFacturado(cobro)}
                          className="py-1.5 px-2.5 rounded-xl bg-white hover:bg-[#FBF8CC] disabled:opacity-60 border border-[#0F4C5C]/25 text-[#0F4C5C] font-extrabold text-[11px] inline-flex items-center gap-1 transition"
                        >
                          <RotateCcw className="w-3 h-3 shrink-0" />
                          <span>{ocupado ? 'Moviendo...' : 'Volver a pendientes'}</span>
                        </button>
                      </div>
                    )}

                    {cobro.estado === 'DESCARTADO' && (
                      <p className="text-[10px] font-bold text-slate-500">
                        Marcado como no es venta / transferencia personal.
                      </p>
                    )}

                    {cobro.estado === 'PENDIENTE' && (
                      <div className="space-y-1.5 pt-1">
                        {resuelto.ultimaAnulacionPrevia && (
                          <p className="inline-flex items-center gap-1 text-[10px] font-bold bg-hueso/80 text-petroleo border border-hueso-border px-2.5 py-1 rounded-xl">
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
                            className={`py-1.5 px-3 rounded-xl font-extrabold text-[11px] inline-flex items-center gap-1 shadow-sm transition disabled:opacity-45 ${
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
                              className="py-1.5 px-2.5 rounded-xl bg-petroleo-50 hover:bg-petroleo/15 border border-petroleo/25 text-petroleo font-extrabold text-[11px] inline-flex items-center gap-1 transition"
                            >
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span>Pasar a Caja</span>
                            </button>
                          ) : (
                            <span className="py-1.5 px-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 font-bold text-[10px] inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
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
                            className="py-1.5 px-2.5 rounded-xl border border-[#0F4C5C]/25 bg-white hover:bg-petroleo-50 disabled:opacity-45 text-[#0F4C5C] font-extrabold text-[11px] inline-flex items-center gap-1 transition"
                          >
                            <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Ya facturado</span>
                          </button>

                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() => handleDescartar(cobro)}
                            className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-bold text-[11px] inline-flex items-center gap-1 ml-auto transition"
                          >
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>No es venta</span>
                          </button>
                        </div>

                        {abriendoConfirmYaFacturado && (
                          <div className="p-2.5 rounded-xl bg-white border border-[#0F4C5C]/25 space-y-2">
                            <p className="text-[11px] font-bold text-[#0F4C5C]">
                              Se marcará como cobro de una factura ya emitida (no suma a ventas nuevas).
                            </p>
                            <input
                              type="text"
                              value={refYaFacturadoInput}
                              onChange={(e) => setRefYaFacturadoInput(e.target.value)}
                              placeholder="N° de factura (opcional)"
                              maxLength={80}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#0F4C5C]"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmandoYaFacturadoId('');
                                  setRefYaFacturadoInput('');
                                }}
                                className="py-1.5 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 font-bold text-[11px]"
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

      <ComprobantePreviewModal
        abierto={Boolean(visorModal)}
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
