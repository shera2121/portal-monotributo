import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Link2,
  Receipt,
  RefreshCw,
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
import { formatARS } from '../utils/fiscalCalculations.js';
import {
  MP_ML_WARNING_LABEL,
  formatearFechaHoraMp,
  yaExisteCobroMpEnMovimientos
} from '../utils/mercadoPagoBridge.js';

export default function MercadoPagoCajaCard({
  cliente = null,
  sesionPin = '',
  unidadActiva = null,
  movimientos = [],
  refreshNonce = 0,
  isDemo = false,
  onFacturarCobroMp,
  onPasarCobroMpACaja,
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
        onToast?.('Modo Demo: Mercado Pago conectado con 2 cobros de ejemplo.', 'exito');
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

  const contadores = useMemo(() => {
    let pendientes = 0;
    let facturados = 0;
    let descartados = 0;
    for (const p of payments) {
      if (p.estado === 'FACTURADO') facturados += 1;
      else if (p.estado === 'DESCARTADO') descartados += 1;
      else pendientes += 1;
    }
    return { pendientes, facturados, descartados };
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
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingPayments ? 'animate-spin' : ''}`} />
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
                { id: 'DESCARTADO', label: `Descartados (${contadores.descartados})` }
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

          {cobrosVisibles.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-2xl">
              {filtroEstado === 'PENDIENTE'
                ? 'No hay cobros pendientes de revisar. Tocá "Traer cobros" para actualizar.'
                : filtroEstado === 'FACTURADO'
                  ? 'Todavía no marcaste cobros como facturados.'
                  : 'No hay cobros descartados.'}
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
                const ocupado = procesandoId === cobro.id;

                return (
                  <div
                    key={cobro.id}
                    className={`p-3 rounded-2xl border space-y-2 ${
                      cobro.origenMercadoLibre
                        ? 'bg-amber-50/70 border-amber-300'
                        : cobro.estado === 'FACTURADO'
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-[#F8FAFC] border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-extrabold bg-white border border-slate-200 text-petroleo px-2 py-0.5 rounded-full">
                            {cobro.metodoLegible}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            {formatearFechaHoraMp(cobro.dateApproved || cobro.dateCreated)}
                          </span>
                        </div>
                        <p className="text-xs font-extrabold text-slate-900 truncate">
                          {cobro.descripcion}
                        </p>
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
                      <p className="text-[10px] font-extrabold text-emerald-800 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Facturado{cobro.cbteNro ? ` · ${cobro.cbteNro}` : ''}
                          {cobro.cae ? ` · CAE ${cobro.cae}` : ''}
                        </span>
                      </p>
                    )}

                    {cobro.estado === 'DESCARTADO' && (
                      <p className="text-[10px] font-bold text-slate-500">
                        Marcado como no es venta / transferencia personal.
                      </p>
                    )}

                    {cobro.estado === 'PENDIENTE' && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => onFacturarCobroMp?.(cobro)}
                          className={`py-1.5 px-3 rounded-xl font-extrabold text-[11px] inline-flex items-center gap-1 shadow-sm transition ${
                            cobro.origenMercadoLibre
                              ? 'bg-amber-600 hover:bg-amber-700 text-white'
                              : 'bg-ladrillo hover:bg-ladrillo-dark text-white'
                          }`}
                        >
                          <Receipt className="w-3.5 h-3.5 shrink-0" />
                          <span>Facturar</span>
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
                          disabled={ocupado}
                          onClick={() => handleDescartar(cobro)}
                          className="py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-bold text-[11px] inline-flex items-center gap-1 ml-auto transition"
                        >
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>No es venta</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
