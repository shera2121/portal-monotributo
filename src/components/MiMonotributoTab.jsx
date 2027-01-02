import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  Building2,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Download,
  FileBadge2,
  FileDown,
  History,
  Lock,
  MessageCircle,
  Receipt,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  X,
  Zap
} from 'lucide-react';
import { ESTUDIO_INFO } from '../config.js';
import {
  compartirDocumento,
  descargarBlob,
  generarPdfConstancia
} from '../utils/documentHelpers.js';
import {
  formatARS,
  formatCUIT,
  formatFechaAR,
  formatearEtiquetaBadgeCuotaVep,
  formatearMesesImpagosHonorarios,
  formatearPeriodoMmYyyyAR,
  formatearTituloHonorariosPeriodo,
  getPeriodoActual
} from '../utils/fiscalCalculations.js';
import {
  guardarEstadoPushLocal,
  obtenerEstadoPush,
  suscribirDispositivoPush
} from '../utils/pushNotifications.js';
import { MAX_UNIDADES_EXPLOTACION } from '../utils/unidadesExplotacion.js';
import {
  findMinPlanForFeature,
  getMaxUnidadesPlan,
  isFeatureEnabled,
  normalizeQuotaLimit,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';
import {
  obtenerCanalCortoDebito,
  resolverEstadoVisualCuota
} from '../utils/medioPagoMono.js';
import ComprobantePagoModal from './ComprobantePagoModal.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import HistorialTab from './HistorialTab.jsx';
import LoadingOverlay from './LoadingOverlay.jsx';
import SimuladorTab from './SimuladorTab.jsx';

export const SUBTABS_MI_MONOTRIBUTO = [
  { id: 'cuota', label: 'Cuota / VEP' },
  { id: 'cuanto', label: 'Mis Topes' },
  { id: 'actividad', label: 'Mi Actividad' }
];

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
  solicitudesDocumentos = [],
  ventas = [],
  comprasGastos = [],
  cantidadDocumentos = 0,
  subTabExterna = '',
  subTabNonce = 0,
  actualizando = false,
  esSesionDemo = false,
  soloLecturaMora = false,
  onNotificarAlertaEstudio,
  onGuardarSuscripcionPush,
  onSolicitarVep,
  onSolicitarConstancia,
  onSolicitarDocumento,
  onCrearUnidad = null,
  onEliminarUnidad = null,
  onDescargarArchivoDocumento = null,
  documentosVigentes = null,
  historialVep = [],
  ultimaConstanciaPago = null,
  onSubirComprobante,
  onAbrirUpgradePlan,
  onAbrirImportarHistorialArca = null,
  onToast
}) {
  const [subVista, setSubVista] = useState('cuota'); // 'cuota' | 'cuanto' | 'actividad'
  const [simuladorAbierto, setSimuladorAbierto] = useState(false);
  const [detalleCuotaAbierto, setDetalleCuotaAbierto] = useState(false);
  const [documentosAbiertos, setDocumentosAbiertos] = useState(false);
  const [alertaExpandida, setAlertaExpandida] = useState(null);

  useEffect(() => {
    if (!subTabExterna) return;
    if (
      subTabExterna === 'cuanto' ||
      subTabExterna === 'estado' ||
      subTabExterna === 'topes' ||
      subTabExterna === 'mis-topes'
    ) {
      setSubVista('cuanto');
      setSimuladorAbierto(false);
    } else if (subTabExterna === 'simulador') {
      setSubVista('cuanto');
      setSimuladorAbierto(true);
    } else if (subTabExterna === 'actividad' || subTabExterna === 'unidades') {
      setSubVista('actividad');
      setSimuladorAbierto(false);
    } else if (subTabExterna === 'cuota' || subTabExterna === 'tramites') {
      setSubVista('cuota');
      setSimuladorAbierto(false);
    }
  }, [subTabExterna, subTabNonce]);

  // VEP, Constancia & Pagos Modals
  const [modalVep, setModalVep] = useState(false);
  const [modalConstancia, setModalConstancia] = useState(false);
  const [modalPagoTipo, setModalPagoTipo] = useState(null); // null | 'PAGO_VEP' | 'PAGO_HONORARIOS'
  const [vepImpuesto, setVepImpuesto] = useState('Monotributo');
  const [vepPeriodo, setVepPeriodo] = useState(getPeriodoActual());
  const [vepRed, setVepRed] = useState('PagoMisCuentas');
  const [vepNota, setVepNota] = useState('');
  const [enviandoVep, setEnviandoVep] = useState(false);
  const [enviandoConstancia, setEnviandoConstancia] = useState(false);
  const [enviandoDocTipo, setEnviandoDocTipo] = useState('');
  const [curCopiado, setCurCopiado] = useState(false);
  const [formUnidadAbierto, setFormUnidadAbierto] = useState(false);
  const [nuevaUnidadNombre, setNuevaUnidadNombre] = useState('');
  const [nuevaUnidadRubro, setNuevaUnidadRubro] = useState('SERVICIOS');
  const [nuevaUnidadPv, setNuevaUnidadPv] = useState('1');
  const [guardandoUnidad, setGuardandoUnidad] = useState(false);
  const [errorUnidad, setErrorUnidad] = useState('');

  // Push notifications
  const [estadoPush, setEstadoPush] = useState(() => obtenerEstadoPush(cliente?.CUIT));
  const [activandoPush, setActivandoPush] = useState(false);

  useEffect(() => {
    setEstadoPush(obtenerEstadoPush(cliente?.CUIT));
  }, [cliente?.CUIT]);

  useEffect(() => {
    if (!modalVep && !modalConstancia) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (modalVep && !enviandoVep) setModalVep(false);
        if (modalConstancia && !enviandoConstancia) setModalConstancia(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalVep, modalConstancia, enviandoVep, enviandoConstancia]);

  const planActivo = planInfo || cliente?.planInfo || null;
  const planCfg = resolvePlanConfig({ ...(planActivo || {}), planInfo: planActivo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo: planActivo });
  const simuladorPermitido = isFeatureEnabled(planCfg, 'habilitaSimuladorFacturacion', { esSesionDemo });
  const permiteSemaforoTopes = isFeatureEnabled(planCfg, 'habilitaSemaforoTopes', { esSesionDemo });
  const permiteConstanciasEstudio = isFeatureEnabled(planCfg, 'habilitaConstanciasEstudio', { esSesionDemo });
  const permiteAlertasDfe = isFeatureEnabled(planCfg, 'habilitaAlertasDfe', { esSesionDemo });
  const permiteWhatsappContador = isFeatureEnabled(planCfg, 'habilitaWhatsappContador', { esSesionDemo });
  const permiteGestionIntegralDgr = isFeatureEnabled(planCfg, 'habilitaGestionIntegralDgr', { esSesionDemo });
  const minPlanSimulador = findMinPlanForFeature(planesComparativa, 'habilitaSimuladorFacturacion', planCfg);
  const minPlanSemaforo = findMinPlanForFeature(planesComparativa, 'habilitaSemaforoTopes', planCfg);
  const minPlanConstancias = findMinPlanForFeature(planesComparativa, 'habilitaConstanciasEstudio', planCfg);
  const minPlanAlertasDfe = findMinPlanForFeature(planesComparativa, 'habilitaAlertasDfe', planCfg);
  const minPlanGestionDgr = findMinPlanForFeature(planesComparativa, 'habilitaGestionIntegralDgr', planCfg);
  const bloqueadoTramitesMora = !esSesionDemo && soloLecturaMora;
  const maxFacturasMes = normalizeQuotaLimit(planCfg.maxFacturasMes);
  const maxGastosMes = normalizeQuotaLimit(planCfg.maxGastosMes);
  const maxExtractosMes = normalizeQuotaLimit(planCfg.maxExtractosMes);
  const maxUnidadesPlan = getMaxUnidadesPlan(planCfg);
  const unidadesExcedidasPlan = unidades.length > maxUnidadesPlan;
  const facturasMesUso = Number(planActivo?.usoMes?.facturasMes ?? planActivo?.usoActual?.facturasMes ?? 0);
  const gastosMesUso = Number(planActivo?.usoMes?.gastosMes ?? planActivo?.usoActual?.gastosMes ?? 0);
  const extractosMesUso = Number(planActivo?.usoMes?.extractosMes ?? planActivo?.usoActual?.extractosMes ?? 0);

  const estadoCuotaVisual = resolverEstadoVisualCuota(cliente, calculos);
  const esExentoCuota = estadoCuotaVisual.exento;
  const periodoActualArMmYyyy = formatearPeriodoMmYyyyAR(
    cliente?.honorariosPeriodoActual || cliente?.periodoActual || getPeriodoActual()
  );
  const {
    esDebitoActivo,
    debitoRechazado,
    medioPagoMono,
    pagado: cuotaYaPagada
  } = estadoCuotaVisual;
  const vepRealTemp =
    cliente?.vepDisponible &&
    (cliente.vepDisponible.urlDescarga ||
      cliente.vepDisponible.downloadUrl ||
      cliente.vepDisponible.urlPdf ||
      cliente.vepDisponible.urlVista)
      ? cliente.vepDisponible
      : null;
  const estiloPago =
    !esExentoCuota && !cuotaYaPagada && !esDebitoActivo && !debitoRechazado && vepRealTemp
      ? {
          label: `VEP ${vepRealTemp.periodo || periodoActualArMmYyyy} listo para pagar`,
          cls: 'bg-petroleo-50 text-petroleo border-petroleo/25'
        }
      : {
          label: formatearEtiquetaBadgeCuotaVep(estadoCuotaVisual, periodoActualArMmYyyy),
          cls: estadoCuotaVisual.cls
        };
  const canalDebitoCorto = obtenerCanalCortoDebito(medioPagoMono);

  const honorarioMensualNum = Number(cliente?.honorarioMensual ?? cliente?.Honorario_Mensual ?? 0) || 0;
  const diaVtoHonNum = Number(cliente?.diaVtoHonorario ?? 10) || 10;
  const tituloHonorariosPeriodo = formatearTituloHonorariosPeriodo(periodoActualArMmYyyy, diaVtoHonNum);
  const mesesImpagosHonorariosTexto = formatearMesesImpagosHonorarios(
    cliente?.honorariosPeriodosImpagos,
    periodoActualArMmYyyy
  );
  const estadoHonNorm = String(cliente?.estadoHonorarios || 'PENDIENTE').toUpperCase();
  const esHonPagado =
    !estadoHonNorm.includes('NO PAGADO') &&
    !estadoHonNorm.includes('PENDIENTE') &&
    (estadoHonNorm.includes('PAG') || estadoHonNorm.includes('CONFIRMAD'));
  const estiloHonorarios = esHonPagado
    ? { label: 'Pagado', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
    : estadoHonNorm.includes('VENC')
      ? { label: 'Vencido', cls: 'bg-red-100 text-red-800 border-red-200' }
      : estadoHonNorm.includes('POR VENCER')
        ? { label: 'Por vencer', cls: 'bg-amber-100 text-amber-900 border-amber-200' }
        : { label: 'Pendiente / No pagado', cls: 'bg-amber-100 text-amber-900 border-amber-200' };

  const constanciaVigenteObj =
    cliente?.constanciaDisponible?.vigente && cliente?.constanciaDisponible?.urlPdf
      ? cliente.constanciaDisponible
      : null;
  const constanciaDesactualizada = Boolean(
    cliente?.constanciaDisponible && !cliente?.constanciaDisponible?.vigente
  );
  const constanciaPendiente = Boolean(
    cliente?.constanciaSolicitadaPendiente || cliente?.solicitudConstanciaPendiente
  );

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

  const handleDescargarVep = async (download = true) => {
    const linkDescarga =
      vepReal?.urlDescarga || vepReal?.downloadUrl || vepReal?.urlPdf || vepReal?.urlVista || '';
    const docId = vepReal?.docId || cliente?.VEP_Actual_Doc_Id || '';
    if (!linkDescarga && !docId) {
      onToast?.('Todavía no tenés un VEP real disponible para descargar.', 'error');
      return;
    }
    await handleDescargarUrlDocumento(
      linkDescarga,
      `VEP ${vepReal?.periodo || periodoActualArMmYyyy}`,
      docId,
      download
    );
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
    if (bloqueadoTramitesMora) {
      onToast?.('Tu cuenta está en modo solo lectura (día 20). Regularizá tus honorarios para solicitar nuevos VEPs.', 'error');
      return;
    }
    const esImpuestoDgr =
      String(vepImpuesto || '').toLowerCase().includes('dgr') ||
      String(vepImpuesto || '').toLowerCase().includes('ingresos brutos') ||
      String(vepImpuesto || '').toLowerCase().includes('convenio') ||
      String(vepImpuesto || '').toLowerCase().includes('otro');
    if (esImpuestoDgr && !permiteGestionIntegralDgr) {
      setModalVep(false);
      onAbrirUpgradePlan?.({
        motivo: `La liquidación y emisión de VEPs de DGR Salta, IIBB y Convenio Multilateral es exclusiva de ${minPlanGestionDgr.nombreVisible}.`,
        recursoBloqueado: 'Gestión integral DGR Salta / IIBB / CM'
      });
      return;
    }
    if (!permiteConstanciasEstudio && !permiteGestionIntegralDgr) {
      setModalVep(false);
      onAbrirUpgradePlan?.({
        motivo: `La solicitud de VEPs al estudio está disponible desde ${minPlanConstancias.nombreVisible}.`,
        recursoBloqueado: 'Solicitud de VEP al estudio'
      });
      return;
    }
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

  const handleDescargarConstancia = async () => {
    if (constanciaVigenteObj?.urlPdf || constanciaVigenteObj?.docId) {
      await handleDescargarUrlDocumento(
        constanciaVigenteObj.urlPdf || constanciaVigenteObj.downloadUrl || '',
        'Constancia Monotributo',
        constanciaVigenteObj.docId || constanciaVigenteObj.id || ''
      );
      return;
    }
    onToast?.(
      'Tu constancia está desactualizada o sin emitir para el mes actual. Solicitá una renovación al estudio.',
      'error'
    );
  };

  const handleCompartirConstancia = async () => {
    if (!constanciaVigenteObj?.urlPdf) {
      onToast?.('Primero solicitá la constancia vigente del mes al estudio.', 'error');
      return;
    }
    const res = await compartirDocumento({
      titulo: `Constancia Monotributo — ${cliente.Cliente}`,
      texto: `Constancia Monotributo (${cliente.Cliente} — CUIT ${formatCUIT(cliente.CUIT)})`,
      url: constanciaVigenteObj.urlPdf,
      nombreArchivo: `Constancia_Monotributo_${cliente.CUIT}.pdf`
    });
    if (res.shared) {
      onToast?.('Constancia lista para compartir.');
    }
  };

  const handleSolicitarConstancia = async () => {
    if (bloqueadoTramitesMora) {
      onToast?.('Tu cuenta está en modo solo lectura (día 20). Regularizá tus honorarios para pedir trámites nuevos.', 'error');
      return;
    }
    if (!permiteConstanciasEstudio) {
      setModalConstancia(false);
      onAbrirUpgradePlan?.({
        motivo: `Las constancias del estudio (Inscripción, F.184, F.152) están disponibles desde ${minPlanConstancias.nombreVisible}.`,
        recursoBloqueado: 'Constancias del estudio'
      });
      return;
    }
    setEnviandoConstancia(true);
    try {
      await onSolicitarConstancia?.({ tipo: 'Constancia de Monotributo / Inscripción' });
      setModalConstancia(false);
    } finally {
      setEnviandoConstancia(false);
    }
  };

  const docsVigentesEff = documentosVigentes || cliente?.documentosVigentes || null;
  const f184Obj = docsVigentesEff?.f184 || null;
  const f152Obj = docsVigentesEff?.f152 || null;
  const historialVepEff =
    Array.isArray(historialVep) && historialVep.length > 0
      ? historialVep
      : Array.isArray(cliente?.historialVep)
        ? cliente.historialVep
        : [];
  const ultimaConstPagoEff =
    ultimaConstanciaPago ||
    cliente?.ultimaConstanciaPago ||
    historialVepEff.find((h) => h?.comprobantePago && (h.comprobantePago.url || h.comprobantePago.urlPdf))?.comprobantePago ||
    null;

  const handleCopiarCur = async (curTexto) => {
    const limpio = String(curTexto || '').replace(/\D/g, '');
    if (!limpio) {
      onToast?.('Todavía no hay un CUR cargado para copiar.', 'error');
      return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(limpio);
      } else {
        const ta = document.createElement('textarea');
        ta.value = limpio;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCurCopiado(true);
      onToast?.(`CUR copiado: ${limpio}`);
      setTimeout(() => setCurCopiado(false), 2000);
    } catch {
      onToast?.('No se pudo copiar el CUR automáticamente.', 'error');
    }
  };

  const handleDescargarUrlDocumento = async (url, label, docIdExplicito = '', download = true) => {
    const urlStr = String(url || '').trim();
    const matchProxy = urlStr.match(/\/api\/portal\/core\/documentos\/([^/?#]+)\/archivo/i);
    const coreDocId = String(docIdExplicito || (matchProxy ? decodeURIComponent(matchProxy[1]) : '')).trim();

    if (coreDocId && onDescargarArchivoDocumento && !esSesionDemo) {
      try {
        const res = await onDescargarArchivoDocumento({
          docId: coreDocId,
          download,
          fallbackFilename: `${String(label || 'Documento').replace(/[^A-Za-z0-9_-]+/g, '_')}.pdf`
        });
        if (!res?.ok || !res?.blob) {
          onToast?.(
            res?.error || 'No se pudo descargar el archivo real desde Drive. Reintentá.',
            'error'
          );
          return;
        }
        if (!download && typeof window !== 'undefined' && typeof URL !== 'undefined') {
          const objUrl = URL.createObjectURL(res.blob);
          const win = window.open(objUrl, '_blank', 'noopener,noreferrer');
          if (!win) {
            descargarBlob(res.blob, res.filename || `${label || 'Documento'}.pdf`);
          }
          onToast?.(`Abriendo ${res.filename || label}...`);
          setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
          return;
        }
        descargarBlob(res.blob, res.filename || `${label || 'Documento'}.pdf`);
        onToast?.(`Descargando ${res.filename || label}...`);
      } catch (err) {
        onToast?.(err?.message || 'No se pudo descargar el archivo real desde Drive. Reintentá.', 'error');
      }
      return;
    }

    if (!urlStr) {
      onToast?.(`Este documento todavía no tiene un archivo PDF publicado (${label}).`, 'error');
      return;
    }
    window.open(urlStr, '_blank', 'noopener,noreferrer');
    onToast?.(`Abriendo ${label}...`);
  };

  const handleAgregarUnidadCore = async (e) => {
    e?.preventDefault?.();
    setErrorUnidad('');
    if (bloqueadoTramitesMora) {
      setErrorUnidad('Tu cuenta está en modo solo lectura (día 20). Regularizá tus honorarios para agregar unidades.');
      return;
    }
    if (unidades.length >= maxUnidadesPlan) {
      onAbrirUpgradePlan?.({
        motivo: `Alcanzaste el cupo de ${maxUnidadesPlan} ${maxUnidadesPlan === 1 ? 'unidad' : 'unidades'} de tu ${planCfg.nombreVisible}. Actualizá tu plan para operar más unidades.`,
        recursoBloqueado: 'Unidades de explotación adicionales'
      });
      return;
    }
    const nombreLimpio = nuevaUnidadNombre.trim();
    if (!nombreLimpio) {
      setErrorUnidad('Ingresá el nombre comercial de la actividad.');
      return;
    }
    if (!onCrearUnidad) return;
    setGuardandoUnidad(true);
    try {
      await onCrearUnidad({
        nombre: nombreLimpio,
        tipo: nuevaUnidadRubro,
        punto_venta_arca: Math.max(1, Number(nuevaUnidadPv) || 1),
        es_principal: unidades.length === 0
      });
      setNuevaUnidadNombre('');
      setNuevaUnidadRubro('SERVICIOS');
      setNuevaUnidadPv('1');
      setFormUnidadAbierto(false);
    } catch (err) {
      if (err?.errorCode === 'PLAN_UNIT_LIMIT_REACHED' && onAbrirUpgradePlan) {
        onAbrirUpgradePlan({
          motivo: err.message,
          recursoBloqueado: 'Unidades de explotación adicionales'
        });
      }
      setErrorUnidad(err?.message || 'No se pudo agregar la unidad de explotación.');
    } finally {
      setGuardandoUnidad(false);
    }
  };

  const handleCompartirDocUrl = async ({ titulo, texto, url, nombreArchivo }) => {
    if (!url) {
      onToast?.('Todavía no hay un enlace PDF disponible para compartir.', 'error');
      return;
    }
    const res = await compartirDocumento({ titulo, texto, url, nombreArchivo });
    if (res?.shared) {
      onToast?.(
        res.method === 'open-url-fallback'
          ? 'Abriendo documento (este navegador no admite compartir directo).'
          : `${titulo} listo para compartir.`
      );
    }
  };

  const handleSolicitarDocEstudio = async (tipoDocumento, label) => {
    if (bloqueadoTramitesMora) {
      onToast?.('Tu cuenta está en modo solo lectura (día 20). Podés descargar los documentos ya emitidos o subir tu comprobante de pago.', 'error');
      return;
    }
    if (!permiteConstanciasEstudio) {
      onAbrirUpgradePlan?.({
        motivo: `La solicitud de ${label} está disponible desde ${minPlanConstancias.nombreVisible}.`,
        recursoBloqueado: label
      });
      return;
    }
    setEnviandoDocTipo(tipoDocumento);
    try {
      if (onSolicitarDocumento) {
        await onSolicitarDocumento({
          tipoDocumento,
          detalle: `Solicitud de actualización de ${label}`
        });
      } else {
        await onSolicitarConstancia?.({
          tipoDocumento,
          tipo: label
        });
      }
    } finally {
      setEnviandoDocTipo('');
    }
  };

  const handleSolicitarActualizacionEstudio = () => {
    if (bloqueadoTramitesMora) {
      onToast?.('Tu cuenta está en modo solo lectura (día 20). Regularizá tus honorarios para solicitar cambios.', 'error');
      return;
    }
    if (!permiteWhatsappContador) {
      onAbrirUpgradePlan?.({
        motivo: `Las consultas y gestiones directas con GR Estudio por WhatsApp están disponibles desde Plan Plus.`,
        recursoBloqueado: 'Consultas directas con GR Estudio'
      });
      return;
    }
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

  const handleAvisarCambioADebitoAutomatico = () => {
    if (bloqueadoTramitesMora) {
      onToast?.('Tu cuenta está en modo solo lectura (día 20). Regularizá tus honorarios para enviar avisos.', 'error');
      return;
    }
    if (!permiteWhatsappContador) {
      onAbrirUpgradePlan?.({
        motivo: 'Las consultas directas con GR Estudio por WhatsApp están disponibles desde Plan Plus.',
        recursoBloqueado: 'Aviso de débito automático al estudio'
      });
      return;
    }
    onNotificarAlertaEstudio?.({
      tipoAlerta: 'SOLICITUD_CAMBIO_DEBITO_AUTOMATICO',
      detalle: 'El contribuyente informó que adhirió o cambió su cuota de Monotributo a débito automático.'
    });
    const msgWhatsapp = `Hola GR Estudio! Soy ${cliente?.Cliente || 'contribuyente'} (CUIT ${formatCUIT(
      cliente?.CUIT
    )}). Te aviso que pasé mi cuota de Monotributo a Débito Automático para que actualicen mi medio de pago en el portal.`;
    const telEstudio = String(ESTUDIO_INFO.whatsappContacto || '').replace(/\D/g, '');
    const waUrl = telEstudio
      ? `https://wa.me/${telEstudio}?text=${encodeURIComponent(msgWhatsapp)}`
      : `https://wa.me/?text=${encodeURIComponent(msgWhatsapp)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    onToast?.('Aviso de débito automático enviado a GR Estudio.');
  };

  const handleAbrirVepRescate = () => {
    setVepImpuesto('Monotributo');
    setVepPeriodo(getPeriodoActual());
    setVepNota('Débito automático rechazado / no debitado — solicito VEP de rescate');
    setModalVep(true);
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
  const margenDisponible12m = rm ? Math.max(0, (rm.topeCat || 0) - facturacion12mUnificada) : 0;
  const importeCuotaMostrar = esExentoCuota
    ? 0
    : cuotaDesgloseActual?.total > 0
      ? cuotaDesgloseActual.total
      : cliente?.Importe_Cuota;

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
          <h2 className="text-lg font-black leading-tight pt-1">
            Mi Monotributo · Cat. {cliente?.Categoria_Actual || 'A'}
          </h2>
          <p className="text-[11px] text-petroleo-100 leading-snug">
            {unidades.length} {unidades.length === 1 ? 'actividad declarada' : 'unidades de explotación'} ·{' '}
            {rm?.esMixto
              ? 'Mixto (Comercio + Servicios)'
              : rm?.unidadPrincipal?.tipo === 'COMERCIO'
                ? 'Comercio'
                : rm?.unidadPrincipal?.tipo === 'ALQUILER'
                  ? 'Alquiler de Inmuebles'
                  : 'Servicios'}
          </p>
        </div>
      </section>

      {/* 3 SUB-PESTAÑAS CLARAS: Cuota / VEP | Mis Topes | Mi Actividad */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-2xl">
        {SUBTABS_MI_MONOTRIBUTO.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setSubVista(t.id);
              if (t.id !== 'cuanto') setSimuladorAbierto(false);
            }}
            className={`py-2.5 px-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
              subVista === t.id ? 'bg-petroleo text-white shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. SUB-PESTAÑA CUOTA / VEP */}
      {subVista === 'cuota' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
          <div className="space-y-4">
          {/* ARRIBA DEL PLIEGUE: PRÓXIMO VENCIMIENTO + 2 BOTONES PRINCIPALES */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-ladrillo-50 text-ladrillo flex items-center justify-center shrink-0">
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
                <p className="text-base font-black text-petroleo mt-0.5 tabular-nums">
                  {formatARS(importeCuotaMostrar)}
                </p>
                <span className="text-[11px] text-slate-500">
                  Cat. {cliente?.Categoria_Actual} · IIBB {aplicaIibbLabel}
                </span>
              </div>
            </div>

            {/* AVISO CONTEXTUAL DÉBITO AUTOMÁTICO O RESCATE */}
            {!esExentoCuota && !cuotaYaPagada && esDebitoActivo && (
              <div className="rounded-2xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-[11px] font-semibold text-petroleo leading-snug">
                Tu cuota se debita automáticamente por <strong>{canalDebitoCorto}</strong> alrededor del día{' '}
                {cliente?.Dia_Vencimiento || 20}. <strong>No generes un VEP manual</strong> para evitar pagar doble.
              </div>
            )}

            {debitoRechazado && (
              <div className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-[11px] font-bold text-red-900 leading-snug flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  El débito automático de este mes no pudo realizarse. Generá o pedí tu VEP de rescate e informá el comprobante acá abajo.
                </span>
              </div>
            )}

            {/* ESTADO EXPLÍCITO DEL VEP DEL MES: PAGADO | VEP_DISPONIBLE | SIN_VEP */}
            {!esExentoCuota && !esDebitoActivo && (
              cuotaYaPagada ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-extrabold text-emerald-900 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    Cuota {vepReal?.periodo || periodoActualArMmYyyy} pagada
                  </span>
                  {vepReal && (
                    <button
                      type="button"
                      onClick={() => void handleDescargarVep(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-[11px] font-extrabold hover:bg-emerald-100/60"
                    >
                      <Download className="w-3.5 h-3.5" /> Descargar VEP PDF
                    </button>
                  )}
                </div>
              ) : vepReal ? (
                <div className="rounded-2xl bg-petroleo-50/80 border border-petroleo/25 px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-petroleo inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      VEP {vepReal.periodo || periodoActualArMmYyyy} listo para pagar
                    </span>
                    {Number(vepReal.importe) > 0 && (
                      <span className="text-xs font-black text-petroleo tabular-nums">
                        {formatARS(vepReal.importe)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDescargarVep(false)}
                      className="flex-1 py-2 px-3 rounded-xl bg-white border border-petroleo/30 text-petroleo font-extrabold text-xs inline-flex items-center justify-center gap-1.5 hover:bg-petroleo/5"
                    >
                      <Receipt className="w-3.5 h-3.5 shrink-0" />
                      <span>Ver VEP</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDescargarVep(true)}
                      className="flex-1 py-2 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Descargar VEP PDF</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-amber-50/80 border border-amber-200 px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-amber-950">
                    Sin VEP {periodoActualArMmYyyy} cargado
                  </span>
                  {vepPendiente && (
                    <span className="text-[10px] font-extrabold text-amber-800">Solicitud en curso</span>
                  )}
                </div>
              )
            )}

            {/* BOTONES PRINCIPALES ARRIBA DEL PLIEGUE (sin duplicar Descargar VEP PDF si ya está la tarjeta VEP listo) */}
            {(() => {
              const mostrarTarjetaVepListoArriba =
                !esExentoCuota && !esDebitoActivo && !cuotaYaPagada && Boolean(vepReal) && !debitoRechazado;
              return (
                <div className={`grid ${mostrarTarjetaVepListoArriba ? 'grid-cols-1' : 'grid-cols-2'} gap-2.5`}>
                  {!mostrarTarjetaVepListoArriba &&
                    (esDebitoActivo && onSubirComprobante ? (
                      <button
                        type="button"
                        onClick={() => setModalPagoTipo('PAGO_VEP')}
                        className="py-3 px-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                      >
                        <Receipt className="w-4 h-4 shrink-0" />
                        <span>Informar débito / resumen</span>
                      </button>
                    ) : vepReal && !debitoRechazado ? (
                      <button
                        type="button"
                        onClick={() => void handleDescargarVep(true)}
                        className="py-3 px-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Descargar VEP PDF</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!permiteConstanciasEstudio && !permiteGestionIntegralDgr && !vepReal) {
                            onAbrirUpgradePlan?.({
                              motivo: `La solicitud y emisión de VEPs desde el estudio está disponible desde ${minPlanConstancias.nombreVisible}.`,
                              recursoBloqueado: 'Gestión de VEPs al estudio'
                            });
                            return;
                          }
                          setModalVep(true);
                        }}
                        className="py-3 px-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                      >
                        {!permiteConstanciasEstudio && !permiteGestionIntegralDgr && !vepReal ? (
                          <Lock className="w-4 h-4 shrink-0 text-amber-200" />
                        ) : (
                          <Receipt className="w-4 h-4 shrink-0" />
                        )}
                        <span>{debitoRechazado ? 'Pedir / Descargar VEP rescate' : 'Solicitar VEP'}</span>
                      </button>
                    ))}

                  <button
                    type="button"
                    onClick={() => {
                      if (!permiteConstanciasEstudio && !constanciaVigenteObj) {
                        onAbrirUpgradePlan?.({
                          motivo: `La solicitud y descarga de constancias (Inscripción, F.184 y F.152) está disponible desde ${minPlanConstancias.nombreVisible}.`,
                          recursoBloqueado: 'Constancias del estudio'
                        });
                        return;
                      }
                      setModalConstancia(true);
                    }}
                    className="py-3 px-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                  >
                    {!permiteConstanciasEstudio && !constanciaVigenteObj ? (
                      <Lock className="w-4 h-4 shrink-0 text-hueso" />
                    ) : (
                      <FileBadge2 className="w-4 h-4 shrink-0" />
                    )}
                    <span>Constancia Monotributo</span>
                  </button>
                </div>
              );
            })()}

            {onSubirComprobante && (
              <div className={`grid grid-cols-1 ${esDebitoActivo ? '' : 'sm:grid-cols-2'} gap-2 pt-1`}>
                {!esDebitoActivo && (
                  <button
                    type="button"
                    onClick={() => setModalPagoTipo('PAGO_VEP')}
                    className="py-2.5 px-3 rounded-xl border border-petroleo/30 bg-petroleo-50/70 hover:bg-petroleo-50 text-petroleo font-extrabold text-xs transition"
                  >
                    Subir comprobante de pago VEP
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalPagoTipo('PAGO_HONORARIOS')}
                  className="py-2.5 px-3 rounded-xl border border-ladrillo/30 bg-amber-50/60 hover:bg-amber-50 text-ladrillo-dark font-extrabold text-xs transition"
                >
                  Subir comprobante de Honorarios
                </button>
              </div>
            )}

            {esDebitoActivo ? (
              <button
                type="button"
                onClick={handleAbrirVepRescate}
                className="w-full text-center text-[11px] font-bold text-slate-600 hover:text-ladrillo underline pt-0.5 transition"
              >
                ¿No se debitó / rebotó? Pedir VEP de rescate
              </button>
            ) : (
              !esExentoCuota &&
              !debitoRechazado &&
              permiteWhatsappContador && (
                <button
                  type="button"
                  onClick={handleAvisarCambioADebitoAutomatico}
                  className="w-full text-center text-[11px] font-bold text-petroleo/80 hover:text-petroleo underline pt-0.5 transition"
                >
                  ¿Cambiaste a débito automático? Avisanos
                </button>
              )
            )}

            {/* TARJETA HONORARIOS DEL ESTUDIO */}
            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span
                    data-testid="honorarios-periodo-titulo"
                    className="text-[10px] font-bold uppercase text-slate-500 block"
                  >
                    {tituloHonorariosPeriodo}
                  </span>
                  <p className="text-sm font-black text-slate-900 tabular-nums">
                    {honorarioMensualNum > 0 ? formatARS(honorarioMensualNum) : 'A confirmar'}
                  </p>
                </div>
                <span className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border shrink-0 ${estiloHonorarios.cls}`}>
                  {estiloHonorarios.label}
                </span>
              </div>
              {mesesImpagosHonorariosTexto && (
                <p
                  data-testid="honorarios-meses-impagos"
                  className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-bold text-red-800"
                >
                  {mesesImpagosHonorariosTexto}
                </p>
              )}
            </div>

            {/* ACORDEÓN COMPACTO DESGLOSE DE CUOTA */}
            {cuotaDesgloseActual && (
              <div className="pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDetalleCuotaAbierto((p) => !p)}
                  className="w-full py-1.5 flex items-center justify-between text-xs font-extrabold text-petroleo"
                >
                  <span>Ver detalle de la cuota</span>
                  {detalleCuotaAbierto ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {detalleCuotaAbierto && (
                  <div className="space-y-2 pt-2 text-[11px]">
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <span className="font-extrabold text-petroleo">Perfil: {condicionPerfilLabel}</span>
                      <span className="text-slate-500 font-bold">IIBB: {aplicaIibbLabel}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                        <span className="text-[10px] font-bold text-slate-500 block">Impuesto</span>
                        <strong className="font-black text-slate-900 tabular-nums">
                          {formatARS(cuotaDesgloseActual.impuesto)}
                        </strong>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                        <span className="text-[10px] font-bold text-slate-500 block">SIPA</span>
                        <strong className="font-black text-slate-900 tabular-nums">
                          {formatARS(cuotaDesgloseActual.sipa)}
                        </strong>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                        <span className="text-[10px] font-bold text-slate-500 block">Obra Social</span>
                        <strong className="font-black text-slate-900 tabular-nums">
                          {formatARS(cuotaDesgloseActual.obraSocial)}
                        </strong>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-2">
                        <span className="text-[10px] font-bold text-slate-500 block">IIBB</span>
                        <strong className="font-black text-slate-900 tabular-nums">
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
              </div>
            )}
          </section>

          {estadoPush.soportado && !estadoPush.suscriptoEnEsteCelular && (
            <section className="bg-white rounded-3xl shadow-sm border border-ladrillo/40 p-4 space-y-2.5">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-2xl bg-ladrillo-50 text-ladrillo flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-black text-petroleo">
                    Activar notificaciones en este celular
                  </h4>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    {estadoPush.permiso === 'denied'
                      ? 'Habilitá las notificaciones desde la configuración de tu navegador.'
                      : 'Enterate apenas el estudio suba tus VEPs y comprobantes en PDF.'}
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
                  {activandoPush ? 'Activando...' : 'Activar notificaciones'}
                </button>
              )}
            </section>
          )}
          </div>

          <div className="space-y-4">
          {/* SECCIÓN SUPERIOR: MIS CONSTANCIAS Y DOCUMENTOS (Constancia MT, F. 184/F, F. 152/F. 1520 + Kit Obra Social) */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-petroleo-50 text-petroleo flex items-center justify-center shrink-0">
                  <FileBadge2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-petroleo">Mis Constancias y Documentos</h3>
                  <p className="text-[11px] text-slate-500">Documentación vigente de tu Monotributo</p>
                </div>
              </div>
            </div>

            {/* 1. Constancia de Inscripción */}
            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-black text-petroleo">Constancia de Inscripción</p>
                  <p className="text-[10px] text-slate-500">
                    {constanciaVigenteObj
                      ? `Emitida: ${constanciaVigenteObj.fechaEmision || 'Reciente'}`
                      : constanciaDesactualizada
                        ? 'Desactualizada (> 30 días)'
                        : 'Pendiente de emisión'}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${
                    constanciaVigenteObj
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-amber-100 text-amber-900 border-amber-200'
                  }`}
                >
                  {constanciaVigenteObj ? 'Vigente' : 'Pendiente'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {constanciaVigenteObj?.urlPdf ? (
                  <>
                    <button
                      type="button"
                      onClick={handleDescargarConstancia}
                      className="py-2 rounded-xl bg-petroleo text-white font-extrabold text-[11px] flex items-center justify-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Descargar PDF
                    </button>
                    <button
                      type="button"
                      onClick={handleCompartirConstancia}
                      className="py-2 rounded-xl bg-ladrillo text-white font-extrabold text-[11px] flex items-center justify-center gap-1"
                    >
                      <Share2 className="w-3.5 h-3.5" /> Compartir
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={enviandoConstancia || bloqueadoTramitesMora}
                    title={bloqueadoTramitesMora ? 'Cuenta en modo solo lectura (día 20)' : undefined}
                    onClick={() => {
                      if (bloqueadoTramitesMora) return;
                      if (!permiteConstanciasEstudio) {
                        onAbrirUpgradePlan?.({
                          motivo: `La solicitud de Constancia de Inscripción al estudio está disponible desde ${minPlanConstancias.nombreVisible}.`,
                          recursoBloqueado: 'Constancia de Inscripción'
                        });
                        return;
                      }
                      setModalConstancia(true);
                    }}
                    className={`col-span-2 py-2 rounded-xl border font-extrabold text-[11px] inline-flex items-center justify-center gap-1.5 ${
                      bloqueadoTramitesMora
                        ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'border-petroleo/30 bg-white text-petroleo'
                    }`}
                  >
                    {!permiteConstanciasEstudio && !bloqueadoTramitesMora && (
                      <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    )}
                    <span>
                      {bloqueadoTramitesMora
                        ? 'Bloqueado (solo lectura · día 20)'
                        : constanciaPendiente
                          ? 'Solicitud enviada · Ver detalle'
                          : 'Solicitar al estudio'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* 2. Formulario 184 (F. 184/F) */}
            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-black text-petroleo">Formulario 184 (F. 184/F)</p>
                  <p className="text-[10px] text-slate-500">
                    {f184Obj?.vigente
                      ? `Actualizado: ${f184Obj.fechaActualizacion || 'Vigente'}${f184Obj.motivo ? ` · ${f184Obj.motivo}` : ''}`
                      : 'Todavía no fue cargado por el estudio'}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${
                    f184Obj?.vigente
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-amber-100 text-amber-900 border-amber-200'
                  }`}
                >
                  {f184Obj?.vigente ? 'Cargado' : f184Obj?.solicitudPendiente ? 'Solicitado' : 'Pendiente'}
                </span>
              </div>
              {f184Obj?.vigente && (f184Obj.urlPdf || f184Obj.url || esSesionDemo) ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleDescargarUrlDocumento(f184Obj.downloadUrl || f184Obj.urlPdf || f184Obj.url, 'Formulario 184')
                    }
                    className="py-2 rounded-xl bg-petroleo text-white font-extrabold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Descargar PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCompartirDocUrl({
                        titulo: `Formulario 184 — ${cliente?.Cliente || ''}`,
                        texto: `F. 184/F (${f184Obj.motivo || 'Vigente'}) — CUIT ${formatCUIT(cliente?.CUIT)}`,
                        url: f184Obj.urlPdf || f184Obj.url,
                        nombreArchivo: `F184_${cliente?.CUIT}.pdf`
                      })
                    }
                    className="py-2 rounded-xl bg-ladrillo text-white font-extrabold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Compartir
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={enviandoDocTipo === 'F184' || bloqueadoTramitesMora}
                  title={bloqueadoTramitesMora ? 'Cuenta en modo solo lectura (día 20)' : undefined}
                  onClick={() => handleSolicitarDocEstudio('F184', 'Formulario 184 (F. 184/F)')}
                  className={`w-full py-2 rounded-xl border font-extrabold text-[11px] ${
                    bloqueadoTramitesMora
                      ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'border-petroleo/30 bg-white text-petroleo'
                  }`}
                >
                  {bloqueadoTramitesMora
                    ? 'Bloqueado (solo lectura · día 20)'
                    : enviandoDocTipo === 'F184'
                      ? 'Enviando solicitud...'
                      : f184Obj?.solicitudPendiente
                        ? 'Actualización solicitada al estudio'
                        : 'Solicitar al estudio'}
                </button>
              )}
            </div>

            {/* 3. Credencial de Pago (F. 152 / F. 1520) con CUR */}
            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-black text-petroleo">
                    Credencial de Pago ({f152Obj?.tipoCredencial === 'F1520' ? 'F. 1520' : 'F. 152 / F. 1520'})
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {f152Obj?.vigente
                      ? `Actualizado: ${f152Obj.fechaActualizacion || 'Vigente'}`
                      : 'Todavía no fue cargada por el estudio'}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${
                    f152Obj?.vigente
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-amber-100 text-amber-900 border-amber-200'
                  }`}
                >
                  {f152Obj?.vigente ? 'Cargada' : f152Obj?.solicitudPendiente ? 'Solicitada' : 'Pendiente'}
                </span>
              </div>

              {f152Obj?.cur && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-slate-200 px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      CUR (Código Único de Revista)
                    </span>
                    <span className="text-xs font-mono font-black text-slate-900 tracking-wide break-all">
                      {f152Obj.cur}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopiarCur(f152Obj.cur)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-petroleo-50 hover:bg-petroleo-100 text-petroleo px-2.5 py-1.5 text-[11px] font-extrabold transition"
                  >
                    {curCopiado ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{curCopiado ? 'Copiado' : 'Copiar CUR'}</span>
                  </button>
                </div>
              )}

              {f152Obj?.vigente && (f152Obj.urlPdf || f152Obj.url || esSesionDemo) ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleDescargarUrlDocumento(
                        f152Obj.downloadUrl || f152Obj.urlPdf || f152Obj.url,
                        `Credencial ${f152Obj.tipoCredencial || 'F. 152'}`
                      )
                    }
                    className="py-2 rounded-xl bg-petroleo text-white font-extrabold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Descargar PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCompartirDocUrl({
                        titulo: `Credencial ${f152Obj.tipoCredencial || 'F. 152'} — ${cliente?.Cliente || ''}`,
                        texto: `Credencial ${f152Obj.tipoCredencial || 'F. 152'}${f152Obj.cur ? ` · CUR ${f152Obj.cur}` : ''} — CUIT ${formatCUIT(cliente?.CUIT)}`,
                        url: f152Obj.urlPdf || f152Obj.url,
                        nombreArchivo: `F152_${cliente?.CUIT}.pdf`
                      })
                    }
                    className="py-2 rounded-xl bg-ladrillo text-white font-extrabold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Compartir
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={enviandoDocTipo === 'F152' || bloqueadoTramitesMora}
                  title={bloqueadoTramitesMora ? 'Cuenta en modo solo lectura (día 20)' : undefined}
                  onClick={() => handleSolicitarDocEstudio('F152', 'Credencial F. 152 / F. 1520')}
                  className={`w-full py-2 rounded-xl border font-extrabold text-[11px] ${
                    bloqueadoTramitesMora
                      ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'border-petroleo/30 bg-white text-petroleo'
                  }`}
                >
                  {bloqueadoTramitesMora
                    ? 'Bloqueado (solo lectura · día 20)'
                    : enviandoDocTipo === 'F152'
                      ? 'Enviando solicitud...'
                      : f152Obj?.solicitudPendiente
                        ? 'Actualización solicitada al estudio'
                        : 'Solicitar al estudio'}
                </button>
              )}
            </div>

            {/* Acceso rápido: Kit Obra Social / Trámites */}
            <div className="rounded-2xl bg-hueso/60 border border-hueso-border p-3 space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-petroleo">
                Kit Obra Social / Trámites
              </p>
              <div className="space-y-1.5 text-[11px]">
                {[
                  {
                    key: 'f184',
                    label: 'F. 184/F',
                    ready: Boolean(f184Obj?.vigente && (f184Obj.urlPdf || f184Obj.url)),
                    url: f184Obj?.downloadUrl || f184Obj?.urlPdf || f184Obj?.url || '',
                    shareUrl: f184Obj?.urlPdf || f184Obj?.url || '',
                    onMissing: () => handleSolicitarDocEstudio('F184', 'Formulario 184 (F. 184/F)')
                  },
                  {
                    key: 'f152',
                    label: `Credencial ${f152Obj?.tipoCredencial === 'F1520' ? 'F. 1520' : 'F. 152'}`,
                    ready: Boolean(f152Obj?.vigente && (f152Obj.urlPdf || f152Obj.url)),
                    url: f152Obj?.downloadUrl || f152Obj?.urlPdf || f152Obj?.url || '',
                    shareUrl: f152Obj?.urlPdf || f152Obj?.url || '',
                    onMissing: () => handleSolicitarDocEstudio('F152', 'Credencial F. 152 / F. 1520')
                  },
                  {
                    key: 'pago',
                    label: `Última Constancia de Pago${ultimaConstPagoEff?.periodo ? ` (${ultimaConstPagoEff.periodo})` : ''}`,
                    ready: Boolean(ultimaConstPagoEff && (ultimaConstPagoEff.url || ultimaConstPagoEff.urlPdf)),
                    url: ultimaConstPagoEff?.downloadUrl || ultimaConstPagoEff?.urlPdf || ultimaConstPagoEff?.url || '',
                    shareUrl: ultimaConstPagoEff?.urlPdf || ultimaConstPagoEff?.url || '',
                    onMissing: onSubirComprobante ? () => setModalPagoTipo('PAGO_VEP') : null
                  }
                ].map((k) => (
                  <div
                    key={k.key}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white/90 border border-slate-200/80 px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          k.ready ? 'bg-emerald-500' : 'bg-amber-400'
                        }`}
                      />
                      <span className="font-bold text-slate-800 truncate">{k.label}</span>
                    </div>
                    {k.ready ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDescargarUrlDocumento(k.url, k.label)}
                          className="px-2 py-1 rounded-lg bg-petroleo text-white text-[10px] font-extrabold"
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleCompartirDocUrl({
                              titulo: `${k.label} — ${cliente?.Cliente || ''}`,
                              texto: `${k.label} — CUIT ${formatCUIT(cliente?.CUIT)}`,
                              url: k.shareUrl,
                              nombreArchivo: `${k.key}_${cliente?.CUIT}.pdf`
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-ladrillo text-white text-[10px] font-extrabold"
                        >
                          Compartir
                        </button>
                      </div>
                    ) : k.onMissing ? (
                      <button
                        type="button"
                        onClick={k.onMissing}
                        className="shrink-0 text-[10px] font-extrabold text-petroleo underline"
                      >
                        {k.key === 'pago' ? 'Subir' : 'Solicitar'}
                      </button>
                    ) : (
                      <span className="shrink-0 text-[10px] font-bold text-amber-700">Pendiente</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* BUZÓN DE ALERTAS ARCA / DFE (EXCLUSIVO PLAN INTEGRAL) */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-petroleo flex items-center gap-2">
                <Bell className="w-4 h-4 text-ladrillo" />
                Buzón de Alertas ARCA / DFE {permiteAlertasDfe ? `(${alertasArca.length})` : ''}
              </h3>
            </div>
            {!permiteAlertasDfe ? (
              <div
                data-testid="monotributo-dfe-locked"
                className="rounded-2xl border border-amber-300 bg-amber-50/75 p-4 text-center space-y-2"
              >
                <p className="text-xs font-black text-petroleo inline-flex items-center justify-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-ladrillo" />
                  Exclusivo {minPlanAlertasDfe.nombreVisible}
                </p>
                <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                  El monitoreo del Domicilio Fiscal Electrónico (DFE) y las alertas ARCA automatizadas están incluidos en <strong>{minPlanAlertasDfe.nombreVisible}</strong>.
                </p>
                {onAbrirUpgradePlan && (
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirUpgradePlan({
                        motivo: `El Buzón de Alertas ARCA / DFE está incluido en ${minPlanAlertasDfe.nombreVisible}.`,
                        recursoBloqueado: 'Buzón de Alertas ARCA / DFE'
                      })
                    }
                    className="px-3.5 py-2 rounded-xl bg-ladrillo text-white font-extrabold text-[11px]"
                  >
                    Ver {minPlanAlertasDfe.nombreVisible}
                  </button>
                )}
              </div>
            ) : alertasArca.length === 0 ? (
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
                          <p className="text-xs font-black text-petroleo leading-snug">{a.titulo}</p>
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

          {/* HISTORIAL MENSUAL DE VEP Y CONSTANCIAS DE PAGO */}
          {historialVepEff.length > 0 && (
            <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-2.5">
              <h3 className="text-sm font-extrabold text-petroleo flex items-center gap-2">
                <Receipt className="w-4 h-4 text-ladrillo" />
                Historial de VEP y Pagos ({historialVepEff.length})
              </h3>
              <div className="space-y-2">
                {historialVepEff.map((item) => {
                  const cp = item?.comprobantePago || null;
                  const cpUrl = cp?.downloadUrl || cp?.urlPdf || cp?.url || '';
                  const cpShareUrl = cp?.urlPdf || cp?.url || '';
                  const vepUrl = item?.vep?.downloadUrl || item?.vep?.urlPdf || item?.vep?.url || '';
                  const estadoHistVisual =
                    item.estadoVisual ||
                    (item.estadoPago === 'PAGADO'
                      ? 'PAGADO'
                      : vepUrl
                        ? 'VEP_DISPONIBLE'
                        : 'SIN_VEP');
                  const estadoHistLabel =
                    item.estadoLabel ||
                    (estadoHistVisual === 'PAGADO'
                      ? 'Pagado'
                      : estadoHistVisual === 'VEP_DISPONIBLE'
                        ? 'VEP listo para pagar'
                        : 'Sin VEP');
                  return (
                    <div
                      key={item.id || item.periodo}
                      className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-black text-petroleo">
                            {item.periodoLabel || `Período ${item.periodo}`}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {Number(item.importe) > 0 ? formatARS(item.importe) : 'Monotributo'}
                            {cp?.medioPago ? ` · ${cp.medioPago}` : ''}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                            estadoHistVisual === 'PAGADO'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : estadoHistVisual === 'VEP_DISPONIBLE'
                                ? 'bg-sky-100 text-petroleo border-sky-200'
                                : 'bg-amber-100 text-amber-900 border-amber-200'
                          }`}
                        >
                          {estadoHistLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {vepUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDescargarUrlDocumento(
                                  vepUrl,
                                  `VEP ${item.periodo}`,
                                  item?.vep?.docId || '',
                                  false
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-petroleo/30 text-petroleo text-[11px] font-extrabold"
                            >
                              <Receipt className="w-3.5 h-3.5" /> Ver VEP
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDescargarUrlDocumento(
                                  vepUrl,
                                  `VEP ${item.periodo}`,
                                  item?.vep?.docId || '',
                                  true
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-petroleo text-white text-[11px] font-extrabold"
                            >
                              <Download className="w-3.5 h-3.5" /> Descargar PDF
                            </button>
                          </>
                        )}
                        {cpUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDescargarUrlDocumento(
                                  cpUrl,
                                  `Constancia de Pago ${item.periodo}`,
                                  cp?.docId || '',
                                  true
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-700 text-white text-[11px] font-extrabold"
                            >
                              <Download className="w-3.5 h-3.5" /> Constancia de Pago
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleCompartirDocUrl({
                                  titulo: `Constancia de Pago Monotributo ${item.periodo}`,
                                  texto: `Pago Monotributo período ${item.periodo} — CUIT ${formatCUIT(cliente?.CUIT)}`,
                                  url: cpShareUrl,
                                  nombreArchivo: `PAGO_${item.periodoYm || item.periodo}_${cliente?.CUIT}.pdf`
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-ladrillo text-white text-[11px] font-extrabold"
                            >
                              <Share2 className="w-3.5 h-3.5" /> Compartir
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* DOCUMENTOS DEL ESTUDIO (SIN SALIR DE MI MONOTRIBUTO) */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden">
            <button
              type="button"
              onClick={() => setDocumentosAbiertos((p) => !p)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 hover:bg-petroleo-50/40 transition"
            >
              <span className="inline-flex items-center gap-2 text-xs font-black text-petroleo">
                <FileDown className="w-4 h-4 text-ladrillo" />
                Documentos del Estudio ({solicitudesDocumentos.length || cantidadDocumentos})
              </span>
              {documentosAbiertos ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {documentosAbiertos && (
              <div className="p-3 pt-0 border-t border-slate-100">
                <HistorialTab
                  cliente={cliente}
                  ventas={ventas}
                  comprasGastos={comprasGastos}
                  solicitudesDocumentos={solicitudesDocumentos}
                  solapaInicial="documentos"
                  soloSolapa="documentos"
                  actualizando={actualizando}
                  onToast={onToast}
                />
              </div>
            )}
          </section>

          {planActivo && (
            <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <Crown className="w-4 h-4 text-ladrillo shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs font-black text-petroleo block truncate">
                      {planCfg.nombreVisible || planActivo.nombre || 'Plan Esencial'}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600 block truncate">
                      {planCfg.honorarioDescripcion}
                    </span>
                  </div>
                </div>
                {onAbrirUpgradePlan && (
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirUpgradePlan({
                        motivo: 'Compará cupos, módulos incluidos y prioridades de atención vigentes.',
                        recursoBloqueado:
                          String(planCfg.codigoPlan || '').toUpperCase() === 'ELITE'
                            ? 'Ver planes'
                            : 'Solicitar cambio de plan'
                      })
                    }
                    className="text-[11px] font-extrabold text-ladrillo bg-ladrillo-50 px-2.5 py-1 rounded-xl border border-ladrillo/20 shrink-0"
                  >
                    {String(planCfg.codigoPlan || '').toUpperCase() === 'ELITE'
                      ? 'Ver otros planes'
                      : 'Solicitar cambio de plan'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2">
                  <span className="text-[10px] font-bold text-slate-500 block">Facturas del mes</span>
                  <strong className="font-black text-petroleo">
                    {facturasMesUso} / {maxFacturasMes === null ? 'Ilimitadas' : maxFacturasMes}
                  </strong>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2">
                  <span className="text-[10px] font-bold text-slate-500 block">Gastos del mes</span>
                  <strong className="font-black text-petroleo">
                    {gastosMesUso} / {maxGastosMes === null ? 'Ilimitados' : maxGastosMes === 0 ? '0 (sin OCR)' : maxGastosMes}
                  </strong>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-3 py-2">
                  <span className="text-[10px] font-bold text-slate-500 block">Extractos/mes</span>
                  <strong className="font-black text-petroleo">
                    {extractosMesUso} / {maxExtractosMes === null ? 'Ilimitados' : maxExtractosMes === 0 ? '0 (no incl.)' : maxExtractosMes}
                  </strong>
                </div>
                <div
                  className={`rounded-xl border px-3 py-2 ${
                    unidadesExcedidasPlan
                      ? 'bg-amber-50 border-amber-300'
                      : 'bg-[#F8FAFC] border-slate-200'
                  }`}
                >
                  <span className="text-[10px] font-bold text-slate-500 block">Unidades</span>
                  <strong className={`font-black ${unidadesExcedidasPlan ? 'text-amber-800' : 'text-petroleo'}`}>
                    {unidades.length} / {maxUnidadesPlan}
                  </strong>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] space-y-0.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-extrabold text-petroleo">
                    Atención: {planCfg.etiquetaPrioridad || planCfg.prioridadConsulta}
                  </span>
                  {planCfg.canalesConsulta && (
                    <span className="text-slate-600 font-semibold">{planCfg.canalesConsulta}</span>
                  )}
                </div>
                {planCfg.notaServiciosExtra && (
                  <p className="text-[10px] text-slate-600">{planCfg.notaServiciosExtra}</p>
                )}
              </div>
            </section>
          )}
          </div>
        </div>
      )}

      {/* 2. SUB-PESTAÑA MIS TOPES (SEMÁFORO DE MONOTRIBUTO + SIMULADOR) */}
      {subVista === 'cuanto' && (
        !permiteSemaforoTopes ? (
          <section
            data-testid="monotributo-semaforo-locked"
            className="bg-white rounded-3xl shadow-sm border-2 border-petroleo/20 p-6 text-center space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-petroleo text-hueso mx-auto flex items-center justify-center shadow-sm">
              <Lock className="w-6 h-6" />
            </div>
            <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-hueso text-petroleo border border-hueso-border">
              {minPlanSemaforo.label}
            </span>
            <h3 className="text-base font-black text-petroleo">
              Semáforo de Monotributo y Alertas de Recategorización
            </h3>
            <p className="text-xs font-semibold text-slate-600 max-w-md mx-auto leading-relaxed">
              El seguimiento de topes de los últimos 12 meses, el control de compras Art. 20 (40%/80%) y el Simulador de Recategorización se activan desde <strong>{minPlanSemaforo.nombreVisible}</strong>.
            </p>
            {onAbrirUpgradePlan && (
              <button
                type="button"
                onClick={() =>
                  onAbrirUpgradePlan({
                    motivo: `El Semáforo de Monotributo 12 meses y el Simulador de Recategorización se activan desde ${minPlanSemaforo.nombreVisible}.`,
                    recursoBloqueado: 'Semáforo de Monotributo (12 meses)'
                  })
                }
                className="px-5 py-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs transition shadow-sm"
              >
                Mejorar a {minPlanSemaforo.nombreVisible}
              </button>
            )}
          </section>
        ) : simuladorAbierto && simuladorPermitido ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setSimuladorAbierto(false)}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-petroleo bg-white border border-slate-200 px-3 py-2 rounded-xl shadow-sm hover:bg-petroleo-50 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver al Semáforo</span>
            </button>
            <SimuladorTab key={cliente?.CUIT || 'sim'} cliente={clienteParaSimulador} />
          </div>
        ) : rm ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-stretch">
            {/* FACTURACIÓN ÚLTIMOS 12 MESES */}
            <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-petroleo">
                    Facturación últimos 12 meses
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Cuánto llevás facturado sobre tu límite actual
                  </p>
                </div>
                <span
                  className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border shrink-0 ${
                    rm.superaTopeCatKVigente || rm.pctTopeCategoria > 100
                      ? 'bg-red-100 text-red-800 border-red-200'
                      : rm.pctTopeCategoria >= 80
                        ? 'bg-amber-100 text-amber-900 border-amber-200'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  }`}
                >
                  {rm.pctTopeCategoria.toFixed(1)}% usado
                </span>
              </div>
              {onAbrirImportarHistorialArca && (
                <div>
                  <button
                    type="button"
                    onClick={onAbrirImportarHistorialArca}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#0F4C5C]/10 hover:bg-[#0F4C5C]/20 border border-[#0F4C5C]/20 text-[#0F4C5C] text-[11px] font-extrabold transition"
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>Importar historial ARCA</span>
                  </button>
                </div>
              )}

              <div className="space-y-2 text-xs">
                <div className="flex justify-between font-bold">
                  <span className="text-slate-600">Facturado (12 meses):</span>
                  <strong className="text-petroleo tabular-nums">{formatARS(facturacion12mUnificada)}</strong>
                </div>
                <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      rm.pctTopeCategoria > 100
                        ? 'bg-red-600'
                        : rm.pctTopeCategoria >= 80
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{ width: `${Math.min(100, rm.pctTopeCategoria)}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5">
                    <span className="text-[10px] font-bold text-emerald-800 block">
                      Disponible antes de subir
                    </span>
                    <strong className="text-xs sm:text-sm font-black text-emerald-950 tabular-nums">
                      {formatARS(margenDisponible12m)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-2.5">
                    <span className="text-[10px] font-bold text-slate-500 block">
                      Tope Categoría {rm.categoriaActual}
                    </span>
                    <strong className="text-xs sm:text-sm font-black text-slate-900 tabular-nums">
                      {formatARS(rm.topeCat)}
                    </strong>
                  </div>
                </div>
              </div>
            </section>

            {/* CONTROL DE GASTOS */}
            <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-petroleo">
                    Control de gastos ({rm.art20.porcentajeLimiteTexto} de Cat. K)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Solo gastos de tu actividad (últimos 12 meses)
                  </p>
                </div>
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border shrink-0 ${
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
                  <span className="text-slate-500 font-semibold block">Límite anual permitido:</span>
                  <strong className="text-slate-900 font-black tabular-nums">
                    {formatARS(rm.art20.limiteArt20)}
                  </strong>
                </div>
              </div>

              {(rm.art20IncE?.totalGastosPersonales || 0) > 0 && (
                <div
                  className={`rounded-2xl border p-3 space-y-1.5 text-[11px] ${
                    rm.art20IncE.alertaPreventiva
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-violet-50/60 border-violet-200 text-violet-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-extrabold">Gastos personales (12 meses)</span>
                    <strong className="font-black tabular-nums">
                      {formatARS(rm.art20IncE.totalGastosPersonales)}
                    </strong>
                  </div>
                  <p className="text-[10px] font-semibold opacity-90">
                    No suman al tope 40%/80% (Art. 20 inc. k). Comparativa Art. 20 inc. e: ingresos facturados {formatARS(rm.art20IncE.ingresosDeclarados)} · tope Cat. {rm.categoriaActual}: {formatARS(rm.art20IncE.topeCategoria)}.
                  </p>
                  {rm.art20IncE.alertaPreventiva && (
                    <div className="flex items-start gap-1.5 pt-0.5 text-[10px] font-bold text-amber-900">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        Aviso preventivo (Art. 20 inc. e): tus gastos personales superan tus ingresos declarados en {formatARS(rm.art20IncE.excesoSobreIngresos)}. Conviene justificar el origen de fondos con el estudio.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </section>
            </div>

            {/* RADAR % COMERCIO vs % SERVICIOS (SOLO EN CLIENTES MIXTOS) */}
            {rm.esMixto && (
              <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-petroleo">
                      % Comercio vs. % Servicios
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Actividad principal declarada: {rm.radar.actividadDeclaradaPrincipal}
                    </p>
                  </div>
                </div>

                <div className="w-full h-4 rounded-full overflow-hidden bg-slate-100 border border-slate-200 flex">
                  <div
                    className="bg-ladrillo h-full transition-all duration-500"
                    style={{ width: `${rm.radar.porcentajeComercio}%` }}
                  />
                  <div
                    className="bg-petroleo h-full transition-all duration-500"
                    style={{ width: `${rm.radar.porcentajeServicios}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-ladrillo-50/70 border border-ladrillo/20 p-2.5">
                    <span className="text-[10px] font-extrabold text-ladrillo uppercase block">
                      Comercio ({rm.radar.porcentajeComercio}%)
                    </span>
                    <strong className="text-sm font-black text-petroleo tabular-nums">
                      {formatARS(rm.ingresosComercio)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-petroleo-50/70 border border-petroleo/20 p-2.5">
                    <span className="text-[10px] font-extrabold text-petroleo uppercase block">
                      Servicios ({rm.radar.porcentajeServicios}%)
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
                      {rm.radar.mensajeAlertaRadar}. Conviene revisar con el estudio el cambio de actividad principal en ARCA.
                    </span>
                  </div>
                )}
              </section>
            )}

            <button
              type="button"
              onClick={() => {
                if (!simuladorPermitido) {
                  onAbrirUpgradePlan?.({
                    motivo: `El Simulador de Recategorización está ${minPlanSimulador.label.toLowerCase()}.`,
                    recursoBloqueado: 'Simulador de Monotributo'
                  });
                  return;
                }
                setSimuladorAbierto(true);
              }}
              className="w-full py-3.5 px-4 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm"
            >
              <Calculator className="w-4 h-4 text-hueso" />
              <span>Simular: ¿Cuánto más puedo facturar?</span>
              {!simuladorPermitido && (
                <span className="inline-flex items-center gap-1 text-[10px] bg-white/15 px-2 py-0.5 rounded-full text-amber-200">
                  <Lock className="w-3 h-3" />
                  {minPlanSimulador.label}
                </span>
              )}
            </button>
          </div>
        ) : null
      )}

      {/* 3. SUB-PESTAÑA MI ACTIVIDAD (UNIDADES + PARÁMETROS FÍSICOS EN SOLO LECTURA) */}
      {subVista === 'actividad' && (
        <section className="space-y-4">
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-petroleo">
                  Mis Actividades ({unidades.length} / {maxUnidadesPlan} permitidas)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tope de {planCfg.nombreVisible}: hasta {maxUnidadesPlan}{' '}
                  {maxUnidadesPlan === 1 ? 'unidad de explotación' : 'unidades de explotación'} (máx. ARCA: {MAX_UNIDADES_EXPLOTACION})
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

            {unidadesExcedidasPlan && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-[11px] font-semibold text-amber-950 flex items-start justify-between gap-2 flex-wrap">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Tenés <strong>{unidades.length} unidades</strong> activas y tu {planCfg.nombreVisible} incluye hasta{' '}
                    <strong>{maxUnidadesPlan}</strong>. Para sumar o administrar múltiples unidades puede requerir actualización de plan.
                  </span>
                </div>
                {onAbrirUpgradePlan && (
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirUpgradePlan({
                        motivo: `Tenés ${unidades.length} unidades activas y tu ${planCfg.nombreVisible} cubre hasta ${maxUnidadesPlan}.`,
                        recursoBloqueado: 'Unidades de explotación adicionales'
                      })
                    }
                    className="text-[11px] font-extrabold text-ladrillo underline shrink-0"
                  >
                    Ver planes
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {unidades.map((u) => (
                <div
                  key={u.id}
                  className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black text-petroleo">{u.nombreComercial}</span>
                      {u.esPrincipal && (
                        <span className="text-[9px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                          Principal
                        </span>
                      )}
                    </div>
                    {onEliminarUnidad && unidades.length > 1 && !bloqueadoTramitesMora && (
                      <button
                        type="button"
                        onClick={() => onEliminarUnidad(u.coreUnidadId || u.id)}
                        className="text-[10px] font-bold text-red-600 hover:underline shrink-0"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {u.rubroCore === 'ALQUILER'
                      ? 'Alquiler (Inmuebles)'
                      : u.tipo === 'COMERCIO'
                        ? 'Comercio (Productos)'
                        : 'Servicios'}{' '}
                    · PV ARCA {String(u.puntoVentaArca || 1).padStart(4, '0')}
                  </p>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    {u.superficieM2} m² · {u.energiaKwh} kWh/año · Alquiler {formatARS(u.alquilerAnual)}/año
                  </p>
                </div>
              ))}
            </div>

            {onCrearUnidad && (
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                {unidades.length < maxUnidadesPlan ? (
                  !formUnidadAbierto ? (
                    <button
                      type="button"
                      disabled={bloqueadoTramitesMora}
                      onClick={() => setFormUnidadAbierto(true)}
                      className="w-full py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo/90 disabled:opacity-50 text-white font-extrabold text-xs transition"
                    >
                      + Agregar unidad de explotación ({unidades.length} / {maxUnidadesPlan})
                    </button>
                  ) : (
                    <form
                      onSubmit={handleAgregarUnidadCore}
                      className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                    >
                      <p className="text-xs font-black text-petroleo">Nueva Unidad de Explotación</p>
                      <input
                        type="text"
                        value={nuevaUnidadNombre}
                        onChange={(e) => setNuevaUnidadNombre(e.target.value)}
                        placeholder="Ej: Local Centro, Consultorio o Depto. Alquiler"
                        maxLength={80}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                      />
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Rubro excluyente (elegí uno solo por unidad)
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[
                            { id: 'COMERCIO', label: 'Comercio' },
                            { id: 'SERVICIOS', label: 'Servicios' },
                            { id: 'ALQUILER', label: 'Alquiler' }
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setNuevaUnidadRubro(opt.id)}
                              className={`py-2 px-2 rounded-xl text-[11px] font-extrabold border transition ${
                                nuevaUnidadRubro === opt.id
                                  ? 'bg-petroleo text-white border-petroleo'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-bold text-slate-600 shrink-0">
                          Punto de Venta ARCA:
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={99999}
                          value={nuevaUnidadPv}
                          onChange={(e) => setNuevaUnidadPv(e.target.value)}
                          className="w-24 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                        />
                      </div>
                      {errorUnidad && (
                        <p className="text-[11px] font-bold text-red-700">{errorUnidad}</p>
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={guardandoUnidad}
                          className="flex-1 py-2 px-3 rounded-xl bg-ladrillo hover:bg-ladrillo/90 text-white font-extrabold text-xs disabled:opacity-50"
                        >
                          {guardandoUnidad ? 'Guardando...' : 'Guardar unidad'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormUnidadAbierto(false);
                            setErrorUnidad('');
                          }}
                          className="py-2 px-3 rounded-xl bg-slate-200 text-slate-700 font-bold text-xs"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )
                ) : (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-bold text-amber-950">
                      Cupo completo ({unidades.length} / {maxUnidadesPlan} en {planCfg.nombreVisible}).
                    </span>
                    {onAbrirUpgradePlan && (
                      <button
                        type="button"
                        onClick={() =>
                          onAbrirUpgradePlan({
                            motivo: `Alcanzaste el tope de ${maxUnidadesPlan} ${maxUnidadesPlan === 1 ? 'unidad' : 'unidades'} de ${planCfg.nombreVisible}. Actualizá a ${maxUnidadesPlan <= 1 ? 'Plan Plus (2u)' : 'Plan Integral (3u)'}.`,
                            recursoBloqueado: 'Más unidades de explotación'
                          })
                        }
                        className="text-[11px] font-extrabold px-3 py-1.5 rounded-xl bg-ladrillo text-white"
                      >
                        Ampliar cupo
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {rm?.parametrosFisicos && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <h4 className="text-xs font-black text-petroleo">
                  Parámetros físicos acumulados vs. Cat. {rm.categoriaActual}
                </h4>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div
                    className={`rounded-2xl p-3 border ${
                      rm.parametrosFisicos.superaSuperficie
                        ? 'bg-red-50 border-red-300 text-red-900'
                        : 'bg-[#F8FAFC] border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase block opacity-75">Superficie</span>
                    <strong className="text-sm font-black block mt-0.5 tabular-nums whitespace-nowrap">
                      {Number(rm.parametrosFisicos.superficieTotalM2 || 0).toLocaleString('es-AR')} m²
                    </strong>
                    <span className="text-[11px] opacity-75 block">
                      Máx: {Number(rm.parametrosFisicos.limiteSuperficieM2 || 0).toLocaleString('es-AR')} m²
                    </span>
                  </div>

                  <div
                    className={`rounded-2xl p-3 border ${
                      rm.parametrosFisicos.superaEnergia
                        ? 'bg-red-50 border-red-300 text-red-900'
                        : 'bg-[#F8FAFC] border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase inline-flex items-center gap-0.5 opacity-75">
                      <Zap className="w-3 h-3" /> Energía
                    </span>
                    <strong className="text-sm font-black block mt-0.5 tabular-nums whitespace-nowrap">
                      {Number(rm.parametrosFisicos.energiaTotalKwh || 0).toLocaleString('es-AR')} kWh
                    </strong>
                    <span className="text-[11px] opacity-75 block">
                      Máx: {Number(rm.parametrosFisicos.limiteEnergiaKwh || 0).toLocaleString('es-AR')} kWh/año
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div
                    className={`rounded-2xl p-3 border ${
                      rm.parametrosFisicos.superaAlquiler
                        ? 'bg-red-50 border-red-300 text-red-900'
                        : 'bg-[#F8FAFC] border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase inline-flex items-center gap-1 opacity-75">
                      <Building2 className="w-3 h-3" /> Alquiler anual
                    </span>
                    <strong className="text-sm font-black block mt-0.5 tabular-nums whitespace-nowrap">
                      {formatARS(rm.parametrosFisicos.alquilerTotalAnual)}
                    </strong>
                  </div>

                  <div className="rounded-2xl p-3 border bg-[#F8FAFC] border-slate-200 text-slate-800">
                    <span className="text-[10px] font-bold uppercase block opacity-75">
                      Tope alquiler permitido
                    </span>
                    <strong className="text-sm font-black block mt-0.5 tabular-nums whitespace-nowrap">
                      {formatARS(rm.parametrosFisicos.limiteAlquilerAnual)}
                    </strong>
                  </div>
                </div>

                {rm.parametrosFisicos.alertaParametrosFisicos && (
                  <div className="p-3 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      La suma de m², kWh o alquileres supera el límite de Categoría {rm.categoriaActual}. Categoría mínima requerida: <strong>{rm.parametrosFisicos.categoriaMinimaFisicos}</strong>.
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              {permiteWhatsappContador && (
                <button
                  type="button"
                  onClick={handleSolicitarActualizacionEstudio}
                  className="w-full py-2.5 px-3 rounded-xl border border-petroleo/30 bg-white hover:bg-petroleo-50/50 text-petroleo font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition"
                >
                  <MessageCircle className="w-4 h-4 text-ladrillo" />
                  <span>Solicitar nueva unidad o actualización al Estudio</span>
                </button>
              )}
              {unidades.length >= maxUnidadesPlan && onAbrirUpgradePlan && (
                <p className="text-[10px] text-center text-slate-600">
                  ¿Necesitás habilitar más unidades de explotación?{' '}
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirUpgradePlan({
                        motivo: `Tu ${planCfg.nombreVisible} incluye hasta ${maxUnidadesPlan} ${maxUnidadesPlan === 1 ? 'unidad' : 'unidades'}. Sumar otra unidad puede requerir actualización de plan.`,
                        recursoBloqueado: 'Nueva unidad de explotación'
                      })
                    }
                    className="font-extrabold text-ladrillo underline"
                  >
                    Ver planes disponibles
                  </button>
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* MODAL VEP */}
      {modalVep && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !enviandoVep && setModalVep(false)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-base">VEP de Pago</h4>
              <button type="button" onClick={() => setModalVep(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {vepReal && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-black text-emerald-900">
                      VEP disponible ({vepReal.impuesto}{vepReal.periodo ? ` · ${vepReal.periodo}` : ''})
                    </p>
                    {vepReal.codigoCorrelativo && (
                      <span className="font-mono text-[10px] font-bold text-emerald-800 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                        {vepReal.codigoCorrelativo}
                      </span>
                    )}
                  </div>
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
                  Tenés una solicitud de VEP en proceso
                  {cliente?.solicitudVepPendiente?.codigoCorrelativo
                    ? ` (${cliente.solicitudVepPendiente.codigoCorrelativo})`
                    : ''}
                  .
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
                    {IMPUESTOS_VEP.map((imp) => {
                      const esDgrOpt = imp !== 'Monotributo';
                      return (
                        <option key={imp} value={imp}>
                          {esDgrOpt && !permiteGestionIntegralDgr
                            ? `${imp} (🔒 Exclusivo ${minPlanGestionDgr.nombreVisible})`
                            : imp}
                        </option>
                      );
                    })}
                  </select>
                  {vepImpuesto !== 'Monotributo' && !permiteGestionIntegralDgr && (
                    <p
                      data-testid="vep-dgr-locked-notice"
                      className="mt-1.5 text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5"
                    >
                      🔒 Los VEPs de DGR Salta, IIBB y Convenio Multilateral son exclusivos de {minPlanGestionDgr.nombreVisible}.
                    </p>
                  )}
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
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !enviandoConstancia && setModalConstancia(false)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <h4 className="font-extrabold text-base">Constancia de Monotributo</h4>
              <button type="button" onClick={() => setModalConstancia(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {constanciaVigenteObj ? (
                <>
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                    <p className="font-black">
                      Constancia vigente ({constanciaVigenteObj.periodo || 'Mes actual'})
                    </p>
                    <p className="text-[11px] font-semibold">
                      Emitida: {constanciaVigenteObj.fechaEmision || 'Reciente'}
                      {constanciaVigenteObj.codigoCorrelativo
                        ? ` · ${constanciaVigenteObj.codigoCorrelativo}`
                        : ''}
                    </p>
                  </div>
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
                </>
              ) : (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                  <p className="font-black">
                    {constanciaDesactualizada
                      ? 'Constancia desactualizada o vencida (> 30 días)'
                      : 'Sin constancia vigente para el mes actual'}
                  </p>
                  <p className="text-[11px] font-semibold leading-snug">
                    Solicitá la constancia actualizada al estudio para descargar el PDF oficial del período actual.
                    {cliente?.constanciaDisponible?.ultimaFechaEmision
                      ? ` Última emisión: ${cliente.constanciaDisponible.ultimaFechaEmision}.`
                      : ''}
                  </p>
                </div>
              )}

              {constanciaPendiente && (
                <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 font-bold">
                  Pedido pendiente en curso
                  {cliente?.solicitudConstanciaPendiente?.codigoCorrelativo
                    ? ` (${cliente.solicitudConstanciaPendiente.codigoCorrelativo})`
                    : ''}
                  .
                </div>
              )}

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
      {/* MODAL ÚNICO DE PAGO VEP / DÉBITO AUTOMÁTICO / HONORARIOS */}
      <ErrorBoundary
        compacto
        nombreModulo="Comprobante de pago"
        resetKey={`pago-${modalPagoTipo || 'cerrado'}`}
        onReset={() => setModalPagoTipo(null)}
        onVolverInicio={() => setModalPagoTipo(null)}
      >
        <ComprobantePagoModal
          abierto={Boolean(modalPagoTipo)}
          tipoPago={modalPagoTipo || 'PAGO_VEP'}
          modoDebitoAutomatico={Boolean(modalPagoTipo === 'PAGO_VEP' && esDebitoActivo)}
          medioPagoMono={medioPagoMono}
          cliente={cliente}
          calculos={calculos}
          modoDemo={esSesionDemo}
          onSubirComprobante={onSubirComprobante}
          onCerrar={() => setModalPagoTipo(null)}
          onToast={onToast}
        />
      </ErrorBoundary>
    </div>
  );
}
