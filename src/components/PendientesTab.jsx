import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  Wallet,
  X
} from 'lucide-react';
import {
  leerAgendaCacheLocal,
  obtenerPendientesCliente,
  registrarCancelacionComprobante
} from '../services/api.js';
import { buscarTelefonoEnAgenda } from '../utils/agendaClientes.js';
import {
  cleanCUIT,
  formatARS,
  formatFechaAR,
  getHoyISO,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import { guardarStorageSeguro, leerStorageSeguro } from '../utils/storage.js';
import {
  findMinPlanForFeature,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';

const ALIAS_STORAGE_PREFIX = 'gr_cliente_alias_cbu_v1_';

function obtenerAliasInicial(cliente) {
  const cuit = cleanCUIT(cliente?.CUIT || '');
  const delPerfil = String(
    cliente?.Alias_CBU ||
      (cliente?.Alias && cliente?.CBU
        ? `${cliente.Alias} (CBU: ${cliente.CBU})`
        : cliente?.Alias || cliente?.CBU || '')
  ).trim();
  if (delPerfil) return delPerfil;
  if (!cuit) return '';
  return leerStorageSeguro(`${ALIAS_STORAGE_PREFIX}${cuit}`, '').trim();
}

export default function PendientesTab({
  cliente = null,
  planInfo = null,
  sesionPin = '',
  onPendientesActualizados,
  onAbrirUpgradePlan,
  onToast
}) {
  const cuitCliente = cleanCUIT(cliente?.CUIT || '');
  const planCfg = resolvePlanConfig({ ...(planInfo || {}), planInfo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo });
  const minPlanWhatsapp = findMinPlanForFeature(planesComparativa, 'habilitaLecturaIaGastos', planCfg);
  const permiteReclamoWhatsapp =
    (planInfo || cliente?.planInfo)?.features?.reclamoWhatsapp !== undefined
      ? (planInfo || cliente?.planInfo)?.features?.reclamoWhatsapp !== false
      : String(planCfg.codigoPlan || 'BASICO').toUpperCase() !== 'BASICO';
  const [datos, setDatos] = useState({
    totalACobrar: 0,
    totalAPagar: 0,
    saldoNetoPendiente: 0,
    pendientes: []
  });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('todos'); // 'todos' | 'cobrar' | 'pagar'

  // Alias / CBU para reclamos por WhatsApp
  const [aliasCbu, setAliasCbu] = useState(() => obtenerAliasInicial(cliente));
  const [editandoAlias, setEditandoAlias] = useState(false);
  const [aliasInput, setAliasInput] = useState(() => obtenerAliasInicial(cliente));

  // Modal de cancelación (total en 1 tap o parcial)
  const [itemActivo, setItemActivo] = useState(null);
  const [modoCancelacion, setModoCancelacion] = useState('total'); // 'total' | 'parcial'
  const [montoParcialStr, setMontoParcialStr] = useState('');
  const [fechaCancelacion, setFechaCancelacion] = useState(getHoyISO());
  const [guardandoCancelacion, setGuardandoCancelacion] = useState(false);
  const [errorModal, setErrorModal] = useState('');

  useEffect(() => {
    const inicial = obtenerAliasInicial(cliente);
    setAliasCbu(inicial);
    setAliasInput(inicial);
  }, [cliente?.CUIT, cliente?.Alias, cliente?.CBU, cliente?.Alias_CBU]);

  const cargarPendientes = useCallback(
    async ({ silencioso = false } = {}) => {
      if (!cuitCliente) return;
      if (!silencioso) setCargando(true);
      setError('');
      try {
        const res = await obtenerPendientesCliente({
          cuit: cuitCliente,
          pin: sesionPin
        });
        setDatos(res);
        onPendientesActualizados?.(res);
      } catch (err) {
        setError(err?.message || 'No se pudo cargar la bandeja de pendientes.');
      } finally {
        setCargando(false);
      }
    },
    [cuitCliente, sesionPin, onPendientesActualizados]
  );

  useEffect(() => {
    cargarPendientes();
  }, [cargarPendientes]);

  const aCobrar = useMemo(
    () => datos.pendientes.filter((p) => p.tipoMovimiento === 'HABER'),
    [datos.pendientes]
  );
  const aPagar = useMemo(
    () => datos.pendientes.filter((p) => p.tipoMovimiento === 'DEBE'),
    [datos.pendientes]
  );

  const abrirModalCancelacion = (item, modo = 'total') => {
    setItemActivo(item);
    setModoCancelacion(modo);
    setMontoParcialStr('');
    setFechaCancelacion(getHoyISO());
    setErrorModal('');
  };

  const ejecutarCancelacion = async ({ item, monto, fecha }) => {
    if (!item) return;
    const montoNum = Math.round(parseMontoSeguro(monto, 0) * 100) / 100;
    if (!(montoNum > 0)) {
      setErrorModal('Ingresá un monto válido mayor a $ 0.');
      return;
    }
    if (montoNum > item.saldoPendiente + 0.01) {
      setErrorModal(
        `El monto supera el saldo pendiente (${formatARS(item.saldoPendiente)}).`
      );
      return;
    }

    setGuardandoCancelacion(true);
    setErrorModal('');
    try {
      const resCanc = await registrarCancelacionComprobante({
        cuit: cuitCliente,
        pin: sesionPin,
        fila: item.fila,
        origen: item.origen,
        nuevoImporteCancelado: montoNum,
        fechaCancelacion: fecha || getHoyISO(),
        sumar: true
      });

      const esCobro = item.tipoMovimiento === 'HABER';
      const esTotal = Math.abs(montoNum - item.saldoPendiente) < 0.02;
      setItemActivo(null);
      onToast?.(
        resCanc?.demo && resCanc?.mensaje
          ? resCanc.mensaje
          : esTotal
            ? `${item.tipoComp} ${item.nroComp} marcado como ${esCobro ? 'Cobrado' : 'Pagado'} (${formatARS(montoNum)}).`
            : `${esCobro ? 'Cobro' : 'Pago'} parcial registrado por ${formatARS(montoNum)}.`
      );
      await cargarPendientes({ silencioso: true });
    } catch (err) {
      const msg = err?.message || 'No se pudo registrar la cancelación.';
      setErrorModal(msg);
      onToast?.(msg, 'error');
    } finally {
      setGuardandoCancelacion(false);
    }
  };

  const handleGuardarAlias = (e) => {
    e.preventDefault();
    const limpio = String(aliasInput || '').trim();
    setAliasCbu(limpio);
    if (cuitCliente) {
      guardarStorageSeguro(`${ALIAS_STORAGE_PREFIX}${cuitCliente}`, limpio);
    }
    setEditandoAlias(false);
    onToast?.(limpio ? 'Alias / CBU guardado para tus reclamos por WhatsApp.' : 'Alias / CBU borrado.');
  };

  const construirUrlWhatsApp = (item) => {
    const compLabel = [item.tipoComp, item.nroComp].filter(Boolean).join(' N° ');
    const fechaTxt = formatFechaAR(item.fechaComp);
    const saldoTxt = formatARS(item.saldoPendiente);
    const emisorNombre = cliente?.NombreFantasia || cliente?.Cliente || '';

    const lineas = [
      `Hola ${item.razonSocial || ''}, ¿cómo estás?`.replace(/\s+,/, ','),
      `Te escribo por el comprobante *${compLabel}* de fecha *${fechaTxt}*, que registra un saldo pendiente de *${saldoTxt}*.`
    ];
    if (aliasCbu) {
      lineas.push(`Podés transferirlo a mi Alias / CBU: *${aliasCbu}*`);
    } else {
      lineas.push('Por favor confirmame cuando puedas realizar el pago para enviarte el recibo.');
    }
    if (emisorNombre) {
      lineas.push(`¡Muchas gracias! — ${emisorNombre}`);
    } else {
      lineas.push('¡Muchas gracias!');
    }

    const texto = encodeURIComponent(lineas.join('\n'));
    const telItem = String(item.telefono || '').replace(/\D/g, '');
    const agendaCache = leerAgendaCacheLocal(cuitCliente);
    const telAgenda =
      telItem ||
      buscarTelefonoEnAgenda(
        cuitCliente,
        {
          cuitContraparte: item.cuitContraparte,
          razonSocial: item.razonSocial
        },
        agendaCache.clientesFrecuentes
      );
    return telAgenda ? `https://wa.me/${telAgenda}?text=${texto}` : `https://wa.me/?text=${texto}`;
  };

  const renderTarjeta = (item) => {
    const esCobrar = item.tipoMovimiento === 'HABER';
    const pctPagado =
      item.importeTotal > 0
        ? Math.min(100, Math.round((item.importeCancelado / item.importeTotal) * 100))
        : 0;
    const compTitulo = [item.tipoComp, item.nroComp].filter(Boolean).join(' • ');

    return (
      <article
        key={`${item.fila}-${item.nroComp}-${item.id}`}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-4 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                  esCobrar
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-100 text-amber-900 border border-amber-200'
                }`}
              >
                {esCobrar ? (
                  <ArrowDownLeft className="w-3 h-3" />
                ) : (
                  <ArrowUpRight className="w-3 h-3" />
                )}
                {esCobrar ? 'A Cobrar' : 'A Pagar'}
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                {formatFechaAR(item.fechaComp)}
              </span>
              {item.origen === 'PEDIDO_PENDIENTE' && (
                <span className="inline-flex items-center text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-hueso border border-hueso-border text-petroleo">
                  Pendiente emisión en Estudio
                </span>
              )}
            </div>
            <h4 className="text-sm font-black text-slate-900 mt-1 leading-snug break-words">
              {item.razonSocial}
            </h4>
            <p className="text-xs font-bold text-petroleo mt-0.5">
              {compTitulo}
              {item.medioCobro && item.importeCancelado > 0 ? (
                <span className="text-[11px] font-semibold text-slate-500">
                  {' '}· Seña por {item.medioCobro}
                </span>
              ) : null}
            </p>
          </div>

          {item.linkPdf && (
            <a
              href={item.linkPdf}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-petroleo bg-petroleo-50 hover:bg-petroleo/10 border border-petroleo/20 px-2.5 py-1.5 rounded-xl shrink-0 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>PDF</span>
            </a>
          )}
        </div>

        {/* Desglose de importes */}
        <div className="grid grid-cols-3 gap-2 bg-[#F8FAFC] border border-slate-200/70 rounded-2xl p-2.5 text-center">
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase">Total</p>
            <p className="text-xs font-extrabold text-slate-800 mt-0.5">
              {formatARS(item.importeTotal)}
            </p>
          </div>
          <div className="border-x border-slate-200/80">
            <p className="text-[10px] font-bold text-slate-500 uppercase">
              {esCobrar ? 'Cobrado' : 'Pagado'}
            </p>
            <p className="text-xs font-extrabold text-slate-700 mt-0.5">
              {formatARS(item.importeCancelado)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase">Saldo</p>
            <p
              className={`text-xs font-black mt-0.5 ${
                esCobrar ? 'text-emerald-700' : 'text-ladrillo'
              }`}
            >
              {formatARS(item.saldoPendiente)}
            </p>
          </div>
        </div>

        {pctPagado > 0 && pctPagado < 100 && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${esCobrar ? 'bg-emerald-500' : 'bg-ladrillo'}`}
                style={{ width: `${pctPagado}%` }}
              />
            </div>
            <p className="text-[10px] font-bold text-slate-500 text-right">
              {pctPagado}% cancelado
            </p>
          </div>
        )}

        {/* Acciones en 1 tap */}
        <div className={`grid gap-2 ${esCobrar ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button
            type="button"
            onClick={() => abrirModalCancelacion(item, 'total')}
            className="py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{esCobrar ? 'Marcar Cobrado' : 'Marcar Pagado'}</span>
          </button>

          {esCobrar &&
            (permiteReclamoWhatsapp ? (
              <a
                href={construirUrlWhatsApp(item)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Reclamar por WhatsApp</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onAbrirUpgradePlan?.({
                    motivo: `Los reclamos de cobro directos por WhatsApp con tu Alias/CBU están ${minPlanWhatsapp.label.toLowerCase()}.`,
                    recursoBloqueado: 'Reclamo por WhatsApp'
                  })
                }
                className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-extrabold text-xs border border-slate-200 flex items-center justify-center gap-1.5 transition"
              >
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Reclamar WhatsApp</span>
              </button>
            ))}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* Cabecera y totales de resumen */}
      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-3.5">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-petroleo" />
            <h2 className="text-lg font-black text-petroleo leading-tight">
              Cobros y Pagos Pendientes
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Cancelá saldos en 1 toque o reclamá cobros directo por WhatsApp.
          </p>
        </div>

        {/* Tarjetas de resumen: 2 columnas A Cobrar / A Pagar + tira compacta Saldo Neto */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3">
              <p className="text-[10px] font-extrabold uppercase text-emerald-800 flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                Total A Cobrar
              </p>
              <p className="text-base sm:text-lg font-black text-emerald-900 mt-1 tabular-nums">
                {formatARS(datos.totalACobrar)}
              </p>
              <p className="text-[10px] font-semibold text-emerald-700">
                {aCobrar.length} {aCobrar.length === 1 ? 'comprobante' : 'comprobantes'}
              </p>
            </div>

            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3">
              <p className="text-[10px] font-extrabold uppercase text-amber-900 flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                Total A Pagar
              </p>
              <p className="text-base sm:text-lg font-black text-ladrillo-dark mt-1 tabular-nums">
                {formatARS(datos.totalAPagar)}
              </p>
              <p className="text-[10px] font-semibold text-amber-800">
                {aPagar.length} {aPagar.length === 1 ? 'comprobante' : 'comprobantes'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-petroleo text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Banknote className="w-4 h-4 text-hueso shrink-0" />
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-hueso truncate">
                Saldo Neto Pendiente
              </span>
            </div>
            <div className="text-right shrink-0">
              <strong className="text-sm sm:text-base font-black text-white tabular-nums">
                {formatARS(datos.saldoNetoPendiente)}
              </strong>
              <span className="text-[10px] font-semibold text-petroleo-100 ml-1.5">
                ({datos.saldoNetoPendiente >= 0 ? 'A tu favor' : 'A cubrir'})
              </span>
            </div>
          </div>
        </div>

        {/* Alias / CBU para reclamos por WhatsApp */}
        <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3">
          {!editandoAlias ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase text-slate-500 block">
                  Alias / CBU incluido en reclamos WhatsApp
                </span>
                <span className="font-extrabold text-petroleo truncate block">
                  {aliasCbu || 'No configurado (tocá Editar para agregarlo)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAliasInput(aliasCbu);
                  setEditandoAlias(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-extrabold text-petroleo bg-white border border-slate-200 hover:border-petroleo px-2.5 py-1.5 rounded-xl shrink-0"
              >
                <Pencil className="w-3 h-3" />
                <span>Editar</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleGuardarAlias} className="space-y-2">
              <label className="block text-[11px] font-extrabold text-petroleo">
                Tu Alias o CBU/CVU para cobrar por transferencia
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  placeholder="Ej: mi.estudio.mp o 00000031000..."
                  className="flex-1 px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-petroleo text-white font-extrabold text-xs shrink-0"
                >
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => setEditandoAlias(false)}
                  className="px-2.5 py-2 rounded-xl bg-slate-200 text-slate-700 font-bold text-xs shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Filtro rápido */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-2xl">
          {[
            { id: 'todos', label: `Todos (${datos.pendientes.length})` },
            { id: 'cobrar', label: `A Cobrar (${aCobrar.length})` },
            { id: 'pagar', label: `A Pagar (${aPagar.length})` }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFiltro(opt.id)}
              className={`py-2 px-2 rounded-xl text-[11px] font-extrabold transition ${
                filtro === opt.id
                  ? 'bg-petroleo text-white shadow-sm'
                  : 'text-slate-600 hover:text-petroleo'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {cargando ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-8 flex flex-col items-center justify-center gap-2 text-petroleo">
          <Loader2 className="w-6 h-6 animate-spin" />
          <p className="text-xs font-extrabold">Cargando comprobantes pendientes...</p>
        </div>
      ) : datos.pendientes.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
          <h3 className="text-sm font-black text-petroleo">¡Estás al día!</h3>
          <p className="text-xs text-slate-500">
            No tenés comprobantes pendientes de cobro ni de pago en este momento.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Bloque 1: A Cobrar (HABER) */}
          {(filtro === 'todos' || filtro === 'cobrar') && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-black uppercase tracking-wide text-emerald-800 flex items-center gap-1.5">
                  <ArrowDownLeft className="w-4 h-4" />
                  A Cobrar ({aCobrar.length})
                </h3>
                <span className="text-xs font-black text-emerald-700">
                  {formatARS(datos.totalACobrar)}
                </span>
              </div>
              {aCobrar.length === 0 ? (
                <p className="text-xs text-slate-500 bg-white rounded-2xl border border-slate-200 p-4 text-center">
                  No tenés ventas pendientes de cobro.
                </p>
              ) : (
                <div className="space-y-3">{aCobrar.map(renderTarjeta)}</div>
              )}
            </section>
          )}

          {/* Bloque 2: A Pagar (DEBE) */}
          {(filtro === 'todos' || filtro === 'pagar') && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-black uppercase tracking-wide text-ladrillo-dark flex items-center gap-1.5">
                  <ArrowUpRight className="w-4 h-4" />
                  A Pagar ({aPagar.length})
                </h3>
                <span className="text-xs font-black text-ladrillo">
                  {formatARS(datos.totalAPagar)}
                </span>
              </div>
              {aPagar.length === 0 ? (
                <p className="text-xs text-slate-500 bg-white rounded-2xl border border-slate-200 p-4 text-center">
                  No tenés gastos ni compras pendientes de pago.
                </p>
              ) : (
                <div className="space-y-3">{aPagar.map(renderTarjeta)}</div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Modal Marcar Cobrado / Pagado (total o parcial) */}
      {itemActivo && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !guardandoCancelacion && setItemActivo(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-hueso shrink-0" />
                <h4 className="font-extrabold text-sm sm:text-base truncate">
                  {itemActivo.tipoMovimiento === 'HABER'
                    ? 'Registrar Cobro'
                    : 'Registrar Pago'}
                </h4>
              </div>
              <button
                type="button"
                disabled={guardandoCancelacion}
                onClick={() => setItemActivo(null)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 text-xs space-y-1">
                <p className="font-black text-slate-900">{itemActivo.razonSocial}</p>
                <p className="font-bold text-petroleo">
                  {[itemActivo.tipoComp, itemActivo.nroComp].filter(Boolean).join(' • ')} ·{' '}
                  {formatFechaAR(itemActivo.fechaComp)}
                </p>
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 mt-1.5">
                  <span className="font-semibold text-slate-600">Saldo pendiente:</span>
                  <span className="text-base font-black text-petroleo">
                    {formatARS(itemActivo.saldoPendiente)}
                  </span>
                </div>
              </div>

              {/* Selector Total vs Parcial */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setModoCancelacion('total');
                    setErrorModal('');
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition ${
                    modoCancelacion === 'total'
                      ? 'bg-petroleo text-white shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  {itemActivo.tipoMovimiento === 'HABER' ? 'Cobro total' : 'Pago total'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModoCancelacion('parcial');
                    setErrorModal('');
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition ${
                    modoCancelacion === 'parcial'
                      ? 'bg-ladrillo text-white shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Monto parcial
                </button>
              </div>

              {modoCancelacion === 'parcial' && (
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    Importe {itemActivo.tipoMovimiento === 'HABER' ? 'cobrado' : 'pagado'} ahora ($) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={montoParcialStr}
                    onChange={(e) => {
                      setMontoParcialStr(e.target.value);
                      if (errorModal) setErrorModal('');
                    }}
                    placeholder={`Máximo ${itemActivo.saldoPendiente}`}
                    className="w-full px-3.5 py-3 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-base font-black text-petroleo focus:outline-none focus:border-petroleo"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  Fecha de {itemActivo.tipoMovimiento === 'HABER' ? 'cobro' : 'pago'}
                </label>
                <input
                  type="date"
                  value={fechaCancelacion}
                  onChange={(e) => setFechaCancelacion(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-xs font-bold focus:outline-none focus:border-petroleo"
                />
              </div>

              {errorModal && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorModal}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={guardandoCancelacion}
                  onClick={() => setItemActivo(null)}
                  className="py-3 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold text-xs hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={guardandoCancelacion}
                  onClick={() =>
                    ejecutarCancelacion({
                      item: itemActivo,
                      monto:
                        modoCancelacion === 'total'
                          ? itemActivo.saldoPendiente
                          : montoParcialStr,
                      fecha: fechaCancelacion
                    })
                  }
                  className="py-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-1.5"
                >
                  {guardandoCancelacion ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {modoCancelacion === 'total'
                          ? `Confirmar ${formatARS(itemActivo.saldoPendiente)}`
                          : 'Registrar parcial'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
