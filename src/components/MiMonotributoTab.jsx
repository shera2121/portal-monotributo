import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Crown,
  Download,
  FileBadge2,
  FileDown,
  Lock,
  MessageCircle,
  Receipt,
  RefreshCw,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  X,
  Zap
} from 'lucide-react';
import { ESTUDIO_INFO } from '../config.js';
import { TOPE_CATEGORIA_K_VIGENTE } from '../data/escalasMonotributo.js';
import {
  compartirDocumento,
  descargarBlob,
  generarPdfConstancia
} from '../utils/documentHelpers.js';
import {
  formatARS,
  formatCUIT,
  formatFechaAR,
  getPeriodoActual
} from '../utils/fiscalCalculations.js';
import {
  guardarEstadoPushLocal,
  obtenerEstadoPush,
  suscribirDispositivoPush
} from '../utils/pushNotifications.js';
import { MAX_UNIDADES_EXPLOTACION } from '../utils/unidadesExplotacion.js';
import LoadingOverlay from './LoadingOverlay.jsx';
import NovedadesBanner from './NovedadesBanner.jsx';
import SimuladorTab from './SimuladorTab.jsx';

const IMPUESTOS_VEP = [
  'Monotributo',
  'Ingresos Brutos DGR Salta',
  'Convenio Multilateral',
  'Otro'
];
const REDES_PAGO = ['PagoMisCuentas', 'Red Link', 'Interbanking'];

export default function MiMonotributoTab({
  cliente = null,
  planInfo = null,
  calculos,
  reglasMixtas = null,
  unidades = [],
  alertasArca = [],
  novedades = [],
  cantidadDocumentos = 0,
  actualizando = false,
  esSesionDemo = false,
  onActualizarInforme,
  onNotificarAlertaEstudio,
  onGuardarSuscripcionPush,
  onSolicitarVep,
  onSolicitarConstancia,
  onIrADocumentos,
  onAbrirUpgradePlan,
  onToast
}) {
  const [subVista, setSubVista] = useState('estado'); // 'estado' | 'simulador' | 'unidades' | 'tramites'
  const [alertaExpandida, setAlertaExpandida] = useState(null);

  // VEP & Constancia Modals
  const [modalVep, setModalVep] = useState(false);
  const [modalConstancia, setModalConstancia] = useState(false);
  const [vepImpuesto, setVepImpuesto] = useState('Monotributo');
  const [vepPeriodo, setVepPeriodo] = useState(getPeriodoActual());
  const [vepRed, setVepRed] = useState('PagoMisCuentas');
  const [vepNota, setVepNota] = useState('');
  const [enviandoVep, setEnviandoVep] = useState(false);
  const [enviandoConstancia, setEnviandoConstancia] = useState(false);

  // Push notifications
  const [estadoPush, setEstadoPush] = useState(() => obtenerEstadoPush(cliente?.CUIT));
  const [activandoPush, setActivandoPush] = useState(false);

  useEffect(() => {
    setEstadoPush(obtenerEstadoPush(cliente?.CUIT));
  }, [cliente?.CUIT]);

  const planActivo = planInfo || cliente?.planInfo || null;
  const simuladorPermitido = esSesionDemo || planActivo?.features?.simulador !== false;
  const maxFacturasMes = planActivo?.limites?.maxFacturasMes ?? null;
  const maxGastosMes = planActivo?.limites?.maxGastosMes ?? null;
  const facturasMesUso = Number(planActivo?.usoActual?.facturasMes ?? 0);
  const gastosMesUso = Number(planActivo?.usoActual?.gastosMes ?? 0);

  const estadoPagoNorm = String(cliente?.Estado_Pago || 'PENDIENTE').toUpperCase();
  const esExentoCuota = Boolean(
    cliente?.esExentoCuota || calculos?.esExentoCuota || estadoPagoNorm.includes('EXENTO')
  );
  const estiloPago = esExentoCuota
    ? { label: 'EXENTO ($0)', cls: 'bg-sky-100 text-petroleo border-petroleo/30' }
    : estadoPagoNorm.includes('PAG')
      ? { label: 'Pagado', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
      : estadoPagoNorm.includes('VENC')
        ? { label: 'Vencido', cls: 'bg-red-100 text-red-800 border-red-200' }
        : { label: 'Pendiente', cls: 'bg-amber-100 text-amber-900 border-amber-200' };

  const cuotaDesgloseActual = cliente?.cuotaDesglose || calculos?.cuotaActualDesglose || null;
  const exencionesActivas = Array.isArray(cliente?.exencionesActivas)
    ? cliente.exencionesActivas
    : Array.isArray(calculos?.exencionesActivas)
      ? calculos.exencionesActivas
      : [];
  const aplicaIibbLabel = cliente?.aplicaIibbUnificado || calculos?.aplicaIibbUnificado || 'SI';
  const condicionPerfilLabel =
    cliente?.condicionPrevisionalFiscal || calculos?.condicionPrevisionalFiscal || 'General';

  const vepReal =
    cliente?.vepDisponible &&
    (cliente.vepDisponible.urlDescarga ||
      cliente.vepDisponible.downloadUrl ||
      cliente.vepDisponible.urlPdf ||
      cliente.vepDisponible.urlVista)
      ? cliente.vepDisponible
      : null;

  const vepPendiente = Boolean(
    cliente?.vepSolicitadoPendiente || cliente?.solicitudVepPendiente
  );

  const handleActivarNotificaciones = async () => {
    setActivandoPush(true);
    try {
      const subData = await suscribirDispositivoPush({ cuit: cliente.CUIT });
      await onGuardarSuscripcionPush?.(subData);
      guardarEstadoPushLocal({ cuit: cliente.CUIT, endpoint: subData.endpoint });
      setEstadoPush(obtenerEstadoPush(cliente.CUIT));
      onToast?.('¡Notificaciones activadas en este celular!');
    } catch (err) {
      setEstadoPush(obtenerEstadoPush(cliente?.CUIT));
      onToast?.(
        err?.message || 'No se pudieron activar las notificaciones en este dispositivo.',
        'error'
      );
    } finally {
      setActivandoPush(false);
    }
  };

  const handleDescargarVep = () => {
    const linkDescarga =
      vepReal?.urlDescarga || vepReal?.downloadUrl || vepReal?.urlPdf || vepReal?.urlVista || '';
    if (!linkDescarga) {
      onToast?.('Todavía no tenés un VEP real disponible para descargar.', 'error');
      return;
    }
    window.open(linkDescarga, '_blank', 'noopener,noreferrer');
    onToast?.('Descargando último VEP desde Google Drive...');
  };

  const handleCompartirVepReal = async () => {
    const linkVep = vepReal?.urlVista || vepReal?.urlPdf || vepReal?.urlDescarga || '';
    if (!linkVep) return;
    const res = await compartirDocumento({
      titulo: `VEP ${vepReal.impuesto || 'Monotributo'} — ${cliente.Cliente}`,
      texto: `VEP ${vepReal.impuesto || 'Monotributo'}${vepReal.periodo ? ` (${vepReal.periodo})` : ''}`,
      url: linkVep
    });
    if (res.shared) {
      onToast?.('Enlace del VEP listo para compartir.');
    }
  };

  const handleEnviarSolicitudVep = async (e) => {
    e.preventDefault();
    setEnviandoVep(true);
    try {
      await onSolicitarVep?.({
        impuesto: vepImpuesto,
        periodo: vepPeriodo,
        redPago: vepRed,
        observacion: vepNota.trim()
      });
      setVepNota('');
      setModalVep(false);
    } finally {
      setEnviandoVep(false);
    }
  };

  const handleDescargarConstancia = () => {
    if (cliente?.constanciaDisponible?.urlPdf) {
      window.open(cliente.constanciaDisponible.urlPdf, '_blank', 'noopener,noreferrer');
      onToast?.('Abriendo Constancia en PDF...');
      return;
    }
    const blob = generarPdfConstancia(cliente);
    descargarBlob(blob, `Constancia_Monotributo_${cliente.CUIT}.pdf`);
    onToast?.('Constancia de Monotributo descargada en PDF.');
  };

  const handleCompartirConstancia = async () => {
    const blob = cliente?.constanciaDisponible?.urlPdf ? null : generarPdfConstancia(cliente);
    const res = await compartirDocumento({
      titulo: `Constancia Monotributo — ${cliente.Cliente}`,
      texto: `Constancia Monotributo (${cliente.Cliente} — CUIT ${formatCUIT(cliente.CUIT)})`,
      url: cliente?.constanciaDisponible?.urlPdf || undefined,
      blob,
      nombreArchivo: `Constancia_Monotributo_${cliente.CUIT}.pdf`
    });
    if (res.shared) {
      onToast?.('Constancia lista para compartir.');
    }
  };

  const handleSolicitarConstancia = async () => {
    setEnviandoConstancia(true);
    try {
      await onSolicitarConstancia?.({ tipo: 'Constancia de Monotributo / Inscripción' });
      setModalConstancia(false);
    } finally {
      setEnviandoConstancia(false);
    }
  };

  const handleSolicitarActualizacionEstudio = () => {
    const detalleSolicitud = `Solicitud de actualización de unidades / parámetros físicos (${unidades
      .map((u) => `${u.nombreComercial} [${u.tipo} PV ${u.puntoVentaArca}]`)
      .join(', ')})`;

    onNotificarAlertaEstudio?.({
      tipoAlerta: 'SOLICITUD_ACTUALIZACION_UNIDADES',
      unidadExplotacion: rm?.unidadPrincipal?.nombreComercial || '',
      tipoUnidad: rm?.unidadPrincipal?.tipo || '',
      detalle: detalleSolicitud
    });

    const msgWhatsapp = `Hola GR Estudio! Soy ${cliente?.Cliente || 'contribuyente'} (CUIT ${formatCUIT(
      cliente?.CUIT
    )}). Necesito solicitar una actualización en mis unidades de explotación o parámetros físicos (m² / kWh / alquiler / punto de venta).`;
    const telEstudio = String(ESTUDIO_INFO.whatsappContacto || '').replace(/\D/g, '');
    const waUrl = telEstudio
      ? `https://wa.me/${telEstudio}?text=${encodeURIComponent(msgWhatsapp)}`
      : `https://wa.me/?text=${encodeURIComponent(msgWhatsapp)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    onToast?.('Solicitud registrada y derivada a GR Estudio por WhatsApp.');
  };

  const overlayMsg = activandoPush
    ? 'Activando notificaciones...'
    : enviandoVep || enviandoConstancia
      ? 'Guardando cambios...'
      : actualizando
        ? 'Actualizando informe...'
        : '';

  const rm = reglasMixtas;
  const facturacion12mUnificada =
    rm?.facturacion12mOficial ?? rm?.totalIngresosUnificado ?? calculos?.ventasTotales ?? 0;
  const clienteParaSimulador = {
    ...cliente,
    Total_Ventas_Facturadas: facturacion12mUnificada
  };

  return (
    <div className="space-y-4">
      <LoadingOverlay visible={Boolean(overlayMsg)} message={overlayMsg} />

      {/* CABECERA SUPERVISION ESTUDIO */}
      <section className="bg-petroleo text-white rounded-3xl p-4 shadow-md flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-hueso bg-white/10 px-2.5 py-0.5 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            Supervisado por GR Estudio
          </span>
          <h2 className="text-lg font-black leading-tight truncate pt-1">
            Mi Monotributo · Cat. {cliente?.Categoria_Actual || 'A'}
          </h2>
          <p className="text-[11px] text-petroleo-100 truncate">
            {unidades.length} {unidades.length === 1 ? 'unidad activa' : 'unidades de explotación'} ·{' '}
            {rm?.esMixto ? 'Régimen Mixto (Comercio + Servicios)' : rm?.unidadPrincipal?.tipo || 'Servicios'}
          </p>
        </div>

        {onActualizarInforme && (
          <button
            type="button"
            disabled={actualizando}
            onClick={onActualizarInforme}
            className="p-2.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white shrink-0 transition"
            title="Actualizar datos desde el estudio"
          >
            <RefreshCw className={`w-4 h-4 ${actualizando ? 'animate-spin' : ''}`} />
          </button>
        )}
      </section>

      {/* SUB-PESTAÑAS MI MONOTRIBUTO */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-2xl">
        {[
          { id: 'estado', label: 'Control' },
          { id: 'simulador', label: '¿Cuánto?' },
          { id: 'unidades', label: `Unidades (${unidades.length})` },
          { id: 'tramites', label: 'Cuota / VEP' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (t.id === 'simulador' && !simuladorPermitido) {
                onAbrirUpgradePlan?.({
                  motivo: 'El Simulador de Recategorización está disponible desde Plan Plus.',
                  recursoBloqueado: 'Simulador de Monotributo'
                });
                return;
              }
              setSubVista(t.id);
            }}
            className={`py-2 px-1 rounded-xl text-[11px] font-extrabold transition truncate ${
              subVista === t.id ? 'bg-petroleo text-white shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subVista === 'simulador' && (
        <SimuladorTab key={cliente?.CUIT || 'sim'} cliente={clienteParaSimulador} />
      )}

      {subVista === 'unidades' && (
        <section className="space-y-3">
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-petroleo">
                  Unidades de Explotación ({unidades.length}/{MAX_UNIDADES_EXPLOTACION})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Configuración supervisada de puntos de venta y parámetros físicos
                </p>
              </div>
              <span className="text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200 px-2.5 py-1 rounded-full inline-flex items-center gap-1 shrink-0">
                <Lock className="w-3 h-3" />
                Solo lectura
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-petroleo-50/70 border border-petroleo/20 text-[11px] font-semibold text-petroleo flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-petroleo shrink-0 mt-0.5" />
              <span>
                Datos supervisados por GR Estudio. Si trabajás sin local ni alquiler afectado, permanecen en 0.
              </span>
            </div>

            <div className="space-y-2.5">
              {unidades.map((u) => (
                <div
                  key={u.id}
                  className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-1.5"
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-black text-petroleo">
                      {u.tipo === 'COMERCIO' ? '🛍️' : '🔧'} {u.nombreComercial}
                    </span>
                    {u.esPrincipal && (
                      <span className="text-[9px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                        Principal
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {u.tipo === 'COMERCIO' ? 'Comercio (Productos)' : 'Servicios'} · PV ARCA{' '}
                    {String(u.puntoVentaArca || 1).padStart(4, '0')}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {u.superficieM2} m² · {u.energiaKwh} kWh/año · Alquiler {formatARS(u.alquilerAnual)}/año
                  </p>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSolicitarActualizacionEstudio}
              className="w-full py-2.5 px-3 rounded-xl border border-petroleo/30 bg-white hover:bg-petroleo-50/50 text-petroleo font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition"
            >
              <MessageCircle className="w-4 h-4 text-ladrillo" />
              <span>Solicitar actualización al Estudio</span>
            </button>
          </div>
        </section>
      )}

      {subVista === 'estado' && rm && (
        <div className="space-y-4">
          {/* 1. TOPE ANUAL UNIFICADO (12 MESES MÓVILES) */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-ladrillo">
                  Regla 1 · Tope Anual Unificado (12m)
                </span>
                <h3 className="text-sm font-black text-petroleo">
                  Todas tus actividades sumadas
                </h3>
              </div>
              <span
                className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${
                  rm.superaTopeCatKVigente || rm.pctTopeCategoria > 100
                    ? 'bg-red-100 text-red-800 border-red-200'
                    : rm.pctTopeCategoria >= 80
                      ? 'bg-amber-100 text-amber-900 border-amber-200'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}
              >
                {rm.pctTopeCategoria.toFixed(1)}% Cat. {rm.categoriaActual}
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between font-bold">
                <span className="text-slate-600">Facturación unificada 12m:</span>
                <strong className="text-petroleo tabular-nums">{formatARS(facturacion12mUnificada)}</strong>
              </div>
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                <div
                  className={`h-full rounded-full ${
                    rm.pctTopeCategoria > 100
                      ? 'bg-red-600'
                      : rm.pctTopeCategoria >= 80
                        ? 'bg-amber-500'
                        : 'bg-petroleo'
                  }`}
                  style={{ width: `${Math.min(100, rm.pctTopeCategoria)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Tope Cat. {rm.categoriaActual}: {formatARS(rm.topeCat)}</span>
                <span>Tope Cat. K vigente: {formatARS(TOPE_CATEGORIA_K_VIGENTE)}</span>
              </div>
            </div>
          </section>

          {/* 2. RADAR DE ACTIVIDAD PRINCIPAL (% COMERCIO vs % SERVICIOS) */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-ladrillo">
                  Regla 2 · Radar de Actividad Principal
                </span>
                <h3 className="text-sm font-black text-petroleo">
                  % Comercio vs. % Servicios
                </h3>
              </div>
              <span className="text-[10px] font-extrabold bg-petroleo-50 text-petroleo border border-petroleo/20 px-2.5 py-0.5 rounded-full">
                Principal: {rm.radar.actividadDeclaradaPrincipal}
              </span>
            </div>

            {/* Barra comparativa */}
            <div className="w-full h-4 rounded-full overflow-hidden bg-slate-100 border border-slate-200 flex">
              <div
                className="bg-ladrillo h-full transition-all duration-500"
                style={{ width: `${rm.radar.porcentajeComercio}%` }}
                title={`Comercio ${rm.radar.porcentajeComercio}%`}
              />
              <div
                className="bg-petroleo h-full transition-all duration-500"
                style={{ width: `${rm.radar.porcentajeServicios}%` }}
                title={`Servicios ${rm.radar.porcentajeServicios}%`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-ladrillo-50/70 border border-ladrillo/20 p-2.5">
                <span className="text-[10px] font-extrabold text-ladrillo uppercase block">
                  🛍️ Comercio ({rm.radar.porcentajeComercio}%)
                </span>
                <strong className="text-sm font-black text-petroleo tabular-nums">
                  {formatARS(rm.ingresosComercio)}
                </strong>
              </div>
              <div className="rounded-xl bg-petroleo-50/70 border border-petroleo/20 p-2.5">
                <span className="text-[10px] font-extrabold text-petroleo uppercase block">
                  🔧 Servicios ({rm.radar.porcentajeServicios}%)
                </span>
                <strong className="text-sm font-black text-petroleo tabular-nums">
                  {formatARS(rm.ingresosServicios)}
                </strong>
              </div>
            </div>

            {rm.radar.alertaActividadSecundariaSupera && (
              <div className="p-3 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  {rm.radar.mensajeAlertaRadar}. Conviene revisar con el estudio el cambio de actividad principal en ARCA (afecta tope Art. 20 y cuota mensual).
                </span>
              </div>
            )}
          </section>

          {/* 3. CONTROL DIFERENCIADO DE GASTOS ART. 20 (80% COMERCIO vs 40% SERVICIOS SOBRE CAT. K) */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-ladrillo">
                  Regla 3 · Tope Compras / Gastos Art. 20
                </span>
                <h3 className="text-sm font-black text-petroleo">
                  Límite {rm.art20.porcentajeLimiteTexto} sobre Categoría K ({rm.art20.tipoPrincipal})
                </h3>
              </div>
              <span
                className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                  rm.art20.alertaExclusion
                    ? 'bg-red-100 text-red-800 border-red-200'
                    : rm.art20.alertaPreventiva
                      ? 'bg-amber-100 text-amber-900 border-amber-200'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}
              >
                {rm.art20.porcentajeConsumido.toFixed(1)}% usado
              </span>
            </div>

            <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
              <div
                className={`h-full rounded-full ${
                  rm.art20.alertaExclusion
                    ? 'bg-red-600'
                    : rm.art20.alertaPreventiva
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{ width: `${Math.min(100, rm.art20.porcentajeConsumido)}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-200">
                <span className="text-slate-500 font-semibold block">Gastos acumulados:</span>
                <strong className="text-petroleo font-black tabular-nums">
                  {formatARS(rm.art20.totalGastos)}
                </strong>
              </div>
              <div className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-200">
                <span className="text-slate-500 font-semibold block">
                  Tope {rm.art20.porcentajeLimiteTexto} s/ Cat. K:
                </span>
                <strong className="text-slate-900 font-black tabular-nums">
                  {formatARS(rm.art20.limiteArt20)}
                </strong>
              </div>
            </div>
          </section>

          {/* 4. CONSOLIDACIÓN DE PARÁMETROS FÍSICOS (SOLO LECTURA) */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-ladrillo">
                  Regla 4 · Parámetros Físicos Consolidados
                </span>
                <h3 className="text-sm font-black text-petroleo">
                  Suma de todas las unidades vs. Cat. {rm.categoriaActual}
                </h3>
              </div>
              <span className="text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-full inline-flex items-center gap-1 shrink-0">
                <Lock className="w-3 h-3" />
                Solo lectura
              </span>
            </div>

            <p className="text-[11px] font-semibold text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
              Datos supervisados por GR Estudio. Si trabajás sin local ni alquiler afectado, permanecen en 0.
            </p>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div
                className={`rounded-2xl p-2.5 border ${
                  rm.parametrosFisicos.superaSuperficie
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : 'bg-[#F8FAFC] border-slate-200 text-slate-800'
                }`}
              >
                <span className="text-[10px] font-bold uppercase block opacity-75">Superficie</span>
                <strong className="text-sm font-black block mt-0.5">
                  {rm.parametrosFisicos.superficieTotalM2} m²
                </strong>
                <span className="text-[10px] opacity-75">
                  Máx: {rm.parametrosFisicos.limiteSuperficieM2} m²
                </span>
              </div>

              <div
                className={`rounded-2xl p-2.5 border ${
                  rm.parametrosFisicos.superaEnergia
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : 'bg-[#F8FAFC] border-slate-200 text-slate-800'
                }`}
              >
                <span className="text-[10px] font-bold uppercase inline-flex items-center gap-0.5 opacity-75">
                  <Zap className="w-3 h-3" /> Energía
                </span>
                <strong className="text-sm font-black block mt-0.5">
                  {rm.parametrosFisicos.energiaTotalKwh} kWh
                </strong>
                <span className="text-[10px] opacity-75">
                  Máx: {rm.parametrosFisicos.limiteEnergiaKwh}
                </span>
              </div>

              <div
                className={`rounded-2xl p-2.5 border ${
                  rm.parametrosFisicos.superaAlquiler
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : 'bg-[#F8FAFC] border-slate-200 text-slate-800'
                }`}
              >
                <span className="text-[10px] font-bold uppercase inline-flex items-center gap-0.5 opacity-75">
                  <Building2 className="w-3 h-3" /> Alquiler
                </span>
                <strong className="text-xs font-black block mt-0.5 truncate">
                  {formatARS(rm.parametrosFisicos.alquilerTotalAnual)}
                </strong>
                <span className="text-[10px] opacity-75 truncate block">
                  Máx: {formatARS(rm.parametrosFisicos.limiteAlquilerAnual)}
                </span>
              </div>
            </div>

            {rm.parametrosFisicos.alertaParametrosFisicos && (
              <div className="p-3 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  La suma de m², kWh o alquileres supera el límite de Categoría {rm.categoriaActual}. Categoría mínima requerida por parámetros físicos: <strong>{rm.parametrosFisicos.categoriaMinimaFisicos}</strong>.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleSolicitarActualizacionEstudio}
              className="w-full py-2.5 px-3 rounded-xl border border-petroleo/30 bg-white hover:bg-petroleo-50/50 text-petroleo font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition"
            >
              <MessageCircle className="w-4 h-4 text-ladrillo" />
              <span>Solicitar actualización al Estudio</span>
            </button>
          </section>

          <button
            type="button"
            onClick={() => {
              if (!simuladorPermitido) {
                onAbrirUpgradePlan?.({
                  motivo: 'El Simulador de Recategorización está disponible desde Plan Plus.',
                  recursoBloqueado: 'Simulador de Monotributo'
                });
                return;
              }
              setSubVista('simulador');
            }}
            className="w-full py-3.5 px-4 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm"
          >
            <Calculator className="w-4 h-4 text-hueso" />
            <span>Simular: ¿Cuánto más puedo facturar?</span>
            {!simuladorPermitido && <Lock className="w-3.5 h-3.5 text-amber-300" />}
          </button>
        </div>
      )}

      {subVista === 'tramites' && (
        <div className="space-y-4">
          <NovedadesBanner novedades={novedades} />

          {/* NOTIFICACIONES PUSH */}
          {estadoPush.soportado && !estadoPush.suscriptoEnEsteCelular && (
            <section className="bg-white rounded-3xl shadow-sm border-2 border-ladrillo/40 p-4 space-y-2.5">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-2xl bg-ladrillo-50 text-ladrillo flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-black text-petroleo">
                    Recibí tus VEPs y Facturas con aviso al celular
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    {estadoPush.permiso === 'denied'
                      ? 'Habilitá las notificaciones desde la configuración de tu navegador.'
                      : 'Activá los avisos para enterarte apenas el estudio suba tus PDFs.'}
                  </p>
                </div>
              </div>
              {estadoPush.permiso !== 'denied' && (
                <button
                  type="button"
                  disabled={activandoPush}
                  onClick={handleActivarNotificaciones}
                  className="w-full py-2.5 px-3 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs"
                >
                  {activandoPush ? 'Activando...' : 'Activar notificaciones en este celular'}
                </button>
              )}
            </section>
          )}

          {/* PRÓXIMO VENCIMIENTO Y DESGLOSE CUOTA */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-ladrillo-50 text-ladrillo flex items-center justify-center">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-petroleo">Próximo Vencimiento</h3>
                  <p className="text-[11px] text-slate-500">Cuota mensual Monotributo</p>
                </div>
              </div>
              <span className={`text-xs font-extrabold px-3 py-1 rounded-full border ${estiloPago.cls}`}>
                {estiloPago.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-[#F8FAFC] rounded-2xl p-3.5 border border-slate-200/70">
              <div>
                <span className="text-[11px] font-bold uppercase text-slate-500 block">
                  Fecha límite
                </span>
                <p className="text-base font-black text-slate-900 mt-0.5">
                  {formatFechaAR(cliente?.Fecha_Proximo_Vencimiento)}
                </p>
                <span className="text-[11px] text-slate-500">
                  Día {cliente?.Dia_Vencimiento || 20} de cada mes
                </span>
              </div>
              <div className="text-right">
                <span className="text-[11px] font-bold uppercase text-slate-500 block">
                  Importe cuota
                </span>
                <p className="text-base font-black text-petroleo mt-0.5">
                  {esExentoCuota ? '$ 0,00' : formatARS(cliente?.Importe_Cuota)}
                </p>
                <span className="text-[11px] text-slate-500">
                  Cat. {cliente?.Categoria_Actual} · IIBB {aplicaIibbLabel}
                </span>
              </div>
            </div>

            {cuotaDesgloseActual && (
              <div className="space-y-2 pt-1 border-t border-slate-100 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-petroleo">Perfil: {condicionPerfilLabel}</span>
                  <span className="text-slate-500 font-bold">IIBB: {aplicaIibbLabel}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                    <span className="text-[10px] font-bold text-slate-500 block">Impuesto</span>
                    <strong className="font-black text-slate-900">
                      {formatARS(cuotaDesgloseActual.impuesto)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                    <span className="text-[10px] font-bold text-slate-500 block">SIPA</span>
                    <strong className="font-black text-slate-900">
                      {formatARS(cuotaDesgloseActual.sipa)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                    <span className="text-[10px] font-bold text-slate-500 block">Obra Social</span>
                    <strong className="font-black text-slate-900">
                      {formatARS(cuotaDesgloseActual.obraSocial)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                    <span className="text-[10px] font-bold text-slate-500 block">IIBB</span>
                    <strong className="font-black text-slate-900">
                      {formatARS(cuotaDesgloseActual.iibb)}
                    </strong>
                  </div>
                </div>
                {exencionesActivas.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {exencionesActivas.map((ex, i) => (
                      <span
                        key={i}
                        className="text-[10px] font-extrabold bg-hueso text-petroleo border border-hueso-border px-2 py-0.5 rounded-full"
                      >
                        {ex}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* PLAN ACTIVO */}
          {planActivo && (
            <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown className="w-4 h-4 text-ladrillo" />
                  <span className="text-xs font-black text-petroleo">
                    {planActivo.nombre || 'Plan Básico'}
                  </span>
                </div>
                {String(planActivo.codigo || '').toUpperCase() !== 'ELITE' && onAbrirUpgradePlan && (
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirUpgradePlan({
                        motivo: 'Consultá los beneficios de Plan Plus y Plan Elite.',
                        recursoBloqueado: 'Mejora de plan'
                      })
                    }
                    className="text-[11px] font-extrabold text-ladrillo bg-ladrillo-50 px-2.5 py-1 rounded-xl border border-ladrillo/20"
                  >
                    Mejorar plan
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2">
                  <span className="text-[10px] font-bold text-slate-500 block">Facturas del mes</span>
                  <strong className="font-black text-petroleo">
                    {facturasMesUso} / {maxFacturasMes === null ? 'Ilimitadas' : maxFacturasMes}
                  </strong>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2">
                  <span className="text-[10px] font-bold text-slate-500 block">Gastos del mes</span>
                  <strong className="font-black text-petroleo">
                    {gastosMesUso} / {maxGastosMes === null ? 'Ilimitados' : maxGastosMes}
                  </strong>
                </div>
              </div>
            </section>
          )}

          {/* ACCESOS RÁPIDOS VEP / CONSTANCIA / DOCUMENTOS */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setModalVep(true)}
              className="bg-white hover:bg-petroleo-50/40 rounded-3xl p-4 shadow-sm border border-slate-200/80 text-left space-y-2"
            >
              <div className="w-10 h-10 rounded-2xl bg-petroleo text-white flex items-center justify-center">
                <Receipt className="w-5 h-5" />
              </div>
              <p className="text-sm font-black text-petroleo leading-tight">Pedir / Descargar VEP</p>
            </button>

            <button
              type="button"
              onClick={() => setModalConstancia(true)}
              className="bg-white hover:bg-ladrillo-50/40 rounded-3xl p-4 shadow-sm border border-slate-200/80 text-left space-y-2"
            >
              <div className="w-10 h-10 rounded-2xl bg-ladrillo text-white flex items-center justify-center">
                <FileBadge2 className="w-5 h-5" />
              </div>
              <p className="text-sm font-black text-petroleo leading-tight">Constancia Monotributo</p>
            </button>
          </div>

          {onIrADocumentos && (
            <button
              type="button"
              onClick={onIrADocumentos}
              className="w-full bg-white hover:bg-petroleo-50/40 rounded-2xl shadow-sm border border-slate-200/80 px-4 py-3 flex items-center justify-between"
            >
              <span className="inline-flex items-center gap-2 text-xs font-black text-petroleo">
                <FileDown className="w-4 h-4" />
                Documentos del Estudio ({cantidadDocumentos})
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          )}

          {/* BUZÓN DE ALERTAS ARCA */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-petroleo flex items-center gap-2">
                <Bell className="w-4 h-4 text-ladrillo" />
                Buzón de Alertas ARCA ({alertasArca.length})
              </h3>
            </div>
            {alertasArca.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-2xl">
                No tenés notificaciones pendientes en tu buzón fiscal.
              </p>
            ) : (
              <div className="space-y-2">
                {alertasArca.map((a) => {
                  const abierta = alertaExpandida === a.id;
                  return (
                    <div
                      key={a.id}
                      className="rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setAlertaExpandida(abierta ? null : a.id)}
                        className="w-full p-3 text-left flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-black text-petroleo truncate">{a.titulo}</p>
                          <p className="text-[10px] text-slate-500">
                            {formatFechaAR(a.fecha)} · {a.origen}
                          </p>
                        </div>
                        {abierta ? (
                          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                      </button>
                      {abierta && (
                        <div className="px-3 pb-3 pt-1 text-xs text-slate-700 border-t border-slate-200/60">
                          {a.detalle}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODAL VEP */}
      {modalVep && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-base">VEP de Pago</h4>
              <button type="button" onClick={() => setModalVep(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {vepReal && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <p className="font-black text-emerald-900">
                    VEP disponible ({vepReal.impuesto})
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleDescargarVep}
                      className="py-2 rounded-xl bg-petroleo text-white font-extrabold flex items-center justify-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCompartirVepReal}
                      className="py-2 rounded-xl bg-ladrillo text-white font-extrabold flex items-center justify-center gap-1"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Compartir</span>
                    </button>
                  </div>
                </div>
              )}

              {vepPendiente && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                  Tenés una solicitud de VEP en proceso.
                </div>
              )}

              <form onSubmit={handleEnviarSolicitudVep} className="space-y-3">
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">Impuesto</label>
                  <select
                    value={vepImpuesto}
                    onChange={(e) => setVepImpuesto(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold"
                  >
                    {IMPUESTOS_VEP.map((imp) => (
                      <option key={imp} value={imp}>{imp}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">Período</label>
                    <input
                      type="month"
                      value={vepPeriodo}
                      onChange={(e) => setVepPeriodo(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">Red de pago</label>
                    <select
                      value={vepRed}
                      onChange={(e) => setVepRed(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                    >
                      {REDES_PAGO.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <input
                  type="text"
                  value={vepNota}
                  onChange={(e) => setVepNota(e.target.value)}
                  placeholder="Observación opcional..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
                <button
                  type="submit"
                  disabled={enviandoVep}
                  className="w-full py-3 rounded-2xl bg-ladrillo text-white font-black flex items-center justify-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  <span>{enviandoVep ? 'Enviando...' : 'Solicitar nuevo VEP al estudio'}</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONSTANCIA */}
      {modalConstancia && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-base">Constancia de Monotributo</h4>
              <button type="button" onClick={() => setModalConstancia(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDescargarConstancia}
                  className="py-3 rounded-2xl bg-petroleo text-white font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleCompartirConstancia}
                  className="py-3 rounded-2xl bg-ladrillo text-white font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir</span>
                </button>
              </div>
              <button
                type="button"
                disabled={enviandoConstancia}
                onClick={handleSolicitarConstancia}
                className="w-full py-3 rounded-2xl border-2 border-petroleo text-petroleo font-extrabold"
              >
                {enviandoConstancia
                  ? 'Enviando pedido...'
                  : 'Pedir constancia actualizada en ARCA al estudio'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
