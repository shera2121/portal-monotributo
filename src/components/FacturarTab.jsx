import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileMinus2,
  FileSpreadsheet,
  Fingerprint,
  History,
  Loader2,
  Lock,
  MapPin,
  Palette,
  Printer,
  Receipt,
  RefreshCw,
  Repeat,
  Save,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { ARCA_DIRECT_MODE, TOPE_CONSUMIDOR_FINAL } from '../config.js';
import {
  PRECIO_UNITARIO_MAXIMO_BIENES,
  validarPrecioUnitarioComercio
} from '../utils/unidadesExplotacion.js';
import {
  findMinPlanForFeature,
  isFeatureEnabled,
  normalizeQuotaLimit,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';
import {
  consultarReceptorArca,
  leerAgendaCacheLocal,
  obtenerAgendaYUltimasFacturas
} from '../services/api.js';
import {
  combinarAgendaClientes,
  leerContactosManuales,
  upsertContactoManual
} from '../utils/agendaClientes.js';
import {
  MENSAJE_CUIT_INVALIDO,
  MENSAJE_EXITO_AUTOMATICO,
  MENSAJE_EXITO_MANUAL,
  MENSAJE_TOPE_CF_COTIDIANO,
  clasificarErrorEmisionArca,
  crearControlEnvioUnico,
  esNotaDeCreditoComprobante,
  extraerLocalidadProvincia,
  formatearCondicionIvaCotidiana,
  obtenerEstadoAnulacionFactura,
  resolverModalidadFacturacion
} from '../utils/flujoComercial.js';
import {
  compartirComprobantePorWhatsApp,
  descargarPdfComprobanteDesdeVenta
} from '../utils/facturaPdfActions.js';
import {
  MSG_EN_COLA_ARCA,
  esFalloInfraestructuraArca,
  generarClientRequestId,
  normalizarConceptoFactura
} from '../utils/borradoresColaFacturas.js';
import { verificarBiometriaParaEmision } from '../utils/biometricAuth.js';
import { compartirDocumento, descargarBlob } from '../utils/documentHelpers.js';
import {
  cleanCUIT,
  esActividadForzarServiciosArca,
  esActividadVentaCosasMuebles,
  extraerVtoCae,
  formatARS,
  formatCUIT,
  formatFechaAR,
  formatearImporteInputAR,
  getHoyArgentinaISO,
  getHoyISO,
  getMesAnioActualTexto,
  getRangoMesActual,
  getRangoMesActualArgentina,
  parseImporteInputAR
} from '../utils/fiscalCalculations.js';
import {
  blobABase64,
  guardarDisenoCliente,
  guardarItemsFacturaLocal,
  guardarMetaFacturaLocal,
  leerDisenoCliente,
  leerDisenoEfectivoCliente,
  leerItemsFacturaLocal,
  leerMetaFacturaLocal
} from '../utils/marcaDiseno.js';
import { generarComprobantePDF } from '../utils/pdfComprobante.js';
import {
  CONDICION_CONSUMIDOR_FINAL,
  OPCIONES_CONDICION_IVA_FALLBACK,
  esCuitValidoModulo11,
  resolverCbteTipoMonotributo,
  resolverCondicionIvaRG5616,
  validarCoherenciaRG5616
} from '../utils/rg5616.js';
import { parsearDictadoFactura } from '../utils/voiceParser.js';
import ComprobanteActionMenu from './ComprobanteActionMenu.jsx';
import ComprobantePreviewModal from './ComprobantePreviewModal.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import LoadingOverlay from './LoadingOverlay.jsx';
import MarcaDisenoModal from './MarcaDisenoModal.jsx';
import PresupuestosPanel from './PresupuestosPanel.jsx';
import VoiceInputButton from './VoiceInputButton.jsx';

const CONDICIONES_VENTA = [
  'Contado',
  'Transferencia / Mercado Pago',
  'Tarjeta de Débito',
  'Tarjeta de Crédito',
  'Cuenta Corriente'
];

export default function FacturarTab({
  cliente = null,
  planInfo = null,
  ventas = [],
  sesionPin = '',
  unidadActiva = null,
  prefillVenta = null,
  onLimpiarPrefillVenta,
  onFacturaEmitida,
  onAprobarPresupuestoComoVenta,
  onLiberarPresupuestoFacturaPedida,
  onIrANuevaFactura,
  onNotificarAlertaEstudio,
  modoSeccionInicial = 'factura',
  ocultarSelectorModo = false,
  clientePreseleccionado = null,
  onLimpiarClientePreseleccionado,
  onIrAHistorial,
  onIrACobros = null,
  onSolicitarFactura,
  onGuardarPdfEstilizado,
  onAbrirUpgradePlan,
  onAbrirDiseno = null,
  onDuplicarFactura = null,
  onAnularFactura = null,
  onGuardarBorrador = null,
  onEliminarBorrador = null,
  onEncolarFacturaArca = null,
  anulacionesMapa = {},
  permiteDisenoFactura: permiteDisenoProp = null,
  minPlanDiseno: minPlanDisenoProp = null,
  disenoVersion = 0,
  onToast
}) {
  const rangoMes = useMemo(() => getRangoMesActual(), []);
  const planActivo = planInfo || cliente?.planInfo || null;
  const planCfg = resolvePlanConfig({ ...(planActivo || {}), planInfo: planActivo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo: planActivo });
  const permitePresupuestos = isFeatureEnabled(planCfg, 'habilitaPresupuestosPdf');
  const permiteDictadoVoz = isFeatureEnabled(planCfg, 'habilitaDictadoVoz');
  const permiteDisenoFactura =
    permiteDisenoProp !== null
      ? Boolean(permiteDisenoProp)
      : isFeatureEnabled(planCfg, 'habilitaDisenoFactura');
  const minPlanPresupuestos = findMinPlanForFeature(planesComparativa, 'habilitaPresupuestosPdf');
  const minPlanDiseno =
    minPlanDisenoProp || findMinPlanForFeature(planesComparativa, 'habilitaDisenoFactura');
  const minPlanVoz = findMinPlanForFeature(planesComparativa, 'habilitaDictadoVoz');
  const limiteFacturasMes = normalizeQuotaLimit(planCfg.maxFacturasMes);
  const facturasMesActual = Number(planActivo?.usoActual?.facturasMes ?? 0);
  const limiteFacturasAlcanzado =
    limiteFacturasMes !== null && facturasMesActual >= Number(limiteFacturasMes);

  const modalidadFacturacion = useMemo(
    () =>
      resolverModalidadFacturacion(cliente, {
        arcaDirectModeGlobal: ARCA_DIRECT_MODE
      }),
    [cliente]
  );
  const arcaModo = modalidadFacturacion.arcaModo;
  const esColaEstudio = modalidadFacturacion.esColaEstudio;
  const esModoHomo = modalidadFacturacion.esModoHomo;
  const esModoAutomatico = modalidadFacturacion.esAutomatico;

  const [modoSeccion, setModoSeccion] = useState(
    modoSeccionInicial === 'presupuesto' ? 'presupuesto' : 'factura'
  ); // 'factura' | 'presupuesto'
  const [disenoMarca, setDisenoMarca] = useState(() =>
    leerDisenoCliente(cliente?.CUIT, cliente)
  );
  const [modalDisenoAbierto, setModalDisenoAbierto] = useState(false);

  useEffect(() => {
    if (modoSeccionInicial === 'factura' || modoSeccionInicial === 'presupuesto') {
      setModoSeccion(modoSeccionInicial);
    }
  }, [modoSeccionInicial]);

  const unidadEsComercio = useMemo(() => {
    if (unidadActiva?.tipo) return unidadActiva.tipo === 'COMERCIO';
    return Boolean(cliente?.esVentaBienes || esActividadVentaCosasMuebles(cliente?.Actividad));
  }, [unidadActiva?.tipo, cliente?.esVentaBienes, cliente?.Actividad]);

  const puntoVentaActivo = useMemo(
    () => Number(unidadActiva?.puntoVentaArca || cliente?.Punto_Venta || 1) || 1,
    [unidadActiva?.puntoVentaArca, cliente?.Punto_Venta]
  );

  useEffect(() => {
    setDisenoMarca(leerDisenoCliente(cliente?.CUIT, cliente));
    setConcepto(unidadEsComercio ? 'Productos' : 'Servicios');
  }, [cliente?.CUIT, unidadEsComercio, unidadActiva?.id, disenoVersion]);

  const forzarServiciosArca = useMemo(
    () =>
      unidadActiva?.tipo === 'SERVICIOS' ||
      (!unidadActiva && esActividadForzarServiciosArca(cliente?.Actividad)),
    [unidadActiva, cliente?.Actividad]
  );

  const [tipoComprobante, setTipoComprobante] = useState('Factura C');
  const [facturaAsociada, setFacturaAsociada] = useState('');
  const [concepto, setConcepto] = useState(() =>
    unidadActiva?.tipo === 'COMERCIO'
      ? 'Productos'
      : unidadActiva?.tipo === 'SERVICIOS'
        ? 'Servicios'
        : esActividadForzarServiciosArca(cliente?.Actividad)
          ? 'Servicios'
          : cliente?.esVentaBienes || esActividadVentaCosasMuebles(cliente?.Actividad)
            ? 'Productos'
            : 'Servicios'
  );
  const [fecha, setFecha] = useState(getHoyISO());
  const [fechaDesde, setFechaDesde] = useState(rangoMes.inicio);
  const [fechaHasta, setFechaHasta] = useState(rangoMes.fin);
  const [fechaVtoPago, setFechaVtoPago] = useState(rangoMes.fin);
  const [editandoFechasServicio, setEditandoFechasServicio] = useState(false);
  const [mostrarCambioDatosAuto, setMostrarCambioDatosAuto] = useState(false);
  const [mostrarSelectorRecientes, setMostrarSelectorRecientes] = useState(false);
  const hoyIso = useMemo(() => getHoyISO(), []);
  const mesActualTexto = useMemo(() => getMesAnioActualTexto(), []);

  const resumenPeriodoServicio = useMemo(() => {
    if (fechaDesde === rangoMes.inicio && fechaHasta === rangoMes.fin) {
      try {
        const [anio, mes] = String(rangoMes.inicio).split('-').map(Number);
        const nombreMes = new Intl.DateTimeFormat('es-AR', {
          month: 'long',
          year: 'numeric'
        }).format(new Date(anio, (mes || 1) - 1, 1));
        return nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
      } catch {
        return `${formatFechaAR(fechaDesde)} al ${formatFechaAR(fechaHasta)}`;
      }
    }
    return `${formatFechaAR(fechaDesde)} al ${formatFechaAR(fechaHasta)}`;
  }, [fechaDesde, fechaHasta, rangoMes.inicio, rangoMes.fin]);

  useEffect(() => {
    if (forzarServiciosArca) {
      setConcepto('Servicios');
      setFechaDesde((prev) => prev || rangoMes.inicio);
      setFechaHasta((prev) => prev || rangoMes.fin);
    }
  }, [forzarServiciosArca, rangoMes.inicio, rangoMes.fin]);

  // Agenda de clientes frecuentes y últimas facturas: lectura inmediata desde cache localStorage + refresh en segundo plano
  useEffect(() => {
    const cuitCli = cleanCUIT(cliente?.CUIT || '');
    if (!cuitCli) {
      setAgendaData({ clientesFrecuentes: [], ultimasFacturas: [], actualizadoEn: 0 });
      return undefined;
    }
    setAgendaData(leerAgendaCacheLocal(cuitCli));
    let cancelado = false;
    setActualizandoAgenda(true);
    obtenerAgendaYUltimasFacturas({ cuit: cuitCli, pin: sesionPin })
      .then((res) => {
        if (!cancelado && res) {
          setAgendaData(res);
        }
      })
      .catch(() => {
        // Conservar silenciosamente el cache local si falla la red
      })
      .finally(() => {
        if (!cancelado) setActualizandoAgenda(false);
      });
    return () => {
      cancelado = true;
    };
  }, [cliente?.CUIT, sesionPin]);
  const [pideFacturaConCuit, setPideFacturaConCuit] = useState(false);
  const [receptorTipo, setReceptorTipo] = useState('Consumidor Final');
  const [receptorDocumento, setReceptorDocumento] = useState('');
  const [movimientosVinculadosIds, setMovimientosVinculadosIds] = useState([]);
  const [mpPaymentIdsOrigen, setMpPaymentIdsOrigen] = useState([]);
  const [prefillMedioCobro, setPrefillMedioCobro] = useState('');
  const [receptorNombre, setReceptorNombre] = useState('');
  const [receptorDomicilio, setReceptorDomicilio] = useState('');
  const [condicionIvaReceptorId, setCondicionIvaReceptorId] = useState(
    CONDICION_CONSUMIDOR_FINAL.id
  );
  const [condicionIvaDescripcion, setCondicionIvaDescripcion] = useState(
    CONDICION_CONSUMIDOR_FINAL.descripcion
  );
  const [consultandoPadron, setConsultandoPadron] = useState(false);
  const [estadoPadron, setEstadoPadron] = useState(null); // { origen: 'padron' | 'fallback', mensaje, cuit }
  const [mostrarFallbackCondicion, setMostrarFallbackCondicion] = useState(false);
  const [padronRetryNonce, setPadronRetryNonce] = useState(0);
  const ultimoCuitConsultadoRef = useRef('');

  const [condicionVenta, setCondicionVenta] = useState('Transferencia / Mercado Pago');
  const [estadoPago, setEstadoPago] = useState('Cobrada'); // 'Cobrada' | 'Pendiente de Cobro' | 'Pago Parcial'
  const [montoParcialStr, setMontoParcialStr] = useState('');
  const [agendaData, setAgendaData] = useState(() => leerAgendaCacheLocal(cliente?.CUIT));
  const [actualizandoAgenda, setActualizandoAgenda] = useState(false);
  const [clienteFrecuenteSel, setClienteFrecuenteSel] = useState('');
  const [facturaRecienteSel, setFacturaRecienteSel] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [importeStr, setImporteStr] = useState('');
  const [itemsFactura, setItemsFactura] = useState([]); // Ítems detallados heredados desde Presupuesto
  const [presupuestoOrigen, setPresupuestoOrigen] = useState(null); // { id, numero, receptorNombre }
  const [borradorEditandoId, setBorradorEditandoId] = useState('');
  const [guardandoBorrador, setGuardandoBorrador] = useState(false);
  const [avisoDuplicada, setAvisoDuplicada] = useState('');
  const [avisoEnColaArca, setAvisoEnColaArca] = useState('');
  const [avisoMpAgrupado, setAvisoMpAgrupado] = useState('');
  const [visorComprobante, setVisorComprobante] = useState(null); // { comprobante, estadoAnul }
  const [mostrarDniOpcionalCF, setMostrarDniOpcionalCF] = useState(false);
  const [avisoPresupuestoConvertido, setAvisoPresupuestoConvertido] = useState('');
  const [ultimaFacturaEmitida, setUltimaFacturaEmitida] = useState(null);
  const [solicitudEstudioExito, setSolicitudEstudioExito] = useState(null);
  const [overlayMsg, setOverlayMsg] = useState('');
  const [errorPdf, setErrorPdf] = useState('');
  const [errorForm, setErrorForm] = useState('');
  const [avisoVoz, setAvisoVoz] = useState('');
  const [modalConfirmacion, setModalConfirmacion] = useState(false);
  const [errorModal, setErrorModal] = useState('');
  const [estadoErrorEnvio, setEstadoErrorEnvio] = useState(null); // resultado de clasificarErrorEmisionArca
  const [verificandoBio, setVerificandoBio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [derivandoEstudio, setDerivandoEstudio] = useState(false);
  const controlEnvioRef = useRef(null);
  if (!controlEnvioRef.current) {
    controlEnvioRef.current = crearControlEnvioUnico();
  }
  const ultimoPayloadConfirmadoRef = useRef(null);

  // Autocompletado automático del receptor desde Padrón ARCA (RG 5616) al completar 11 dígitos de CUIT
  useEffect(() => {
    if (receptorTipo !== 'CUIT / DNI específico') {
      setConsultandoPadron(false);
      return undefined;
    }

    const digitos = String(receptorDocumento || '').replace(/\D/g, '');
    if (digitos.length !== 11) {
      ultimoCuitConsultadoRef.current = '';
      setConsultandoPadron(false);
      setEstadoPadron(null);
      if (digitos.length >= 7 && digitos.length <= 8) {
        // DNI (7-8 dígitos): no consulta padrón CUIT; ofrece Consumidor Final por defecto
        setCondicionIvaReceptorId((prev) => (prev === 5 || prev === 7 ? prev : 5));
        setCondicionIvaDescripcion((prev) =>
          prev === 'Consumidor Final' || prev === 'Sujeto No Categorizado'
            ? prev
            : 'Consumidor Final'
        );
        setMostrarFallbackCondicion(true);
      } else {
        setMostrarFallbackCondicion(false);
        setCondicionIvaReceptorId(null);
        setCondicionIvaDescripcion('');
      }
      return undefined;
    }

    if (!esCuitValidoModulo11(digitos)) {
      ultimoCuitConsultadoRef.current = '';
      setConsultandoPadron(false);
      setMostrarFallbackCondicion(false);
      setCondicionIvaReceptorId(null);
      setCondicionIvaDescripcion('');
      setEstadoPadron({
        origen: 'invalido',
        cuit: digitos,
        mensaje: MENSAJE_CUIT_INVALIDO
      });
      return undefined;
    }

    const claveConsulta = `${digitos}-${padronRetryNonce}`;
    if (ultimoCuitConsultadoRef.current === claveConsulta) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      ultimoCuitConsultadoRef.current = claveConsulta;
      setConsultandoPadron(true);
      setEstadoPadron(null);

      const res = await consultarReceptorArca(digitos, {
        signal: controller.signal,
        cuit: cliente?.CUIT || '',
        pin: sesionPin || ''
      });
      if (res?.aborted) return;

      setConsultandoPadron(false);
      if (res?.razonSocial) {
        setReceptorNombre(res.razonSocial);
      }
      if (res?.domicilio) {
        setReceptorDomicilio(res.domicilio);
      }

      if (res?.ok && res.condicionIvaReceptorId) {
        const condLegible = formatearCondicionIvaCotidiana(
          res.condicionIvaReceptorId,
          res.condicionIvaDescripcion
        );
        const locProv = extraerLocalidadProvincia(res.domicilio, res);
        setCondicionIvaReceptorId(res.condicionIvaReceptorId);
        setCondicionIvaDescripcion(res.condicionIvaDescripcion);
        setMostrarFallbackCondicion(Boolean(res.fallbackManual));
        setEstadoPadron({
          origen: 'padron',
          cuit: digitos,
          razonSocial: res.razonSocial || formatCUIT(digitos),
          condicionLegible: condLegible,
          localidadProvincia: locProv,
          mensaje: `${res.razonSocial || formatCUIT(digitos)} — ${condLegible}`
        });
      } else {
        // Nunca pisar el CUIT (docTipo = 80) ni forzar Consumidor Final si el padrón no responde
        setMostrarFallbackCondicion(true);
        setCondicionIvaReceptorId((prev) => prev || null);
        setCondicionIvaDescripcion((prev) => prev || '');
        setEstadoPadron({
          origen: 'fallback',
          cuit: digitos,
          mensaje:
            res?.error ||
            'No pudimos traer los datos automáticos de ARCA. Completá el nombre y la condición fiscal a mano y seguí sin problema.'
        });
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [receptorTipo, receptorDocumento, padronRetryNonce]);

  const handleSeleccionarReceptorTipo = (opt) => {
    setReceptorTipo(opt);
    setPideFacturaConCuit(opt !== 'Consumidor Final');
    setErrorForm('');
    if (opt === 'Consumidor Final') {
      setCondicionIvaReceptorId(CONDICION_CONSUMIDOR_FINAL.id);
      setCondicionIvaDescripcion(CONDICION_CONSUMIDOR_FINAL.descripcion);
      setEstadoPadron(null);
      setMostrarFallbackCondicion(false);
      ultimoCuitConsultadoRef.current = '';
    } else {
      const digitos = String(receptorDocumento || '').replace(/\D/g, '');
      if (digitos.length !== 11 && (digitos.length < 7 || digitos.length > 8)) {
        setCondicionIvaReceptorId(null);
        setCondicionIvaDescripcion('');
      }
    }
  };

  const handleSeleccionarCondicionFallback = (idStr) => {
    const resuelta = resolverCondicionIvaRG5616(Number(idStr), '');
    if (resuelta) {
      setCondicionIvaReceptorId(resuelta.id);
      setCondicionIvaDescripcion(resuelta.descripcion);
      setErrorForm('');
    } else {
      setCondicionIvaReceptorId(null);
      setCondicionIvaDescripcion('');
    }
  };

  const mapearCondicionVentaDesdeAgenda = (condRaw = '') => {
    const txt = String(condRaw || '').toLowerCase();
    if (!txt) return 'Transferencia / Mercado Pago';
    if (txt.includes('cuenta corriente') || txt.includes('cta')) return 'Cuenta Corriente';
    if (txt.includes('contado') || txt.includes('efectivo')) return 'Contado';
    if (txt.includes('débito') || txt.includes('debito')) return 'Tarjeta de Débito';
    if (txt.includes('crédito') || txt.includes('credito')) return 'Tarjeta de Crédito';
    if (txt.includes('transfer') || txt.includes('mercado') || txt.includes('mp')) {
      return 'Transferencia / Mercado Pago';
    }
    return CONDICIONES_VENTA.find((c) => c.toLowerCase() === txt) || 'Transferencia / Mercado Pago';
  };

  const aplicarReceptorDesdeAgenda = (item) => {
    if (!item) return;
    setErrorForm('');
    const docLimpio = String(item.documento || item.cuit || item.dni || '').replace(/\D/g, '');
    const nombreLimpio = String(item.razonSocial || '').trim();
    const domLimpio = String(item.domicilio || '').trim();
    setReceptorDomicilio(domLimpio);

    if (docLimpio.length === 11 || (docLimpio.length >= 7 && docLimpio.length <= 8)) {
      setReceptorTipo('CUIT / DNI específico');
      setReceptorDocumento(docLimpio);
      setReceptorNombre(nombreLimpio);

      const condRes = resolverCondicionIvaRG5616(
        item.condicionIvaReceptorId || null,
        item.condicionIva || ''
      );
      if (condRes) {
        setCondicionIvaReceptorId(condRes.id);
        setCondicionIvaDescripcion(condRes.descripcion);
        setMostrarFallbackCondicion(false);
        ultimoCuitConsultadoRef.current = `${docLimpio}-${padronRetryNonce}`;
        setEstadoPadron({
          origen: 'padron',
          cuit: docLimpio,
          mensaje: `Cliente frecuente seleccionado: ${nombreLimpio} — ${condRes.descripcion}.`
        });
      } else {
        ultimoCuitConsultadoRef.current = '';
        if (docLimpio.length >= 7 && docLimpio.length <= 8) {
          setCondicionIvaReceptorId(CONDICION_CONSUMIDOR_FINAL.id);
          setCondicionIvaDescripcion(CONDICION_CONSUMIDOR_FINAL.descripcion);
          setMostrarFallbackCondicion(true);
        }
      }
    } else {
      setReceptorTipo('Consumidor Final');
      setReceptorDocumento('');
      setReceptorNombre(
        nombreLimpio && !/^consumidor final$/i.test(nombreLimpio) ? nombreLimpio : ''
      );
      setCondicionIvaReceptorId(CONDICION_CONSUMIDOR_FINAL.id);
      setCondicionIvaDescripcion(CONDICION_CONSUMIDOR_FINAL.descripcion);
      setEstadoPadron(null);
      setMostrarFallbackCondicion(false);
      ultimoCuitConsultadoRef.current = '';
    }
  };

  const clientesAgendaCombinados = useMemo(
    () =>
      combinarAgendaClientes(
        agendaData.clientesFrecuentes,
        leerContactosManuales(cliente?.CUIT)
      ),
    [agendaData.clientesFrecuentes, cliente?.CUIT]
  );

  const handleSeleccionarClienteFrecuente = (idxStr) => {
    setClienteFrecuenteSel(idxStr);
    if (idxStr === '') return;
    const item = clientesAgendaCombinados[Number(idxStr)];
    if (!item) return;
    aplicarReceptorDesdeAgenda(item);
    onToast?.(`Receptor completado: ${item.razonSocial}`);
  };

  // Autocompletar automáticamente cuando el usuario toca "Facturar" desde ClientesTab
  const aplicarReceptorRef = useRef(null);
  aplicarReceptorRef.current = aplicarReceptorDesdeAgenda;

  useEffect(() => {
    if (!clientePreseleccionado) return;
    setModoSeccion('factura');
    setTipoComprobante('Factura C');
    setFacturaAsociada('');
    setPideFacturaConCuit(
      Boolean(String(clientePreseleccionado.cuit || '').replace(/\D/g, '').length === 11)
    );
    aplicarReceptorRef.current?.(clientePreseleccionado);
    onToast?.(`Cliente cargado: ${clientePreseleccionado.razonSocial}`);
    onLimpiarClientePreseleccionado?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientePreseleccionado]);

  // Precargar automáticamente desde Caja Rápida, Duplicar factura, Borrador o Error de cola
  useEffect(() => {
    if (!prefillVenta) return;
    const esDuplicada = prefillVenta.origenTipo === 'DUPLICADA';
    const conceptoPrefill = prefillVenta.concepto
      ? normalizarConceptoFactura(prefillVenta.concepto)
      : unidadEsComercio
        ? 'Productos'
        : 'Servicios';
    const incluyeServiciosPrefill = conceptoPrefill !== 'Productos';

    setModoSeccion('factura');
    setTipoComprobante('Factura C');
    setFacturaAsociada('');
    setFecha(esDuplicada ? getHoyISO() : prefillVenta.fecha || getHoyISO());
    setConcepto(forzarServiciosArca ? 'Servicios' : conceptoPrefill);
    if (esDuplicada || incluyeServiciosPrefill) {
      setFechaDesde(esDuplicada ? rangoMes.inicio : prefillVenta.fechaDesde || rangoMes.inicio);
      setFechaHasta(esDuplicada ? rangoMes.fin : prefillVenta.fechaHasta || rangoMes.fin);
      setFechaVtoPago(esDuplicada ? rangoMes.fin : prefillVenta.fechaVtoPago || prefillVenta.fechaHasta || rangoMes.fin);
    }

    const docPrefill = String(prefillVenta.receptorDocumento || '').replace(/\D/g, '');
    if (docPrefill.length === 11) {
      setReceptorTipo('CUIT / DNI específico');
      setPideFacturaConCuit(true);
      setReceptorDocumento(docPrefill);
      setReceptorNombre(String(prefillVenta.receptorNombre || '').trim());
      setReceptorDomicilio(String(prefillVenta.receptorDomicilio || '').trim());
      if (prefillVenta.condicionIvaReceptorId) {
        setCondicionIvaReceptorId(Number(prefillVenta.condicionIvaReceptorId));
        setCondicionIvaDescripcion(String(prefillVenta.condicionIvaDescripcion || '').trim());
        ultimoCuitConsultadoRef.current = `${docPrefill}-${padronRetryNonce}`;
      } else {
        ultimoCuitConsultadoRef.current = '';
      }
    } else {
      setReceptorTipo('Consumidor Final');
      setPideFacturaConCuit(false);
      setReceptorDocumento(docPrefill);
      setReceptorNombre(String(prefillVenta.receptorNombre || '').trim());
      setReceptorDomicilio('');
      setCondicionIvaReceptorId(CONDICION_CONSUMIDOR_FINAL.id);
      setCondicionIvaDescripcion(CONDICION_CONSUMIDOR_FINAL.descripcion);
      setEstadoPadron(null);
      setMostrarFallbackCondicion(false);
    }
    setMostrarDniOpcionalCF(Boolean(docPrefill.length >= 7 && docPrefill.length <= 8));
    setPresupuestoOrigen(
      !esDuplicada && (prefillVenta.presupuestoOrigenId || prefillVenta.presupuestoOrigenNumero)
        ? {
            id: prefillVenta.presupuestoOrigenId || '',
            numero: prefillVenta.presupuestoOrigenNumero || '',
            receptorNombre: prefillVenta.receptorNombre || ''
          }
        : null
    );
    setBorradorEditandoId(!esDuplicada ? String(prefillVenta.borradorId || '') : '');
    setCondicionVenta(prefillVenta.condicionVenta || 'Contado');
    setEstadoPago(prefillVenta.estadoPago || 'Cobrada');
    setMontoParcialStr(
      prefillVenta.estadoPago === 'Pago Parcial' && prefillVenta.montoCancelado > 0
        ? formatearImporteInputAR(Number(prefillVenta.montoCancelado))
        : ''
    );
    setDescripcion(
      esDuplicada
        ? String(prefillVenta.descripcion || '')
        : String(prefillVenta.descripcion || 'Ventas varias - Caja diaria')
    );
    setImporteStr(
      prefillVenta.importe ? formatearImporteInputAR(Number(prefillVenta.importe)) : ''
    );
    setItemsFactura(Array.isArray(prefillVenta.items) ? prefillVenta.items : []);
    const idsOrigen = esDuplicada
      ? []
      : Array.isArray(prefillVenta.movimientosCajaOrigenIds)
        ? prefillVenta.movimientosCajaOrigenIds
        : Array.isArray(prefillVenta.movimientosIds)
          ? prefillVenta.movimientosIds
          : [];
    setMovimientosVinculadosIds(idsOrigen);
    const mpIdsPrefill = esDuplicada
      ? []
      : Array.isArray(prefillVenta.mpPaymentIds) && prefillVenta.mpPaymentIds.length > 0
        ? prefillVenta.mpPaymentIds.map((x) => String(x || '').trim()).filter(Boolean)
        : prefillVenta.mpPaymentId
          ? [String(prefillVenta.mpPaymentId).trim()]
          : [];
    setMpPaymentIdsOrigen(mpIdsPrefill);
    setPrefillMedioCobro(esDuplicada ? '' : String(prefillVenta.medioCobro || ''));
    setAvisoDuplicada(
      esDuplicada
        ? `Factura duplicada desde ${prefillVenta.facturaDuplicadaNumero || 'anterior'}. Revisá los datos y tocá Emitir.`
        : ''
    );
    setAvisoMpAgrupado(
      prefillVenta.origenTipo === 'MP_AGRUPADO' && mpIdsPrefill.length > 0
        ? `Agrupando ${mpIdsPrefill.length} ${
            mpIdsPrefill.length === 1 ? 'cobro' : 'cobros'
          } de Mercado Pago por ${formatARS(
            Number(prefillVenta.importe) || 0
          )} bruto. Revisá concepto (Productos / Servicios), fechas y datos del receptor antes de confirmar (si corresponde por tope ARCA, identificá al Consumidor Final).`
        : ''
    );
    setAvisoEnColaArca('');
    setUltimaFacturaEmitida(null);
    setSolicitudEstudioExito(null);
    setErrorModal('');
    setErrorForm('');
    setEstadoErrorEnvio(null);
    controlEnvioRef.current?.reiniciar();
    onLimpiarPrefillVenta?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillVenta]);

  const handleRepetirFactura = (fac) => {
    if (!fac) return;
    const hoyArg = getHoyArgentinaISO();
    const rangoArg = getRangoMesActualArgentina();

    // Limpiar explícitamente cualquier contexto heredado (MP, caja, presupuesto, borrador, ítems)
    setMpPaymentIdsOrigen([]);
    setMovimientosVinculadosIds([]);
    setPresupuestoOrigen(null);
    setBorradorEditandoId('');
    setItemsFactura([]);
    setAvisoMpAgrupado('');
    setAvisoDuplicada('');

    setTipoComprobante('Factura C');
    setFacturaAsociada('');
    setFecha(hoyArg);
    setFechaDesde(rangoArg.inicio);
    setFechaHasta(rangoArg.fin);
    setFechaVtoPago(rangoArg.fin);
    aplicarReceptorDesdeAgenda(fac);

    const conceptoNuevo = forzarServiciosArca
      ? 'Servicios'
      : /prod/i.test(String(fac.concepto || ''))
        ? 'Productos'
        : 'Servicios';
    setConcepto(conceptoNuevo);

    const condVentaMapeada = mapearCondicionVentaDesdeAgenda(fac.condicionPago);
    setCondicionVenta(condVentaMapeada);
    if (condVentaMapeada === 'Cuenta Corriente') {
      setEstadoPago('Pendiente de Cobro');
      setMontoParcialStr('');
    }

    if (fac.importeTotal > 0) {
      setImporteStr(formatearImporteInputAR(Number(fac.importeTotal)));
    }
    if (fac.descripcion) {
      setDescripcion(fac.descripcion);
    }
    setErrorForm('');
    onToast?.(
      `Factura precargada: ${fac.razonSocial}${fac.importeTotal > 0 ? ` (${formatARS(fac.importeTotal)})` : ''}. Revisá y confirmá.`
    );
  };

  const handleGuardarDiseno = (nuevoDiseno) => {
    const guardado = guardarDisenoCliente(cliente?.CUIT, nuevoDiseno);
    setDisenoMarca(guardado);
    onToast?.('¡Diseño de Mi Marca guardado! Se aplicará a tus Presupuestos y Facturas en PDF.');
  };

  const handleConvertirPresupuestoAFactura = (pres) => {
    if (!pres) return;
    setTipoComprobante('Factura C');
    setFacturaAsociada('');
    setFecha(getHoyISO());

    const docLimpio = String(pres.receptor?.documento || '').replace(/\D/g, '');
    setReceptorDomicilio(pres.receptor?.domicilio || '');
    if (docLimpio.length === 11) {
      setReceptorTipo('CUIT / DNI específico');
      setPideFacturaConCuit(true);
      setReceptorDocumento(docLimpio);
      setReceptorNombre(pres.receptor?.nombre || '');
      if (pres.receptor?.condicionIvaReceptorId) {
        setCondicionIvaReceptorId(Number(pres.receptor.condicionIvaReceptorId));
        setCondicionIvaDescripcion(String(pres.receptor.condicionIvaDescripcion || '').trim());
        ultimoCuitConsultadoRef.current = `${docLimpio}-${padronRetryNonce}`;
      } else {
        ultimoCuitConsultadoRef.current = '';
      }
      setMostrarDniOpcionalCF(false);
    } else if (docLimpio.length >= 7) {
      setReceptorTipo('Consumidor Final');
      setPideFacturaConCuit(false);
      setReceptorDocumento(docLimpio);
      setReceptorNombre(pres.receptor?.nombre || '');
      setCondicionIvaReceptorId(CONDICION_CONSUMIDOR_FINAL.id);
      setCondicionIvaDescripcion(CONDICION_CONSUMIDOR_FINAL.descripcion);
      setMostrarDniOpcionalCF(true);
    } else {
      setReceptorTipo('Consumidor Final');
      setPideFacturaConCuit(false);
      setReceptorDocumento('');
      setReceptorNombre(pres.receptor?.nombre || '');
      setCondicionIvaReceptorId(CONDICION_CONSUMIDOR_FINAL.id);
      setCondicionIvaDescripcion(CONDICION_CONSUMIDOR_FINAL.descripcion);
      setMostrarDniOpcionalCF(false);
    }

    setPresupuestoOrigen({
      id: pres.id || '',
      numero: pres.numero || '',
      receptorNombre: pres.receptor?.nombre || ''
    });
    if (pres.ventaVinculadaId) {
      setMovimientosVinculadosIds((prev) =>
        prev.includes(pres.ventaVinculadaId) ? prev : [...prev, pres.ventaVinculadaId]
      );
    }
    setEstadoErrorEnvio(null);
    controlEnvioRef.current?.reiniciar();

    const itemsDetallados = Array.isArray(pres.items)
      ? pres.items
          .filter((it) => it && String(it.descripcion || '').trim())
          .map((it) => ({
            descripcion: String(it.descripcion).trim(),
            cantidad: Number(it.cantidad) || 1,
            precioUnitario: Number(it.precioUnitario) || 0
          }))
      : [];

    setItemsFactura(itemsDetallados);

    const detalleItems = itemsDetallados
      .map((it) => {
        const cantTxt = it.cantidad > 1 ? `${it.cantidad}x ` : '';
        return `${cantTxt}${it.descripcion}`;
      })
      .join(' + ');

    setDescripcion(detalleItems || `Según Presupuesto ${pres.numero}`);
    setImporteStr(pres.total ? formatearImporteInputAR(Number(pres.total)) : '');
    setErrorForm('');
    setAvisoPresupuestoConvertido(
      `Datos cargados desde Presupuesto ${pres.numero} (${pres.receptor?.nombre || 'Cliente'}) con ${itemsDetallados.length} ${itemsDetallados.length === 1 ? 'ítem detallado' : 'ítems detallados'} para la tabla del PDF.`
    );
    setModoSeccion('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDictadoFactura = (transcript) => {
    const parsed = parsearDictadoFactura(transcript);
    setErrorForm('');

    if (parsed.tipoComprobante) setTipoComprobante(parsed.tipoComprobante);
    if (parsed.facturaAsociada) setFacturaAsociada(parsed.facturaAsociada);
    if (parsed.concepto) setConcepto(parsed.concepto);
    if (parsed.receptorTipo) setReceptorTipo(parsed.receptorTipo);
    if (parsed.receptorDocumento) setReceptorDocumento(parsed.receptorDocumento);
    if (parsed.condicionVenta) setCondicionVenta(parsed.condicionVenta);
    if (parsed.importe) setImporteStr(formatearImporteInputAR(Number(parsed.importe)));
    if (parsed.descripcion) setDescripcion(parsed.descripcion);

    const resumenCampos =
      parsed.camposDetectados.length > 0 ? ` (${parsed.camposDetectados.join(', ')})` : '';
    setAvisoVoz(`Datos completados por voz, revisá y confirmá antes de enviar${resumenCampos}.`);
  };

  useEffect(() => {
    if (!modalConfirmacion && !solicitudEstudioExito) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (modalConfirmacion && !enviando && !verificandoBio) setModalConfirmacion(false);
        if (solicitudEstudioExito) setSolicitudEstudioExito(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalConfirmacion, solicitudEstudioExito, enviando, verificandoBio]);

  const importeNum = parseImporteInputAR(importeStr);
  const montoParcialNum = parseImporteInputAR(montoParcialStr);
  const montoCanceladoFinal =
    estadoPago === 'Cobrada'
      ? importeNum
      : estadoPago === 'Pendiente de Cobro'
        ? 0
        : Math.round(montoParcialNum * 100) / 100;
  const cbteInfo = useMemo(
    () => resolverCbteTipoMonotributo(tipoComprobante),
    [tipoComprobante]
  );
  const docDigitosActual = String(receptorDocumento || '').replace(/\D/g, '');
  const superaTopeCF =
    receptorTipo === 'Consumidor Final' && importeNum >= TOPE_CONSUMIDOR_FINAL;
  const faltaDocTopeCF =
    superaTopeCF && docDigitosActual.length !== 11 && (docDigitosActual.length < 7 || docDigitosActual.length > 8);

  const condicionIvaEfectivaId =
    receptorTipo === 'Consumidor Final'
      ? CONDICION_CONSUMIDOR_FINAL.id
      : condicionIvaReceptorId;
  const condicionIvaEfectivaDesc =
    receptorTipo === 'Consumidor Final'
      ? CONDICION_CONSUMIDOR_FINAL.descripcion
      : condicionIvaDescripcion || '';

  const etiquetaComprobanteAuto = `Comprobante automático: ${cbteInfo.etiqueta} — Receptor: ${
    condicionIvaEfectivaDesc || 'Seleccionar condición frente al IVA'
  }`;

  const validacionPrecioUnitario = useMemo(
    () =>
      validarPrecioUnitarioComercio({
        tipoUnidad: unidadEsComercio ? 'COMERCIO' : 'SERVICIOS',
        concepto,
        importe: importeNum,
        items: itemsFactura
      }),
    [unidadEsComercio, concepto, importeNum, itemsFactura]
  );

  const ultimas3 = useMemo(() => ventas.slice(0, 3), [ventas]);

  const validarYConfirmar = (e) => {
    e.preventDefault();
    setErrorForm('');

    if (!validacionPrecioUnitario.ok) {
      setErrorForm(validacionPrecioUnitario.mensaje);
      onNotificarAlertaEstudio?.({
        tipoAlerta: 'PRECIO_UNITARIO_EXCEDIDO',
        importe: validacionPrecioUnitario.precioDetectado,
        limite: validacionPrecioUnitario.limite,
        unidadExplotacion: unidadActiva?.nombreComercial || '',
        tipoUnidad: unidadActiva?.tipo || 'COMERCIO',
        detalle: descripcion.trim()
      });
      return;
    }

    if (consultandoPadron) {
      setErrorForm('Aguardá un instante mientras completamos los datos del receptor desde el padrón ARCA.');
      return;
    }
    if (concepto === 'Servicios' && (!fechaDesde || !fechaHasta)) {
      setErrorForm('Para Servicios indicá las fechas Desde y Hasta del período prestado.');
      return;
    }
    if (!descripcion.trim()) {
      setErrorForm('Escribí una breve descripción del servicio o producto.');
      return;
    }

    const preValidacion =
      receptorTipo === 'CUIT / DNI específico' &&
      docDigitosActual.length === 11 &&
      !esCuitValidoModulo11(docDigitosActual)
        ? { ok: false, error: MENSAJE_CUIT_INVALIDO }
        : receptorTipo === 'Consumidor Final' && superaTopeCF && faltaDocTopeCF
          ? { ok: false, error: MENSAJE_TOPE_CF_COTIDIANO }
          : validarCoherenciaRG5616({
              tipoComprobante: cbteInfo.etiqueta,
              receptorTipo,
              receptorDocumento,
              condicionIvaReceptorId: condicionIvaEfectivaId,
              condicionIvaDescripcion: condicionIvaEfectivaDesc,
              importe: importeNum,
              facturaAsociada
            });

    if (!preValidacion.ok) {
      setErrorForm(preValidacion.error);
      return;
    }

    if (tipoComprobante === 'Factura C' && estadoPago === 'Pago Parcial') {
      if (!(montoParcialNum > 0)) {
        setErrorForm('Ingresá el monto cobrado parcial mayor a $ 0.');
        return;
      }
      if (montoParcialNum > importeNum) {
        setErrorForm(
          `El monto cobrado parcial no puede superar el importe total (${formatARS(importeNum)}).`
        );
        return;
      }
    }

    // REGLA FISCAL: Las Notas de Crédito C (COD. 013) NUNCA son bloqueadas por Max_Facturas_Mes
    if (cbteInfo.cbteTipo !== 13 && limiteFacturasAlcanzado) {
      onAbrirUpgradePlan?.({
        motivo: `Alcanzaste el límite mensual de ${limiteFacturasMes} facturas de tu ${planCfg.nombreVisible || planActivo?.nombre || 'Plan Esencial'}.`,
        recursoBloqueado: 'Límite mensual de facturas'
      });
      return;
    }

    setErrorModal('');
    setEstadoErrorEnvio(null);
    setModalConfirmacion(true);
  };

  const generarPdfBrandedFactura = async (v, itemsExplicito = null) => {
    const disenoActual = leerDisenoEfectivoCliente(cliente?.CUIT, cliente, permiteDisenoFactura);
    const metaGuardada = leerMetaFacturaLocal(cliente?.CUIT, {
      cae: v.cae,
      numeroComprobante: v.numeroComprobante,
      id: v.id
    });
    const itemsGuardados =
      itemsExplicito && itemsExplicito.length > 0
        ? itemsExplicito
        : Array.isArray(v.items) && v.items.length > 0
          ? v.items
          : leerItemsFacturaLocal(cliente?.CUIT, {
              cae: v.cae,
              numeroComprobante: v.numeroComprobante,
              id: v.id
            });

    const itemsFinal =
      itemsGuardados && itemsGuardados.length > 0
        ? itemsGuardados
        : [
            {
              descripcion: v.descripcion || v.tipoComprobante || 'Servicios profesionales',
              cantidad: 1,
              precioUnitario: Number(v.importe) || 0
            }
          ];

    const docDigGuardado = String(
      v.receptorDocumento ||
        (v.docNro > 0 ? v.docNro : '') ||
        metaGuardada?.receptorDocumento ||
        (metaGuardada?.docNro > 0 ? metaGuardada.docNro : '') ||
        ''
    ).replace(/\D/g, '');

    const docTipoFinal =
      Number(v.docTipo || metaGuardada?.docTipo) ||
      (docDigGuardado.length === 11
        ? 80
        : docDigGuardado.length >= 7 && docDigGuardado.length <= 8
          ? 96
          : 99);
    const docNroFinal =
      docTipoFinal === 99
        ? 0
        : Number(docDigGuardado || v.docNro || metaGuardada?.docNro || 0);

    const nombreCandidato = String(v.receptorNombre || '').trim();
    const nombreFinal =
      nombreCandidato && !(docTipoFinal === 80 && /^consumidor final$/i.test(nombreCandidato))
        ? nombreCandidato
        : metaGuardada?.receptorNombre ||
          (docTipoFinal === 80 && docDigGuardado
            ? `CUIT ${formatCUIT(docDigGuardado)}`
            : v.receptorTipo || 'Consumidor Final');

    const condIvaDescFinal =
      v.condicionIvaTexto ||
      v.condicionIvaDescripcion ||
      v.condicionIva ||
      metaGuardada?.condicionIvaDescripcion ||
      (docTipoFinal === 80 ? 'Responsable Monotributo' : 'Consumidor Final');
    const condIvaIdFinal =
      v.condicionIvaReceptorId || metaGuardada?.condicionIvaReceptorId || (docTipoFinal === 99 ? 5 : null);

    const conceptoFinal = v.concepto || metaGuardada?.concepto || 'Servicios';
    const conceptoCodigoFinal =
      Number(v.conceptoCodigo || metaGuardada?.conceptoCodigo) ||
      (conceptoFinal === 'Productos' ? 1 : 2);
    const vtoCaeFinal = extraerVtoCae(v) || extraerVtoCae(metaGuardada) || '';

    return generarComprobantePDF({
      tipo: 'FACTURA',
      cliente,
      receptor: {
        nombre: nombreFinal,
        documento: docNroFinal > 0 ? String(docNroFinal) : '',
        domicilio: v.receptorDomicilio || metaGuardada?.receptorDomicilio || '',
        condicionIva: condIvaDescFinal,
        condicionIvaReceptorId: condIvaIdFinal
      },
      items: itemsFinal,
      observaciones: v.observacion || '',
      arcaData: {
        tipoComprobante: v.tipoComprobante || 'Factura C',
        cbteTipo: v.cbteTipo || metaGuardada?.cbteTipo || resolverCbteTipoMonotributo(v.tipoComprobante).cbteTipo,
        numeroComprobante: v.numeroComprobante || '00001-00000001',
        puntoVenta: v.puntoVenta || cliente?.Punto_Venta || 1,
        fecha: v.fecha || getHoyISO(),
        concepto: conceptoFinal,
        conceptoCodigo: conceptoCodigoFinal,
        fechaDesde: v.fechaDesde || metaGuardada?.fechaDesde || '',
        fechaHasta: v.fechaHasta || metaGuardada?.fechaHasta || '',
        condicionVenta: v.condicionVenta || metaGuardada?.condicionVenta || '',
        condicionIvaReceptorId: condIvaIdFinal,
        condicionIvaTexto: condIvaDescFinal,
        condicionIvaDescripcion: condIvaDescFinal,
        docTipo: docTipoFinal,
        docNro: docNroFinal,
        cae: v.cae || metaGuardada?.cae || '',
        vtoCae: vtoCaeFinal,
        caeVto: vtoCaeFinal
      },
      diseno: disenoActual
    });
  };

  const handleVerDescargarPdfVenta = async (v) => {
    setErrorPdf('');
    setOverlayMsg('Generando factura con tu diseño...');
    try {
      const { filename } = await descargarPdfComprobanteDesdeVenta({
        item: v,
        cliente,
        permiteDisenoFactura
      });
      onToast?.(`Factura descargada: ${filename}`);
    } catch (err) {
      const msg = err?.message || String(err) || 'Error desconocido al generar el PDF.';
      setErrorPdf(`No se pudo generar el PDF diseñado: ${msg}`);
      onToast?.(`Error PDF: ${msg}`, 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleCompartirPdfVenta = async (v, blobPre = null, filenamePre = '') => {
    setErrorPdf('');
    setOverlayMsg('Preparando comprobante para compartir...');
    try {
      if (blobPre) {
        const titulo = `${v.tipoComprobante || 'Factura C'} ${v.numeroComprobante || ''}`.trim();
        const texto = `${titulo} • Fecha: ${formatFechaAR(v.fecha)} • Importe: ${formatARS(v.importe)}${v.cae ? ` • CAE: ${v.cae}` : ''}`;
        const res = await compartirDocumento({
          titulo,
          texto,
          blob: blobPre,
          nombreArchivo: filenamePre || `${titulo.replace(/[^a-zA-Z0-9-_]/g, '_')}_Diseñada.pdf`
        });
        if (res.shared) {
          onToast?.(
            res.method === 'download-fallback'
              ? `PDF descargado para compartir: ${filenamePre}`
              : 'Comprobante listo para compartir.'
          );
        }
        return;
      }

      const res = await compartirComprobantePorWhatsApp({
        item: v,
        cliente,
        permiteDisenoFactura
      });
      if (res?.shared) {
        onToast?.(
          res.method === 'whatsapp-url'
            ? 'Resumen listo para enviar por WhatsApp.'
            : res.method === 'download-fallback'
              ? `PDF descargado para compartir: ${res.filename}`
              : 'Comprobante listo para compartir.'
        );
      }
    } catch (err) {
      const msg = err?.message || String(err) || 'Error desconocido al compartir el PDF.';
      setErrorPdf(`No se pudo generar o compartir el PDF diseñado: ${msg}`);
      onToast?.(`Error PDF: ${msg}`, 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const guardarContactoEnAgendaLocal = (docLimpio, nombreFinal, domicilioFinal, condId, condDesc) => {
    try {
      if (cliente?.CUIT && docLimpio.length === 11 && nombreFinal && !/^CUIT\s/i.test(nombreFinal)) {
        upsertContactoManual(cliente.CUIT, {
          documento: docLimpio,
          cuit: docLimpio,
          razonSocial: nombreFinal,
          domicilio: domicilioFinal,
          condicionIvaReceptorId: condId,
          condicionIva: condDesc
        });
      }
    } catch {
      // No interrumpir el flujo principal si falla el guardado local de agenda
    }
  };

  const resetearFormularioFactura = () => {
    setDescripcion('');
    setImporteStr('');
    setEstadoPago('Cobrada');
    setMontoParcialStr('');
    setClienteFrecuenteSel('');
    setFacturaRecienteSel('');
    setItemsFactura([]);
    setPresupuestoOrigen(null);
    setBorradorEditandoId('');
    setAvisoDuplicada('');
    setAvisoMpAgrupado('');
    setMostrarDniOpcionalCF(false);
    setMovimientosVinculadosIds([]);
    setMpPaymentIdsOrigen([]);
    setPrefillMedioCobro('');
    setPideFacturaConCuit(false);
    setAvisoPresupuestoConvertido('');
    setFacturaAsociada('');
    setReceptorDocumento('');
    setReceptorNombre('');
    setReceptorDomicilio('');
    setEstadoPadron(null);
    setMostrarFallbackCondicion(false);
    setEstadoErrorEnvio(null);
    ultimoCuitConsultadoRef.current = '';
    controlEnvioRef.current?.reiniciar();
    ultimoPayloadConfirmadoRef.current = null;
    if (receptorTipo === 'Consumidor Final') {
      setCondicionIvaReceptorId(CONDICION_CONSUMIDOR_FINAL.id);
      setCondicionIvaDescripcion(CONDICION_CONSUMIDOR_FINAL.descripcion);
    } else {
      setCondicionIvaReceptorId(null);
      setCondicionIvaDescripcion('');
    }
  };

  const handleConfirmarEnvio = async () => {
    if (controlEnvioRef.current?.estaEnCurso()) return;
    setErrorModal('');
    setEstadoErrorEnvio(null);

    // Validación de Precio Unitario Máximo ($716.840,77) en Comercio
    if (!validacionPrecioUnitario.ok) {
      setErrorModal(validacionPrecioUnitario.mensaje);
      onNotificarAlertaEstudio?.({
        tipoAlerta: 'PRECIO_UNITARIO_EXCEDIDO',
        importe: validacionPrecioUnitario.precioDetectado,
        limite: validacionPrecioUnitario.limite,
        unidadExplotacion: unidadActiva?.nombreComercial || '',
        tipoUnidad: unidadActiva?.tipo || 'COMERCIO',
        detalle: descripcion.trim()
      });
      return;
    }

    if (
      receptorTipo === 'CUIT / DNI específico' &&
      docDigitosActual.length === 11 &&
      !esCuitValidoModulo11(docDigitosActual)
    ) {
      setErrorModal(MENSAJE_CUIT_INVALIDO);
      return;
    }

    // Pre-validación RG 5616 antes de biometría y solicitud de CAE
    const preVal = validarCoherenciaRG5616({
      tipoComprobante: cbteInfo.etiqueta,
      receptorTipo,
      receptorDocumento,
      condicionIvaReceptorId: condicionIvaEfectivaId,
      condicionIvaDescripcion: condicionIvaEfectivaDesc,
      importe: importeNum,
      facturaAsociada
    });
    if (!preVal.ok) {
      setErrorModal(preVal.error);
      return;
    }

    // En Modo Automático (AUTOMATICO_WS) se exige verificación biométrica OBLIGATORIA (WebAuthn)
    // sin ningún fallback ni bypass, tanto para Factura C como para Nota de Crédito C.
    let verificadoBiometricamente = false;
    let credentialIdVerificado = '';
    if (esModoAutomatico) {
      setVerificandoBio(true);
      try {
        const bioRes = await verificarBiometriaParaEmision({
          cuit: cliente?.CUIT || '',
          pin: sesionPin || '',
          nombre: cliente?.Cliente || ''
        });
        if (!bioRes || bioRes.ok !== true || bioRes.verified !== true || !bioRes.credentialId) {
          setErrorModal(
            `No se pudo verificar tu huella dactilar. La emisión de la ${preVal.tipoComprobante} fue bloqueada por seguridad.`
          );
          return;
        }
        verificadoBiometricamente = true;
        credentialIdVerificado = String(bioRes.credentialId);
      } catch (err) {
        setErrorModal(
          err?.message ||
            `No se pudo validar tu huella dactilar. La emisión de la ${preVal.tipoComprobante} fue bloqueada por seguridad.`
        );
        return;
      } finally {
        setVerificandoBio(false);
      }

      // Candado duro: jamás continuar si no quedó verificada la biometría
      if (verificadoBiometricamente !== true || !credentialIdVerificado) {
        setErrorModal(
          `Emisión bloqueada: se requiere huella dactilar verificada para emitir la ${preVal.tipoComprobante}.`
        );
        return;
      }
    }

    const inicioCtrl = controlEnvioRef.current.iniciar({
      presupuestoId: presupuestoOrigen?.id || '',
      ventaId: movimientosVinculadosIds[0] || ''
    });
    if (!inicioCtrl.permitido) return;
    const requestIdIntento = generarClientRequestId() || inicioCtrl.requestId;

    setErrorPdf('');
    setEnviando(true);
    setOverlayMsg(modalidadFacturacion.textoEnviando);
    try {
      const itemsParaEmitir =
        itemsFactura.length > 0
          ? itemsFactura
          : [
              {
                descripcion: descripcion.trim(),
                cantidad: 1,
                precioUnitario: importeNum
              }
            ];

      const docLimpioEnvio = preVal.docNro > 0 ? String(preVal.docNro) : '';
      const receptorNombreFinal =
        receptorNombre.trim() ||
        (preVal.docTipo === 80 && docLimpioEnvio
          ? `CUIT ${formatCUIT(docLimpioEnvio)}`
          : preVal.docTipo === 96 && docLimpioEnvio
            ? `DNI ${docLimpioEnvio}`
            : 'Consumidor Final');
      const receptorDomicilioFinal = receptorDomicilio.trim();
      const conceptoFinal = forzarServiciosArca ? 'Servicios' : concepto;
      const conceptoCodigoFinal = forzarServiciosArca
        ? 2
        : conceptoFinal === 'Productos y Servicios'
          ? 3
          : conceptoFinal === 'Productos'
            ? 1
            : 2;
      const incluyeServiciosArca = conceptoCodigoFinal === 2 || conceptoCodigoFinal === 3;
      const fechaDesdeFinal = incluyeServiciosArca ? fechaDesde || rangoMes.inicio : '';
      const fechaHastaFinal = incluyeServiciosArca ? fechaHasta || rangoMes.fin : '';
      const fechaVtoPagoFinal = incluyeServiciosArca
        ? fechaVtoPago || fechaHastaFinal || rangoMes.fin
        : '';
      const fchServDesdeArca = fechaDesdeFinal ? fechaDesdeFinal.replace(/-/g, '') : '';
      const fchServHastaArca = fechaHastaFinal ? fechaHastaFinal.replace(/-/g, '') : '';
      const fchVtoPagoArca = fechaVtoPagoFinal ? fechaVtoPagoFinal.replace(/-/g, '') : '';

      const condicionVentaFinal =
        preVal.cbteTipo !== 13 && estadoPago === 'Pendiente de Cobro'
          ? 'Cuenta Corriente'
          : condicionVenta;

      const payloadEnvio = {
        clientRequestId: requestIdIntento,
        requestId: requestIdIntento,
        tipoComprobante: preVal.tipoComprobante,
        cbteTipo: preVal.cbteTipo,
        puntoVenta: puntoVentaActivo,
        facturaAsociada: preVal.cbteTipo === 13 ? facturaAsociada.trim() : '',
        concepto: conceptoFinal,
        conceptoCodigo: conceptoCodigoFinal,
        fecha,
        fechaDesde: fechaDesdeFinal,
        fechaHasta: fechaHastaFinal,
        fechaVtoPago: fechaVtoPagoFinal,
        FchServDesde: fchServDesdeArca,
        FchServHasta: fchServHastaArca,
        FchVtoPago: fchVtoPagoArca,
        receptorTipo,
        receptorDocumento: docLimpioEnvio,
        receptorNombre: receptorNombreFinal,
        receptorDomicilio: receptorDomicilioFinal,
        condicionIva: preVal.condicionIvaDescripcion,
        condicionIvaTexto: preVal.condicionIvaDescripcion,
        condicionIvaDescripcion: preVal.condicionIvaDescripcion,
        condicionIvaReceptorId: preVal.condicionIvaReceptorId,
        CondicionIVAReceptorId: preVal.CondicionIVAReceptorId || preVal.condicionIvaReceptorId,
        docTipo: preVal.docTipo,
        docNro: preVal.docNro,
        condicionVenta: condicionVentaFinal,
        medioCobro: prefillMedioCobro || condicionVentaFinal,
        unidadId: unidadActiva?.id || '',
        unidadExplotacion: unidadActiva?.nombreComercial || '',
        tipoUnidad:
          unidadActiva?.tipo || (conceptoCodigoFinal === 1 ? 'COMERCIO' : 'SERVICIOS'),
        estadoFiscal: esModoAutomatico ? 'FACTURADO_ARCA' : 'FACTURA_PEDIDA',
        movimientosAgrupados:
          movimientosVinculadosIds.length > 0 ? movimientosVinculadosIds : undefined,
        ...(mpPaymentIdsOrigen.length > 0
          ? { mpPaymentId: mpPaymentIdsOrigen[0], mpPaymentIds: mpPaymentIdsOrigen }
          : {}),
        presupuestoOrigenId: presupuestoOrigen?.id || '',
        presupuestoOrigenNumero: presupuestoOrigen?.numero || '',
        descripcion: descripcion.trim(),
        items: itemsParaEmitir,
        importe: importeNum,
        estadoPago: preVal.cbteTipo === 13 ? 'Cobrada' : estadoPago,
        montoCancelado: preVal.cbteTipo === 13 ? importeNum : montoCanceladoFinal,
        estado: 'Solicitada',
        arcaDirectMode: esModoAutomatico,
        modalidadArca: cliente?.Modalidad_ARCA || (esModoAutomatico ? 'AUTOMATICO_WS' : 'MANUAL_WEB'),
        modoFacturacion: esModoAutomatico ? 'AUTOMATICO_WS' : 'MANUAL_WEB',
        verificacionBiometrica: verificadoBiometricamente,
        biometricCredentialId: credentialIdVerificado
      };
      ultimoPayloadConfirmadoRef.current = payloadEnvio;

      const res = await onSolicitarFactura(payloadEnvio);

      if (res?.errorCode === 'LIMITE_PLAN_ALCANZADO') {
        setModalConfirmacion(false);
        onAbrirUpgradePlan?.({
          motivo:
            res?.mensaje ||
            `Alcanzaste el límite mensual de facturas de tu ${planActivo?.nombre || 'plan actual'}.`,
          recursoBloqueado: 'Límite mensual de facturas'
        });
        return;
      }

      setModalConfirmacion(false);

      // Si ARCA autorizó la factura con CAE, generar inmediatamente el PDF con el diseño del cliente y respaldar en Drive
      const caeEmitido = String(res?.cae || res?.item?.cae || '').trim();
      const vtoCaeEmitido = extraerVtoCae(res);
      const nroEmitido = String(
        res?.nroFormateado ||
          res?.ncFormateada ||
          res?.numeroComprobante ||
          res?.item?.numeroComprobante ||
          ''
      ).trim();
      const ptoVtaEmitido = Number(
        res?.puntoVenta || (nroEmitido.match(/^(\d{1,5})-/) || [])[1] || puntoVentaActivo
      );

      const pendienteWsaa = Boolean(
        res?.pendientePorWsaa || res?.codigo === 'WSAA_TA_YA_VIGENTE'
      );
      const esEnvioColaEstudio =
        !caeEmitido &&
        (esColaEstudio ||
          !esModoAutomatico ||
          pendienteWsaa ||
          String(res?.modo || res?.arcaModo || '').toUpperCase() === 'COLA_ESTUDIO' ||
          /pendiente/i.test(String(res?.estado || '')));

      if (
        onFacturaEmitida &&
        (movimientosVinculadosIds.length > 0 || presupuestoOrigen?.id || mpPaymentIdsOrigen.length > 0)
      ) {
        onFacturaEmitida({
          movimientosIds: movimientosVinculadosIds,
          mpPaymentId: mpPaymentIdsOrigen[0] || '',
          mpPaymentIds: mpPaymentIdsOrigen,
          presupuestoOrigenId: presupuestoOrigen?.id || '',
          esPendienteEstudio: esEnvioColaEstudio,
          fila: res?.fila || null,
          solicitudRef: requestIdIntento,
          numeroComprobante: nroEmitido || res?.item?.numeroComprobante || 'Solicitada',
          puntoVenta: ptoVtaEmitido,
          cbteTipo: preVal.cbteTipo,
          tipoComprobante: preVal.tipoComprobante,
          fecha,
          importe: importeNum,
          receptorNombre: receptorNombreFinal,
          receptorDocumento: docLimpioEnvio,
          receptorDomicilio: receptorDomicilioFinal,
          docTipo: preVal.docTipo,
          docNro: preVal.docNro,
          condicionIvaReceptorId: preVal.condicionIvaReceptorId,
          condicionIvaDescripcion: preVal.condicionIvaDescripcion,
          concepto: conceptoFinal,
          conceptoCodigo: conceptoCodigoFinal,
          condicionVenta: condicionVentaFinal,
          descripcion: descripcion.trim(),
          unidadId: unidadActiva?.id || '',
          unidadExplotacion: unidadActiva?.nombreComercial || '',
          tipoUnidad: unidadActiva?.tipo || (conceptoCodigoFinal === 1 ? 'COMERCIO' : 'SERVICIOS'),
          ventaId: res?.item?.id || '',
          cae: caeEmitido,
          vtoCae: vtoCaeEmitido ? formatFechaAR(vtoCaeEmitido) : '',
          vtoCaeIso: vtoCaeEmitido || ''
        });
      }

      guardarContactoEnAgendaLocal(
        docLimpioEnvio,
        receptorNombreFinal,
        receptorDomicilioFinal,
        preVal.condicionIvaReceptorId,
        preVal.condicionIvaDescripcion
      );

      const clavesFactura = [caeEmitido, nroEmitido, res?.item?.id];
      if (itemsFactura.length > 0) {
        guardarItemsFacturaLocal(cliente?.CUIT, clavesFactura, itemsParaEmitir);
      }
      guardarMetaFacturaLocal(cliente?.CUIT, clavesFactura, {
        receptorNombre: receptorNombreFinal,
        receptorDocumento: docLimpioEnvio,
        receptorDomicilio: receptorDomicilioFinal,
        condicionIvaReceptorId: preVal.condicionIvaReceptorId,
        condicionIvaDescripcion: preVal.condicionIvaDescripcion,
        docTipo: preVal.docTipo,
        docNro: preVal.docNro,
        cbteTipo: preVal.cbteTipo,
        condicionVenta,
        concepto,
        conceptoCodigo: conceptoCodigoFinal,
        fechaDesde: fechaDesdeFinal,
        fechaHasta: fechaHastaFinal,
        vtoCae: vtoCaeEmitido,
        cae: caeEmitido
      });

      const montoCobradoFinal =
        preVal.cbteTipo === 13
          ? importeNum
          : estadoPago === 'Cobrada'
            ? importeNum
            : estadoPago === 'Pago Parcial'
              ? Math.min(importeNum, Math.max(0, montoCanceladoFinal))
              : 0;
      const saldoPendienteFinal =
        preVal.cbteTipo === 13
          ? 0
          : Math.max(0, Math.round((importeNum - montoCobradoFinal) * 100) / 100);
      const resumenCobro =
        preVal.cbteTipo !== 13 && saldoPendienteFinal > 0
          ? {
              estadoPago,
              montoTotal: importeNum,
              montoCobrado: montoCobradoFinal,
              medioPago: condicionVentaFinal,
              saldoPendiente: saldoPendienteFinal
            }
          : null;

      if (caeEmitido) {
        const ventaEmitida = {
          id: res?.item?.id || `FAC-${Date.now()}`,
          tipoComprobante: preVal.tipoComprobante,
          cbteTipo: preVal.cbteTipo,
          numeroComprobante: nroEmitido || String(res?.nroComprobante || '00001-00000001'),
          puntoVenta: ptoVtaEmitido,
          fecha,
          concepto,
          conceptoCodigo: conceptoCodigoFinal,
          fechaDesde: fechaDesdeFinal,
          fechaHasta: fechaHastaFinal,
          receptorTipo,
          receptorNombre: receptorNombreFinal,
          receptorDocumento: docLimpioEnvio,
          receptorDomicilio: receptorDomicilioFinal,
          condicionIva: preVal.condicionIvaDescripcion,
          condicionIvaTexto: preVal.condicionIvaDescripcion,
          condicionIvaDescripcion: preVal.condicionIvaDescripcion,
          condicionIvaReceptorId: preVal.condicionIvaReceptorId,
          docTipo: preVal.docTipo,
          docNro: preVal.docNro,
          condicionVenta,
          descripcion: descripcion.trim(),
          importe: importeNum,
          cae: caeEmitido,
          vtoCae: vtoCaeEmitido,
          caeVto: vtoCaeEmitido,
          items: itemsParaEmitir
        };

        setOverlayMsg('Generando factura con tu diseño...');
        try {
          const { blob, filename } = await generarPdfBrandedFactura(ventaEmitida, itemsParaEmitir);
          descargarBlob(blob, filename);
          setUltimaFacturaEmitida({ venta: ventaEmitida, blob, filename, resumenCobro });

          // Respaldar el PDF estilizado en Base64 en Google Drive del cliente
          if (onGuardarPdfEstilizado) {
            setOverlayMsg('Guardando comprobante en Drive...');
            try {
              const pdfBase64 = await blobABase64(blob);
              await onGuardarPdfEstilizado({
                puntoVenta: ptoVtaEmitido,
                numeroComprobante: ventaEmitida.numeroComprobante,
                cae: caeEmitido,
                pdfBase64,
                fileName: filename
              });
            } catch {
              // No bloquear la entrega del PDF local si el respaldo en Drive falla
            }
          }
        } catch (errPdf) {
          const msgPdf = errPdf?.message || String(errPdf) || 'Error desconocido al armar el PDF.';
          setErrorPdf(`Factura autorizada (CAE ${caeEmitido}), pero falló la generación del PDF diseñado: ${msgPdf}`);
          onToast?.(`Error al generar PDF diseñado: ${msgPdf}`, 'error');
        }
      } else {
        setSolicitudEstudioExito({
          tipoComprobante: preVal.tipoComprobante,
          receptorNombre: receptorNombreFinal,
          importe: importeNum,
          fecha,
          resumenCobro,
          mensaje:
            res?.mensaje ||
            res?.message ||
            'Tu pedido quedó registrado en Pendientes. Te avisamos apenas el PDF esté listo.'
        });
      }

      // Actualizar cache de agenda y últimas facturas en segundo plano
      if (cliente?.CUIT) {
        obtenerAgendaYUltimasFacturas({ cuit: cliente.CUIT, pin: sesionPin })
          .then((resAg) => resAg && setAgendaData(resAg))
          .catch(() => {});
      }
      if (borradorEditandoId && onEliminarBorrador) {
        void onEliminarBorrador({ id: borradorEditandoId, silencioso: true });
      }
      resetearFormularioFactura();
    } catch (err) {
      if (
        err?.errorCode === 'LIMITE_PLAN_ALCANZADO' ||
        /LIMITE_PLAN_ALCANZADO/i.test(String(err?.message || ''))
      ) {
        setModalConfirmacion(false);
        onAbrirUpgradePlan?.({
          motivo:
            err?.mensaje ||
            err?.message ||
            `Alcanzaste el límite mensual de facturas de tu ${planActivo?.nombre || 'plan actual'}.`,
          recursoBloqueado: 'Límite mensual de facturas'
        });
        return;
      }

      // Resiliencia anti-caídas ARCA: ante fallo de infraestructura/timeout/5xx, guardar en EN_COLA_ARCA
      const payloadActual = ultimoPayloadConfirmadoRef.current;
      if (
        preVal.cbteTipo === 11 &&
        payloadActual &&
        onEncolarFacturaArca &&
        esFalloInfraestructuraArca(err)
      ) {
        try {
          await onEncolarFacturaArca({
            clientRequestId: payloadActual.clientRequestId || requestIdIntento,
            payload: payloadActual,
            lastError: err?.message || 'ARCA no respondió en este momento.'
          });
          if (borradorEditandoId && onEliminarBorrador) {
            void onEliminarBorrador({ id: borradorEditandoId, silencioso: true });
          }
          setModalConfirmacion(false);
          setAvisoEnColaArca(MSG_EN_COLA_ARCA);
          resetearFormularioFactura();
          return;
        } catch {
          // Si incluso la cola fallara, caer al mensaje clasificado habitual
        }
      }

      const clasif = clasificarErrorEmisionArca(err, { esModoAutomatico });
      setEstadoErrorEnvio(clasif);
      setErrorModal(clasif.mensajeUsuario);
    } finally {
      controlEnvioRef.current?.finalizar();
      setEnviando(false);
      setOverlayMsg('');
    }
  };

  const handleGuardarBorradorClick = async () => {
    if (!onGuardarBorrador || guardandoBorrador) return;
    setErrorForm('');
    const conceptoFinal = forzarServiciosArca ? 'Servicios' : concepto;
    const conceptoCodigoFinal = forzarServiciosArca
      ? 2
      : conceptoFinal === 'Productos y Servicios'
        ? 3
        : conceptoFinal === 'Productos'
          ? 1
          : 2;
    const incluyeServiciosArca = conceptoCodigoFinal === 2 || conceptoCodigoFinal === 3;
    const draftPayload = {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      puntoVenta: puntoVentaActivo,
      concepto: conceptoFinal,
      conceptoCodigo: conceptoCodigoFinal,
      fecha: fecha || getHoyISO(),
      fechaDesde: incluyeServiciosArca ? fechaDesde || rangoMes.inicio : '',
      fechaHasta: incluyeServiciosArca ? fechaHasta || rangoMes.fin : '',
      fechaVtoPago: incluyeServiciosArca ? fechaVtoPago || fechaHasta || rangoMes.fin : '',
      receptorTipo,
      receptorDocumento: String(receptorDocumento || '').replace(/\D/g, ''),
      receptorNombre: receptorNombre.trim(),
      receptorDomicilio: receptorDomicilio.trim(),
      condicionIvaReceptorId: condicionIvaEfectivaId,
      condicionIvaDescripcion: condicionIvaEfectivaDesc,
      condicionVenta,
      estadoPago,
      montoCancelado: montoCanceladoFinal,
      descripcion: descripcion.trim(),
      items: itemsFactura,
      importe: importeNum
    };

    setGuardandoBorrador(true);
    try {
      const saved = await onGuardarBorrador({
        id: borradorEditandoId || undefined,
        payload: draftPayload
      });
      if (saved?.id) {
        setBorradorEditandoId(saved.id);
      }
      onToast?.('Borrador guardado. Podés retomarlo desde "Borradores y en cola".');
    } catch (err) {
      setErrorForm(err?.message || 'No se pudo guardar el borrador.');
    } finally {
      setGuardandoBorrador(false);
    }
  };

  // Plan B (solo ante error confirmado SIN CAE en Modo Automático): derivar el mismo borrador al Estudio
  const handleDerivarAEstudioPlanB = async () => {
    if (derivandoEstudio || enviando) return;
    const base = ultimoPayloadConfirmadoRef.current;
    if (!base) return;
    setDerivandoEstudio(true);
    setOverlayMsg('Enviando pedido al Estudio...');
    setErrorModal('');
    try {
      const requestIdDeriv = `${base.requestId || `REQ-${Date.now()}`}-EST`;
      const res = await onSolicitarFactura({
        ...base,
        requestId: requestIdDeriv,
        arcaDirectMode: false,
        forzarColaManual: true,
        forzarColaEstudio: true,
        modoFacturacion: 'MANUAL_WEB',
        estadoFiscal: 'FACTURA_PEDIDA',
        observaciones: `Derivada al Estudio desde App tras error en emisión automática${
          base.presupuestoOrigenNumero ? ` | Presupuesto ${base.presupuestoOrigenNumero}` : ''
        }`
      });
      if (!res) return;

      if (
        onFacturaEmitida &&
        (movimientosVinculadosIds.length > 0 || presupuestoOrigen?.id || mpPaymentIdsOrigen.length > 0)
      ) {
        onFacturaEmitida({
          movimientosIds: movimientosVinculadosIds,
          mpPaymentId: mpPaymentIdsOrigen[0] || '',
          mpPaymentIds: mpPaymentIdsOrigen,
          presupuestoOrigenId: presupuestoOrigen?.id || '',
          esPendienteEstudio: true,
          fila: res?.fila || null,
          solicitudRef: requestIdDeriv,
          numeroComprobante: 'Solicitada',
          puntoVenta: base.puntoVenta || puntoVentaActivo,
          cbteTipo: base.cbteTipo || 11,
          tipoComprobante: base.tipoComprobante || 'Factura C',
          fecha: base.fecha || fecha,
          importe: Number(base.importe) || importeNum,
          receptorNombre: base.receptorNombre || '',
          receptorDocumento: base.receptorDocumento || '',
          receptorDomicilio: base.receptorDomicilio || '',
          docTipo: base.docTipo,
          docNro: base.docNro,
          condicionIvaReceptorId: base.condicionIvaReceptorId,
          condicionIvaDescripcion: base.condicionIvaDescripcion || '',
          concepto: base.concepto || concepto,
          conceptoCodigo: base.conceptoCodigo,
          condicionVenta: base.condicionVenta || condicionVenta,
          descripcion: base.descripcion || '',
          unidadId: base.unidadId || unidadActiva?.id || '',
          unidadExplotacion: base.unidadExplotacion || unidadActiva?.nombreComercial || '',
          tipoUnidad: base.tipoUnidad || unidadActiva?.tipo || '',
          ventaId: res?.item?.id || '',
          cae: '',
          vtoCae: '',
          vtoCaeIso: ''
        });
      }

      guardarContactoEnAgendaLocal(
        base.receptorDocumento,
        base.receptorNombre,
        base.receptorDomicilio,
        base.condicionIvaReceptorId,
        base.condicionIvaDescripcion
      );

      const saldoDeriv =
        base.cbteTipo !== 13 && base.estadoPago !== 'Cobrada'
          ? Math.max(0, Math.round((Number(base.importe) - Number(base.montoCancelado || 0)) * 100) / 100)
          : 0;
      const resumenCobroDeriv =
        base.cbteTipo !== 13 && saldoDeriv > 0
          ? {
              estadoPago: base.estadoPago,
              montoTotal: Number(base.importe) || 0,
              montoCobrado: Math.max(0, Number(base.montoCancelado || 0)),
              medioPago: base.condicionVenta || base.medioCobro || '',
              saldoPendiente: saldoDeriv
            }
          : null;

      setModalConfirmacion(false);
      setSolicitudEstudioExito({
        tipoComprobante: base.tipoComprobante,
        receptorNombre: base.receptorNombre,
        importe: base.importe,
        fecha: base.fecha,
        resumenCobro: resumenCobroDeriv,
        mensaje:
          'Ya le enviamos tus datos a GR Estudio para que te hagan la factura. No perdiste nada de lo que cargaste.'
      });
      resetearFormularioFactura();
    } catch (err) {
      setErrorModal(
        err?.message || 'No pudimos enviar el pedido al Estudio en este momento. Tus datos siguen guardados.'
      );
    } finally {
      setDerivandoEstudio(false);
      setOverlayMsg('');
    }
  };

  return (
    <div className="space-y-4">
      <LoadingOverlay visible={Boolean(overlayMsg)} message={overlayMsg} />

      {/* Selector superior: Nueva Factura ARCA | Nuevo Presupuesto + Mi Marca y Diseño */}
      {!ocultarSelectorModo && (
      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-3.5 space-y-3">
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
          <button
            type="button"
            onClick={() => setModoSeccion('factura')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              modoSeccion === 'factura'
                ? 'bg-petroleo text-white shadow-sm'
                : 'text-slate-600 hover:text-petroleo'
            }`}
          >
            <Receipt className="w-4 h-4 shrink-0" />
            <span>Nueva Factura ARCA</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!permitePresupuestos) {
                onAbrirUpgradePlan?.({
                  motivo: `Los presupuestos personalizados con tu marca y logo están ${minPlanPresupuestos.label.toLowerCase()}.`,
                  recursoBloqueado: 'Presupuestos con marca'
                });
                return;
              }
              setModoSeccion('presupuesto');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              modoSeccion === 'presupuesto'
                ? 'bg-ladrillo text-white shadow-sm'
                : 'text-slate-600 hover:text-ladrillo'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Nuevo Presupuesto</span>
            {!permitePresupuestos && <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
          </button>
        </div>

        {planActivo && (
          <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
            <span className="font-bold text-slate-600">
              {planCfg.nombreVisible || planActivo.nombre || 'Plan Esencial'} · Facturas del mes:{' '}
              <strong className={limiteFacturasAlcanzado ? 'text-red-700' : 'text-petroleo'}>
                {facturasMesActual} / {limiteFacturasMes === null ? 'Ilimitadas' : limiteFacturasMes}
              </strong>
            </span>
            {limiteFacturasAlcanzado && onAbrirUpgradePlan && (
              <button
                type="button"
                onClick={() =>
                  onAbrirUpgradePlan({
                    motivo: `Alcanzaste el límite mensual de ${limiteFacturasMes} facturas de tu ${planCfg.nombreVisible || planActivo?.nombre || 'Plan Esencial'}.`,
                    recursoBloqueado: 'Límite mensual de facturas'
                  })
                }
                className="font-extrabold text-ladrillo underline shrink-0"
              >
                Ampliar cupo
              </button>
            )}
          </div>
        )}

        {modoSeccion === 'presupuesto' && (
          <button
            type="button"
            onClick={() => setModalDisenoAbierto(true)}
            className="w-full py-2.5 px-3.5 rounded-2xl bg-hueso/80 hover:bg-hueso border border-hueso-border text-petroleo font-extrabold text-xs flex items-center justify-between gap-2 transition"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Palette className="w-4 h-4 text-ladrillo shrink-0" />
              <span className="truncate">
                Mi Marca y Diseño ({disenoMarca.estilo} •{' '}
                {disenoMarca.logoDataUrl ? 'con logo' : 'sin logo'})
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <span
                className="w-4 h-4 rounded-full border border-black/15"
                style={{ backgroundColor: disenoMarca.colorPrincipal }}
              />
              <span className="text-[11px] underline">Personalizar</span>
            </span>
          </button>
        )}
      </section>
      )}

      {modoSeccion === 'presupuesto' ? (
        <ErrorBoundary
          compacto
          nombreModulo="Presupuestos"
          resetKey={`${cliente?.CUIT || 'cli'}-presupuesto`}
          onReset={() => setModoSeccion('presupuesto')}
          onVolverInicio={() => setModoSeccion('factura')}
        >
          <PresupuestosPanel
            cliente={cliente}
            sesionPin={sesionPin}
            diseno={leerDisenoEfectivoCliente(cliente?.CUIT, cliente, permiteDisenoFactura)}
            ventas={ventas}
            anulacionesMapa={anulacionesMapa}
            esModoAutomatico={esModoAutomatico}
            onAbrirDiseno={() => (onAbrirDiseno ? onAbrirDiseno() : setModalDisenoAbierto(true))}
            onConvertirAFactura={handleConvertirPresupuestoAFactura}
            onAprobarYAnotarVenta={onAprobarPresupuestoComoVenta}
            onLiberarFacturaPedida={onLiberarPresupuestoFacturaPedida}
            onIrANuevaFactura={onIrANuevaFactura}
            onToast={onToast}
          />
        </ErrorBoundary>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
          {/* Cabecera simplificada Hacer Factura C */}
          <section className="lg:col-span-7 bg-white dark:bg-night-card rounded-2xl shadow-sm border border-slate-200/80 dark:border-white/10 p-4 sm:p-5 space-y-4 transition-colors">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-black text-petroleo dark:text-hueso leading-tight">
                    {tipoComprobante === 'Nota de Crédito C'
                      ? 'Emitir Nota de Crédito C'
                      : 'Hacer Factura C'}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold border ${
                      esModoAutomatico
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-200'
                        : 'bg-hueso/80 dark:bg-amber-500/15 border-hueso-border dark:border-amber-400/30 text-petroleo dark:text-hueso'
                    }`}
                  >
                    {esModoAutomatico ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-700 dark:text-emerald-300 shrink-0" />
                    ) : (
                      <Clock className="w-3 h-3 text-ladrillo shrink-0" />
                    )}
                    {modalidadFacturacion.badgeTitulo}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {modalidadFacturacion.badgeSubtitulo}
                </p>
              </div>
              {tipoComprobante === 'Nota de Crédito C' ? (
                <button
                  type="button"
                  onClick={() => {
                    setTipoComprobante('Factura C');
                    setFacturaAsociada('');
                  }}
                  className="min-h-[40px] text-[11px] font-extrabold text-petroleo dark:text-hueso bg-petroleo-50 dark:bg-white/10 hover:bg-petroleo/10 border border-petroleo/20 dark:border-white/15 px-3 py-1.5 rounded-xl shrink-0 transition"
                >
                  Volver a Factura C
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => (onAbrirDiseno ? onAbrirDiseno() : setModalDisenoAbierto(true))}
                  className="min-h-[40px] inline-flex items-center gap-1.5 text-[11px] font-extrabold text-petroleo dark:text-hueso bg-hueso/80 dark:bg-night-elevated hover:bg-hueso border border-hueso-border dark:border-white/15 px-2.5 py-1.5 rounded-xl shrink-0 transition"
                >
                  <Palette className="w-3.5 h-3.5 text-ladrillo shrink-0" />
                  <span className="hidden sm:inline">Personalizar diseño</span>
                </button>
              )}
            </div>

            {errorPdf && (
              <div className="p-3.5 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span className="break-words">{errorPdf}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorPdf('')}
                  className="text-red-700 hover:text-red-950 shrink-0"
                  aria-label="Cerrar error de PDF"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {ultimaFacturaEmitida && (
              <div className="p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <CheckCircle2 className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-black text-emerald-950 dark:text-emerald-200 leading-tight">
                        {MENSAJE_EXITO_AUTOMATICO}
                      </p>
                      <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-100 tabular-nums">
                        {ultimaFacturaEmitida.venta.tipoComprobante} {ultimaFacturaEmitida.venta.numeroComprobante}
                      </p>
                      <p className="text-[11px] text-emerald-900 dark:text-emerald-100/90 font-semibold">
                        Receptor: <strong>{ultimaFacturaEmitida.venta.receptorNombre || 'Consumidor Final'}</strong>
                        {ultimaFacturaEmitida.venta.receptorDocumento
                          ? ` (${
                              String(ultimaFacturaEmitida.venta.receptorDocumento).replace(/\D/g, '').length === 11
                                ? `CUIT ${formatCUIT(ultimaFacturaEmitida.venta.receptorDocumento)}`
                                : `DNI ${ultimaFacturaEmitida.venta.receptorDocumento}`
                            })`
                          : ''}
                      </p>
                      <p className="text-[11px] text-emerald-900 dark:text-emerald-200/80 tabular-nums pt-0.5">
                        CAE: <strong className="font-mono">{ultimaFacturaEmitida.venta.cae}</strong>
                        {ultimaFacturaEmitida.venta.vtoCae
                          ? ` · Vto. ${formatFechaAR(ultimaFacturaEmitida.venta.vtoCae)}`
                          : ''}
                      </p>
                      <p className="text-base font-black text-petroleo dark:text-hueso tabular-nums pt-0.5">
                        {formatARS(ultimaFacturaEmitida.venta.importe)}
                      </p>
                      {ultimaFacturaEmitida.resumenCobro && (
                        <div className="mt-2 rounded-xl bg-white/90 dark:bg-night-card border border-emerald-300 dark:border-emerald-400/25 px-3 py-2 text-[11px] font-bold text-slate-800 dark:text-slate-100 space-y-1">
                          <p>
                            Factura: <strong className="tabular-nums">{formatARS(ultimaFacturaEmitida.resumenCobro.montoTotal)}</strong>
                            {' · '}Cobrado:{' '}
                            <strong className="text-emerald-700 dark:text-emerald-300 tabular-nums">
                              {formatARS(ultimaFacturaEmitida.resumenCobro.montoCobrado)}
                            </strong>
                            {ultimaFacturaEmitida.resumenCobro.medioPago
                              ? ` (${ultimaFacturaEmitida.resumenCobro.medioPago})`
                              : ''}
                            {' · '}Te deben:{' '}
                            <strong className="text-ladrillo tabular-nums">
                              {formatARS(ultimaFacturaEmitida.resumenCobro.saldoPendiente)}
                            </strong>
                          </p>
                          {onIrACobros && (
                            <button
                              type="button"
                              onClick={onIrACobros}
                              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-petroleo dark:text-hueso underline"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>Ver en Cobros</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUltimaFacturaEmitida(null)}
                    className="w-9 h-9 rounded-xl text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 flex items-center justify-center shrink-0"
                    aria-label="Cerrar aviso de factura emitida"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {(() => {
                  const vEmitida = ultimaFacturaEmitida.venta;
                  const esNcEmit = esNotaDeCreditoComprobante(vEmitida);
                  const estadoAnulEmit = obtenerEstadoAnulacionFactura(
                    vEmitida,
                    ventas,
                    anulacionesMapa
                  );
                  return (
                    <div className="pt-1 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleCompartirPdfVenta(
                              vEmitida,
                              ultimaFacturaEmitida.blob,
                              ultimaFacturaEmitida.filename
                            )
                          }
                          className="min-h-[46px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition"
                        >
                          <Share2 className="w-4 h-4 shrink-0" />
                          <span>Enviar factura por WhatsApp</span>
                        </button>
                        <ComprobanteActionMenu
                          comprobante={vEmitida}
                          esNotaCredito={esNcEmit}
                          estaAnulada={estadoAnulEmit.anulada}
                          anulacionPedida={estadoAnulEmit.anulacionPedida}
                          ncNumero={estadoAnulEmit.ncNumero}
                          puedeAnular={!esNcEmit && estadoAnulEmit.puedeAnular && Boolean(onAnularFactura)}
                          fullWidth
                          onVer={() =>
                            setVisorComprobante({ comprobante: vEmitida, estadoAnul: estadoAnulEmit })
                          }
                          onTicketTermico={() =>
                            setVisorComprobante({
                              comprobante: vEmitida,
                              estadoAnul: estadoAnulEmit,
                              formatoInicial: 'TICKET_80'
                            })
                          }
                          onDescargarPdf={() =>
                            descargarBlob(ultimaFacturaEmitida.blob, ultimaFacturaEmitida.filename)
                          }
                          onCompartirWhatsApp={() =>
                            handleCompartirPdfVenta(
                              vEmitida,
                              ultimaFacturaEmitida.blob,
                              ultimaFacturaEmitida.filename
                            )
                          }
                          onDuplicar={
                            !esNcEmit && onDuplicarFactura
                              ? () => onDuplicarFactura(vEmitida)
                              : undefined
                          }
                          onAnular={() => onAnularFactura?.(vEmitida)}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setVisorComprobante({
                              comprobante: vEmitida,
                              estadoAnul: estadoAnulEmit,
                              formatoInicial: 'TICKET_80'
                            })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#E36414] dark:text-[#FBF8CC] hover:underline py-1"
                        >
                          <Printer className="w-3.5 h-3.5 shrink-0" />
                          <span>Imprimir / PDF Ticket (58/80 mm)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setUltimaFacturaEmitida(null)}
                          className="text-xs font-extrabold text-petroleo dark:text-hueso hover:underline py-1"
                        >
                          Emitir otro comprobante
                        </button>
                        {estadoAnulEmit.anulada && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full border bg-red-100 text-red-900 border-red-200 tabular-nums">
                            Anulada{estadoAnulEmit.ncNumero ? ` · NC C ${estadoAnulEmit.ncNumero}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {movimientosVinculadosIds.length > 0 && (
              <div className="p-3 rounded-2xl bg-hueso/80 border border-hueso-border text-xs font-bold text-petroleo flex items-center justify-between gap-2">
                <span>
                  Agrupando <strong>{movimientosVinculadosIds.length}</strong>{' '}
                  {movimientosVinculadosIds.length === 1
                    ? 'venta de Caja Rápida'
                    : 'ventas de Caja Rápida'}
                  . Al emitir se marcarán como facturadas.
                </span>
                <button
                  type="button"
                  onClick={() => setMovimientosVinculadosIds([])}
                  className="text-[11px] font-extrabold underline shrink-0"
                >
                  Desvincular
                </button>
              </div>
            )}

            {avisoPresupuestoConvertido && (
              <div className="p-3 rounded-2xl bg-petroleo-50 border border-petroleo/25 text-xs font-bold text-petroleo space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span>{avisoPresupuestoConvertido}</span>
                  <button
                    type="button"
                    onClick={() => setAvisoPresupuestoConvertido('')}
                    className="text-petroleo/70 hover:text-petroleo shrink-0"
                    aria-label="Cerrar aviso"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {itemsFactura.length > 0 && (
                  <div className="bg-white rounded-xl p-2.5 border border-petroleo/15 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase text-slate-500">
                        Renglones preservados para la tabla PDF ({itemsFactura.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setItemsFactura([])}
                        className="text-[10px] font-bold text-slate-500 underline"
                      >
                        Usar renglón único
                      </button>
                    </div>
                    {itemsFactura.map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[11px] text-slate-700">
                        <span className="truncate pr-2">
                          {it.cantidad}x {it.descripcion}
                        </span>
                        <span className="font-bold shrink-0">
                          {formatARS(it.cantidad * it.precioUnitario)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

        {/* Atajos compactos en 1 fila: Repetir última + Dictar por voz */}
        {tipoComprobante === 'Factura C' && (
          <div className="space-y-2">
            <div
              className={`grid gap-2 items-start ${
                agendaData.ultimasFacturas.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {agendaData.ultimasFacturas.length > 0 && (
                <div className="flex items-stretch rounded-xl overflow-hidden bg-petroleo dark:bg-[#16222C] border border-petroleo dark:border-white/15 shadow-sm">
                  <button
                    type="button"
                    onClick={() => handleRepetirFactura(agendaData.ultimasFacturas[0])}
                    title={`Repetir ${agendaData.ultimasFacturas[0].razonSocial} (${formatARS(
                      agendaData.ultimasFacturas[0].importeTotal
                    )})`}
                    className="flex-1 min-w-0 min-h-[44px] py-2.5 px-3 bg-transparent hover:bg-white/10 text-white dark:text-[#F8FAFC] font-extrabold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.99]"
                  >
                    <Repeat className="w-3.5 h-3.5 shrink-0 text-hueso dark:text-[#5EEAD4]" />
                    <span className="truncate">Repetir última</span>
                  </button>
                  {agendaData.ultimasFacturas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setMostrarSelectorRecientes((p) => !p)}
                      aria-label="Elegir otra factura reciente"
                      className="min-w-[36px] px-2.5 bg-transparent hover:bg-white/10 text-white dark:text-[#F8FAFC] border-l border-white/20 text-[11px] font-black shrink-0 transition"
                    >
                      ▾
                    </button>
                  )}
                </div>
              )}

              {permiteDictadoVoz ? (
                <VoiceInputButton
                  compact
                  titulo="Dictar por voz"
                  onResultadoFinal={handleDictadoFactura}
                />
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onAbrirUpgradePlan?.({
                      motivo: `El dictado inteligente de facturas por voz está ${minPlanVoz.label.toLowerCase()}.`,
                      recursoBloqueado: 'Dictado por voz'
                    })
                  }
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">Dictar ({minPlanVoz.label})</span>
                </button>
              )}
            </div>

            {mostrarSelectorRecientes && agendaData.ultimasFacturas.length > 1 && (
              <select
                value={facturaRecienteSel}
                onChange={(e) => {
                  const idx = e.target.value;
                  setFacturaRecienteSel(idx);
                  if (idx !== '') {
                    handleRepetirFactura(agendaData.ultimasFacturas[Number(idx)]);
                    setMostrarSelectorRecientes(false);
                  }
                }}
                aria-label="Elegir otra factura reciente para repetir"
                className="w-full px-3 py-2 rounded-xl border border-petroleo/25 bg-slate-50 text-xs font-bold text-slate-700 focus:outline-none focus:border-petroleo"
              >
                <option value="">Elegir de tus últimas facturas...</option>
                {agendaData.ultimasFacturas.map((fac, idx) => (
                  <option key={fac.id || idx} value={String(idx)}>
                    {fac.razonSocial} · {formatARS(fac.importeTotal)}
                    {fac.fecha ? ` (${formatFechaAR(fac.fecha)})` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {avisoMpAgrupado && (
          <div className="p-3 rounded-2xl bg-[#FBF8CC] border-2 border-[#E36414]/45 text-xs font-bold text-[#0F4C5C] flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Receipt className="w-4 h-4 text-[#E36414] shrink-0 mt-0.5" />
              <span className="leading-snug">{avisoMpAgrupado}</span>
            </div>
            <button
              type="button"
              onClick={() => setAvisoMpAgrupado('')}
              className="text-[#0F4C5C]/70 hover:text-[#0F4C5C] shrink-0"
              aria-label="Cerrar aviso de cobros agrupados"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {avisoDuplicada && (
          <div className="p-3 rounded-2xl bg-[#FBF8CC]/80 border border-[#E36414]/40 text-xs font-bold text-[#0F4C5C] flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Copy className="w-4 h-4 text-[#E36414] shrink-0 mt-0.5" />
              <span>{avisoDuplicada}</span>
            </div>
            <button
              type="button"
              onClick={() => setAvisoDuplicada('')}
              className="text-[#0F4C5C]/70 hover:text-[#0F4C5C] shrink-0"
              aria-label="Cerrar aviso de factura duplicada"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {avisoEnColaArca && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 text-[#E36414] shrink-0 mt-0.5" />
              <span>{avisoEnColaArca}</span>
            </div>
            <button
              type="button"
              onClick={() => setAvisoEnColaArca('')}
              className="text-amber-800 hover:text-amber-950 shrink-0"
              aria-label="Cerrar aviso de cola ARCA"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {avisoVoz && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{avisoVoz}</span>
            </div>
            <button
              type="button"
              onClick={() => setAvisoVoz('')}
              className="text-emerald-700 hover:text-emerald-950 shrink-0"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Formulario guiado en tarjetas numeradas 1 → 2 → 3 */}
        <form onSubmit={validarYConfirmar} className="space-y-3.5">
          {tipoComprobante === 'Nota de Crédito C' && (
            <div className="p-3.5 rounded-2xl bg-ladrillo-50 dark:bg-ladrillo/15 border border-ladrillo/30 space-y-1.5">
              <label className="block text-xs font-extrabold text-ladrillo-dark dark:text-orange-200">
                Número de Factura C asociada *
              </label>
              <input
                type="text"
                required
                value={facturaAsociada}
                onChange={(e) => setFacturaAsociada(e.target.value)}
                placeholder="Ej: 0002-00000418"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-ladrillo/40 bg-white dark:bg-night-elevated text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:border-ladrillo"
              />
            </div>
          )}

          {/* Píldora de origen si proviene de un Presupuesto */}
          {presupuestoOrigen && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-petroleo-50 dark:bg-white/10 border border-petroleo/25 dark:border-white/15 text-xs font-extrabold text-petroleo dark:text-hueso">
              <FileSpreadsheet className="w-3.5 h-3.5 text-ladrillo shrink-0" />
              <span>
                Desde Presupuesto {presupuestoOrigen.numero || `#${presupuestoOrigen.id}`}
              </span>
              <button
                type="button"
                onClick={() => setPresupuestoOrigen(null)}
                className="text-petroleo/60 dark:text-hueso/70 hover:text-petroleo"
                aria-label="Desvincular presupuesto"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* PASO 1 — RECEPTOR */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-[#F8FAFC] dark:bg-night-elevated/70 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-petroleo dark:bg-[#176b80] text-white text-[11px] font-black tabular-nums flex items-center justify-center shrink-0">
                1
              </span>
              <div className="min-w-0">
                <span className="text-xs font-black text-petroleo dark:text-hueso block leading-tight">
                  Paso 1 · Receptor
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  ¿A quién le facturás?
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { val: 'Consumidor Final', label: 'Consumidor Final', sub: 'Sin datos en 1 toque' },
                { val: 'CUIT / DNI específico', label: 'Con CUIT o DNI', sub: 'Empresa o cliente' }
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => handleSeleccionarReceptorTipo(opt.val)}
                  className={`min-h-[48px] py-2.5 px-3 rounded-xl text-left border-2 transition ${
                    receptorTipo === opt.val
                      ? 'bg-white dark:bg-night-card border-petroleo dark:border-hueso text-petroleo dark:text-hueso shadow-sm'
                      : 'bg-white/60 dark:bg-night-card/40 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span className="block text-xs font-extrabold leading-tight">{opt.label}</span>
                  <span className="block text-[10px] font-semibold opacity-75 mt-0.5">{opt.sub}</span>
                </button>
              ))}
            </div>

            {receptorTipo === 'Consumidor Final' ? (
              <div className="space-y-2 pt-0.5">
                {!superaTopeCF && !receptorDocumento && !mostrarDniOpcionalCF && (
                  <button
                    type="button"
                    onClick={() => setMostrarDniOpcionalCF(true)}
                    className="text-[11px] font-bold text-petroleo dark:text-[#5EEAD4] hover:text-ladrillo dark:hover:text-[#FDBA74] underline text-left"
                  >
                    ¿Te pidió poner su DNI igual? Agregar DNI (opcional)
                  </button>
                )}

                {(superaTopeCF || receptorDocumento || mostrarDniOpcionalCF) && (
                  <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-amber-950">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p className="font-extrabold">
                          {superaTopeCF
                            ? MENSAJE_TOPE_CF_COTIDIANO
                            : 'Datos opcionales del comprador'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        required={superaTopeCF}
                        value={receptorDocumento}
                        onChange={(e) => {
                          const val = e.target.value;
                          const dig = val.replace(/\D/g, '');
                          setReceptorDocumento(val);
                          if (dig.length === 11) {
                            handleSeleccionarReceptorTipo('CUIT / DNI específico');
                          }
                          if (errorForm) setErrorForm('');
                        }}
                        placeholder={
                          superaTopeCF
                            ? 'DNI (7-8 díg.) obligatorio *'
                            : 'DNI (opcional)'
                        }
                        className={`w-full px-3 py-2.5 rounded-xl border-2 text-xs font-bold focus:outline-none ${
                          faltaDocTopeCF
                            ? 'border-amber-400 bg-white focus:border-amber-600'
                            : 'border-slate-200 bg-white focus:border-petroleo'
                        }`}
                      />
                      <input
                        type="text"
                        value={receptorNombre}
                        onChange={(e) => setReceptorNombre(e.target.value)}
                        placeholder="Nombre del comprador (opcional)"
                        className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-xs font-medium focus:outline-none focus:border-petroleo"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 pt-1 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-white/10 p-3">
                {clientesAgendaCombinados.length > 0 && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-extrabold text-petroleo flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-ladrillo" />
                      Elegir cliente de tu agenda ({clientesAgendaCombinados.length})
                    </label>
                    <select
                      value={clienteFrecuenteSel}
                      onChange={(e) => handleSeleccionarClienteFrecuente(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-petroleo"
                    >
                      <option value="">Elegir cliente de tu agenda...</option>
                      {clientesAgendaCombinados.map((cf, idx) => {
                        const docTxt = cf.cuit
                          ? formatCUIT(cf.cuit)
                          : cf.dni
                            ? `DNI ${cf.dni}`
                            : 'Consumidor Final';
                        return (
                          <option key={cf.id || idx} value={String(idx)}>
                            {cf.razonSocial} · {docTxt}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={receptorDocumento}
                      onChange={(e) => {
                        setReceptorDocumento(e.target.value);
                        if (errorForm) setErrorForm('');
                      }}
                      placeholder="CUIT (11 dígitos) o DNI *"
                      className="w-full px-3.5 py-2.5 pr-9 rounded-xl border-2 border-slate-200 bg-white text-sm font-bold focus:outline-none focus:border-petroleo"
                    />
                    {consultandoPadron && (
                      <Loader2 className="w-4 h-4 text-petroleo animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                    )}
                    {!consultandoPadron && docDigitosActual.length === 11 && (
                      <button
                        type="button"
                        onClick={() => {
                          ultimoCuitConsultadoRef.current = '';
                          setPadronRetryNonce((n) => n + 1);
                        }}
                        title="Volver a consultar Padrón ARCA"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-petroleo hover:bg-petroleo-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={receptorNombre}
                      onChange={(e) => setReceptorNombre(e.target.value)}
                      placeholder="Razón Social / Nombre"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-sm font-medium focus:outline-none focus:border-petroleo"
                    />
                  </div>
                </div>

                {/* Domicilio fiscal autocompletado o editable */}
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={receptorDomicilio}
                    onChange={(e) => setReceptorDomicilio(e.target.value)}
                    placeholder="Domicilio fiscal (se completa automáticamente al consultar CUIT)"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-petroleo"
                  />
                </div>

                {/* Estado de consulta Padrón ARCA */}
                {consultandoPadron && (
                  <div className="p-2.5 rounded-xl bg-petroleo-50 border border-petroleo/20 text-[11px] font-bold text-petroleo flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Buscando datos en ARCA...</span>
                  </div>
                )}

                {!consultandoPadron && estadoPadron && (
                  <div
                    className={`p-3 rounded-xl border text-[11px] font-bold flex items-start justify-between gap-2 ${
                      estadoPadron.origen === 'padron'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : estadoPadron.origen === 'invalido'
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {estadoPadron.origen === 'padron' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            estadoPadron.origen === 'invalido' ? 'text-red-600' : 'text-amber-600'
                          }`}
                        />
                      )}
                      {estadoPadron.origen === 'padron' ? (
                        <div className="space-y-0.5 leading-snug">
                          <p className="font-black text-emerald-950">{estadoPadron.razonSocial}</p>
                          <p className="text-[11px] font-bold text-emerald-800">
                            {estadoPadron.condicionLegible}
                          </p>
                          {estadoPadron.localidadProvincia && (
                            <p className="text-[10px] font-medium text-emerald-700">
                              {estadoPadron.localidadProvincia}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="leading-snug">{estadoPadron.mensaje}</span>
                      )}
                    </div>
                    {estadoPadron.origen === 'padron' && !mostrarFallbackCondicion && (
                      <button
                        type="button"
                        onClick={() => setMostrarFallbackCondicion(true)}
                        className="text-[10px] font-extrabold underline text-emerald-800 shrink-0"
                      >
                        Cambiar
                      </button>
                    )}
                  </div>
                )}

                {/* Condición frente al IVA del receptor (autocompletada o selector de respaldo sin códigos numéricos) */}
                {!consultandoPadron && (mostrarFallbackCondicion || condicionIvaDescripcion) && (
                  <div className="space-y-1">
                    <label className="block text-[11px] font-extrabold text-slate-700">
                      Condición frente al IVA del receptor *
                    </label>
                    {mostrarFallbackCondicion ? (
                      <select
                        value={condicionIvaReceptorId ? String(condicionIvaReceptorId) : ''}
                        onChange={(e) => handleSeleccionarCondicionFallback(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-petroleo"
                      >
                        <option value="">Seleccioná la condición frente al IVA...</option>
                        {OPCIONES_CONDICION_IVA_FALLBACK.map((opt) => (
                          <option key={opt.id} value={String(opt.id)}>
                            {opt.descripcion}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-extrabold text-petroleo flex items-center justify-between gap-2">
                        <span>{condicionIvaDescripcion}</span>
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                          Oficial ARCA
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PASO 2 — VENTA E IMPORTE */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-[#F8FAFC] dark:bg-night-elevated/70 p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-petroleo dark:bg-[#176b80] text-white text-[11px] font-black tabular-nums flex items-center justify-center shrink-0">
                2
              </span>
              <div className="min-w-0">
                <span className="text-xs font-black text-petroleo dark:text-hueso block leading-tight">
                  Paso 2 · Venta e importe
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Ingresá el monto y una descripción breve
                </span>
              </div>
            </div>

            {!forzarServiciosArca && (
              <div className="grid grid-cols-3 gap-1.5">
                {['Servicios', 'Productos', 'Productos y Servicios'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setConcepto(opt)}
                    className={`min-h-[40px] py-2 px-2 rounded-xl border text-[11px] font-extrabold transition leading-tight ${
                      concepto === opt
                        ? 'bg-petroleo dark:bg-[#176b80] text-white border-petroleo dark:border-[#176b80] shadow-sm'
                        : 'bg-white dark:bg-night-card text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {opt === 'Productos y Servicios' ? 'Mixto' : opt}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                Monto total de la venta *
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-petroleo dark:text-hueso font-black text-2xl">
                  $
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={importeStr}
                  onChange={(e) => setImporteStr(formatearImporteInputAR(e.target.value))}
                  placeholder="450.000"
                  className="w-full min-h-[56px] pl-10 pr-4 py-3.5 rounded-2xl border-2 border-slate-200 dark:border-white/15 bg-white dark:bg-night-card text-2xl font-black text-petroleo dark:text-hueso tabular-nums focus:outline-none focus:border-petroleo dark:focus:border-hueso"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                ¿Qué vendiste o qué servicio hiciste? *
              </label>
              <textarea
                rows={2}
                required
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder={
                  concepto === 'Productos'
                    ? `Ej: Venta de productos / mercadería${mesActualTexto ? ` — ${mesActualTexto}` : ''}`
                    : `Ej: Honorarios o servicios realizados${mesActualTexto ? ` — ${mesActualTexto}` : ''}`
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-night-card text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-petroleo resize-none"
              />
            </div>

          {/* 5. Datos automáticos en disposición vertical limpia */}
          <div className="bg-white dark:bg-[#16222C] px-3.5 py-3 rounded-xl border border-slate-200 dark:border-white/12 space-y-2.5">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="inline-flex items-start gap-2 font-semibold text-slate-700 dark:text-[#CBD5E1] min-w-0">
                <Calendar className="w-3.5 h-3.5 text-petroleo dark:text-[#5EEAD4] shrink-0 mt-0.5" />
                <span className="leading-snug tabular-nums">
                  <strong className="text-petroleo dark:text-[#F1F5F9]">{concepto}</strong> ·{' '}
                  {fecha === hoyIso ? `Hoy ${formatFechaAR(fecha)}` : formatFechaAR(fecha)}
                  {concepto !== 'Productos' ? ` · Período ${resumenPeriodoServicio}` : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setMostrarCambioDatosAuto((prev) => !prev)}
                className="self-start text-[11px] font-extrabold text-petroleo dark:text-[#5EEAD4] hover:text-ladrillo dark:hover:text-[#FDBA74] underline text-left pl-5"
              >
                {mostrarCambioDatosAuto ? 'Listo' : 'Cambiar fecha o tipo de venta (opcional)'}
              </button>
            </div>

            {mostrarCambioDatosAuto && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200/80">
                {!forzarServiciosArca && (
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      Tipo de venta
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {['Productos', 'Servicios', 'Productos y Servicios'].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setConcepto(opt)}
                          className={`py-2 px-1.5 rounded-xl border text-[11px] font-extrabold transition leading-tight ${
                            concepto === opt
                              ? 'bg-petroleo text-white border-petroleo'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {opt === 'Productos y Servicios' ? 'Mixto' : opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                    Fecha comprobante
                  </label>
                  <input
                    type="date"
                    required
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                  />
                </div>

                {concepto !== 'Productos' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                        Servicio Desde
                      </label>
                      <input
                        type="date"
                        required
                        value={fechaDesde}
                        onChange={(e) => setFechaDesde(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                        Servicio Hasta
                      </label>
                      <input
                        type="date"
                        required
                        value={fechaHasta}
                        onChange={(e) => setFechaHasta(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                        Vencimiento de pago
                      </label>
                      <input
                        type="date"
                        required
                        value={fechaVtoPago}
                        onChange={(e) => setFechaVtoPago(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 6. ¿Ya te pagaron? (incluye selector condicional de medio de pago / seña) */}
          {tipoComprobante === 'Factura C' ? (
            <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-white/12 p-3.5 space-y-3">
              <label className="text-xs font-extrabold text-slate-700 dark:text-[#F1F5F9] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-petroleo dark:text-[#5EEAD4]" />
                ¿Ya te pagaron?
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { value: 'Cobrada', label: 'Sí, el total' },
                  { value: 'Pendiente de Cobro', label: 'Todavía no' },
                  { value: 'Pago Parcial', label: 'Solo una seña / parte' }
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setEstadoPago(opt.value);
                      if (opt.value !== 'Pago Parcial') setMontoParcialStr('');
                      if (opt.value !== 'Pendiente de Cobro' && condicionVenta === 'Cuenta Corriente') {
                        setCondicionVenta('Transferencia / Mercado Pago');
                      }
                      if (errorForm) setErrorForm('');
                    }}
                    className={`min-h-[44px] py-2 px-1.5 rounded-xl text-[11px] font-extrabold border-2 transition leading-tight ${
                      estadoPago === opt.value
                        ? opt.value === 'Cobrada'
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-600 dark:border-emerald-400 text-emerald-800 dark:text-emerald-200'
                          : opt.value === 'Pendiente de Cobro'
                            ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-500 dark:border-amber-400 text-amber-900 dark:text-amber-200'
                            : 'bg-petroleo-50 dark:bg-[#E36414]/15 border-petroleo dark:border-[#E36414] text-petroleo dark:text-[#FDBA74]'
                        : 'bg-white dark:bg-[#16222C] border-slate-200 dark:border-white/12 text-slate-600 dark:text-[#E2E8F0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {estadoPago === 'Cobrada' && (
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    ¿Cómo te pagaron?
                  </label>
                  <select
                    value={condicionVenta}
                    onChange={(e) => setCondicionVenta(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-sm font-semibold focus:outline-none focus:border-petroleo"
                  >
                    {CONDICIONES_VENTA.map((cv) => (
                      <option key={cv} value={cv}>{cv}</option>
                    ))}
                  </select>
                </div>
              )}

              {estadoPago === 'Pago Parcial' && (
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-extrabold text-slate-600">
                      ¿Cuánto te adelantaron hoy? ($) *
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={montoParcialStr}
                      onChange={(e) => {
                        setMontoParcialStr(formatearImporteInputAR(e.target.value));
                        if (errorForm) setErrorForm('');
                      }}
                      placeholder={importeNum > 0 ? `Menor a ${formatearImporteInputAR(importeNum)}` : 'Ej: 150.000'}
                      className="w-full px-3 py-2.5 rounded-xl border-2 border-petroleo/30 bg-white text-sm font-black text-petroleo tabular-nums focus:outline-none focus:border-petroleo"
                    />
                    {importeNum > 0 && montoParcialNum >= 0 && montoParcialNum <= importeNum && (
                      <div
                        data-testid="resumen-sena-realtime"
                        className="rounded-xl bg-hueso/60 border border-hueso-border p-3 space-y-1.5 text-[11px]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            Total factura <span className="text-[10px] text-slate-500">(impacta en ARCA y Mis Topes)</span>
                          </span>
                          <strong className="font-black text-petroleo tabular-nums shrink-0">
                            {formatARS(importeNum)}
                          </strong>
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            Cobrado hoy (seña) <span className="text-[10px] text-slate-500">({condicionVenta})</span>
                          </span>
                          <strong className="font-extrabold text-emerald-700 tabular-nums shrink-0">
                            {formatARS(Math.min(importeNum, Math.max(0, montoParcialNum)))}
                          </strong>
                        </div>
                        <div className="flex items-start justify-between gap-2 border-t border-hueso-border/80 pt-1.5">
                          <span className="font-extrabold text-slate-800">
                            Saldo pendiente a cobrar <span className="text-[10px] font-semibold text-slate-500">(quedará en Ventas › Cobros)</span>
                          </span>
                          <strong className="font-black text-ladrillo tabular-nums shrink-0">
                            {formatARS(Math.max(0, importeNum - montoParcialNum))}
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      ¿Cómo te pagaron esa seña?
                    </label>
                    <select
                      value={condicionVenta}
                      onChange={(e) => setCondicionVenta(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-sm font-semibold focus:outline-none focus:border-petroleo"
                    >
                      {CONDICIONES_VENTA.map((cv) => (
                        <option key={cv} value={cv}>{cv}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {estadoPago === 'Pendiente de Cobro' && (
                <p className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Se anotará en "Te deben" para reclamarlo después.
                </p>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                Condición de venta original
              </label>
              <select
                value={condicionVenta}
                onChange={(e) => setCondicionVenta(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-petroleo"
              >
                {CONDICIONES_VENTA.map((cv) => (
                  <option key={cv} value={cv}>{cv}</option>
                ))}
              </select>
            </div>
          )}

          {!validacionPrecioUnitario.ok && (
            <div className="p-3 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>
                {validacionPrecioUnitario.mensaje} (Límite vigente: {formatARS(PRECIO_UNITARIO_MAXIMO_BIENES)})
              </span>
            </div>
          )}

          {errorForm && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorForm}</span>
            </div>
          )}

          </div>

          {/* PASO 3 — RESUMEN Y EMISIÓN */}
          <div className="rounded-2xl border-2 border-petroleo/15 dark:border-white/15 bg-white dark:bg-night-card p-3.5 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-ladrillo text-white text-[11px] font-black tabular-nums flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <span className="text-xs font-black text-petroleo dark:text-hueso block leading-tight">
                    Paso 3 · Resumen y emisión
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {cbteInfo.etiqueta} · {receptorTipo === 'Consumidor Final' ? 'Consumidor Final' : receptorNombre.trim() || 'Cliente'}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Total</span>
                <strong className="text-lg font-black text-petroleo dark:text-hueso tabular-nums">
                  {formatARS(importeNum)}
                </strong>
              </div>
            </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            {tipoComprobante === 'Factura C' && onGuardarBorrador && (
              <button
                type="button"
                disabled={guardandoBorrador || enviando}
                onClick={handleGuardarBorradorClick}
                className="sm:col-span-5 min-h-[48px] py-3 px-3 rounded-2xl bg-slate-50 dark:bg-night-elevated hover:bg-[#FBF8CC]/70 dark:hover:bg-white/10 disabled:opacity-50 text-[#0F4C5C] dark:text-hueso border border-[#0F4C5C]/25 dark:border-white/15 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>{guardandoBorrador ? 'Guardando...' : 'Guardar borrador'}</span>
              </button>
            )}
            <button
              type="submit"
              disabled={
                enviando ||
                consultandoPadron ||
                !validacionPrecioUnitario.ok ||
                !condicionIvaEfectivaId ||
                estadoPadron?.origen === 'invalido' ||
                (receptorTipo === 'CUIT / DNI específico' && !docDigitosActual)
              }
              className={`${
                tipoComprobante === 'Factura C' && onGuardarBorrador
                  ? 'sm:col-span-7'
                  : 'sm:col-span-12'
              } min-h-[48px] py-3.5 px-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-50 text-white font-extrabold text-sm shadow-md transition active:scale-[0.99]`}
            >
              {enviando
                ? 'Emitiendo comprobante...'
                : consultandoPadron
                  ? 'Buscando datos en ARCA...'
                  : !condicionIvaEfectivaId
                    ? 'Elegí la condición fiscal para seguir'
                    : modalidadFacturacion.ctaPrincipal}
            </button>
          </div>
          </div>

          {tipoComprobante !== 'Factura C' && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  setTipoComprobante('Factura C');
                  setFacturaAsociada('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-petroleo hover:underline py-1.5 px-3"
              >
                <span>Volver a Hacer Factura C</span>
              </button>
            </div>
          )}
        </form>
      </section>

      {/* COLUMNA DERECHA PC: VISTA PREVIA EN VIVO + ATAJOS + ÚLTIMAS 3 SOLICITUDES */}
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
        <section className="hidden lg:block bg-white dark:bg-night-card rounded-2xl shadow-sm border border-slate-200/80 dark:border-white/10 p-5 space-y-3 transition-colors">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-ladrillo block">
                Vista previa en vivo
              </span>
              <h3 className="text-sm font-black text-petroleo dark:text-hueso tabular-nums">
                {cbteInfo.etiqueta} · PV {String(puntoVentaActivo).padStart(4, '0')}
              </h3>
            </div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-white/10 px-2.5 py-1 rounded-full tabular-nums">
              {formatFechaAR(fecha)}
            </span>
          </div>

          <div className="bg-[#F8FAFC] dark:bg-night-elevated rounded-2xl border border-slate-200 dark:border-white/10 p-3.5 space-y-2 text-xs">
            <FilaResumen
              label="Receptor"
              valor={
                docDigitosActual
                  ? `${receptorNombre.trim() || 'Comprador'} (${
                      docDigitosActual.length === 11
                        ? `CUIT ${formatCUIT(docDigitosActual)}`
                        : `DNI ${docDigitosActual}`
                    })`
                  : receptorNombre.trim() || 'Consumidor Final'
              }
            />
            <FilaResumen label="Condición IVA" valor={condicionIvaEfectivaDesc || 'Consumidor Final'} />
            <FilaResumen
              label="Detalle"
              valor={descripcion.trim() || 'Completá qué vendiste o qué servicio hiciste'}
            />
            {cbteInfo.cbteTipo !== 13 && (
              <>
                <FilaResumen
                  label="Cobro"
                  valor={
                    estadoPago === 'Pendiente de Cobro'
                      ? 'Todavía no (Te deben)'
                      : estadoPago === 'Pago Parcial'
                        ? `Seña ${formatARS(montoCanceladoFinal)} · Pendiente ${formatARS(
                            Math.max(0, importeNum - montoCanceladoFinal)
                          )}`
                        : 'Sí, el total'
                  }
                />
                {estadoPago !== 'Pendiente de Cobro' && (
                  <FilaResumen label="Medio" valor={condicionVenta} />
                )}
              </>
            )}
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
              <span className="font-extrabold text-slate-700">Monto total</span>
              <span className="text-lg font-black text-petroleo tabular-nums">
                {formatARS(importeNum)}
              </span>
            </div>
          </div>

          {tipoComprobante === 'Factura C' && agendaData.ultimasFacturas.length > 0 && (
            <button
              type="button"
              onClick={() => handleRepetirFactura(agendaData.ultimasFacturas[0])}
              className="w-full py-2.5 px-3 rounded-xl bg-petroleo-50 hover:bg-petroleo/10 border border-petroleo/20 text-petroleo font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <Repeat className="w-3.5 h-3.5 text-ladrillo shrink-0" />
              <span className="truncate">
                Atajo: Repetir última ({agendaData.ultimasFacturas[0].razonSocial})
              </span>
            </button>
          )}
        </section>

      {/* 3. ÚLTIMAS 3 SOLICITUDES */}
      <section className="bg-white dark:bg-night-card rounded-2xl shadow-sm border border-slate-200/80 dark:border-white/10 p-4 sm:p-5 space-y-3 transition-colors">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-petroleo dark:text-hueso">Últimas 3 solicitudes</h3>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Estado en tiempo real</span>
        </div>

        {ultimas3.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 bg-slate-50 dark:bg-night-elevated rounded-2xl">
            Todavía no hay solicitudes de comprobantes registradas.
          </p>
        ) : (
          <div className="space-y-2.5">
            {ultimas3.map((v) => {
              const emitida = String(v.estado || '').toLowerCase().includes('emitida') || Boolean(v.cae);
              const esNc = esNotaDeCreditoComprobante(v);
              const estadoAnul = obtenerEstadoAnulacionFactura(v, ventas, anulacionesMapa);
              return (
                <div
                  key={v.id}
                  className={`p-3.5 rounded-2xl border space-y-2 ${
                    estadoAnul.anulada
                      ? 'bg-red-50/30 dark:bg-red-500/10 border-red-200 dark:border-red-500/30'
                      : estadoAnul.anulacionPedida
                        ? 'bg-amber-50/40 dark:bg-amber-500/10 border-amber-300 dark:border-amber-400/30'
                        : 'bg-[#F8FAFC] dark:bg-night-elevated border-slate-200/80 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-petroleo dark:text-hueso tabular-nums">
                      {v.tipoComprobante}{' '}
                      {v.numeroComprobante && !v.numeroComprobante.includes('Pendiente')
                        ? `• ${v.numeroComprobante}`
                        : ''}
                    </span>
                    {estadoAnul.anulada ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-200 border-red-200 dark:border-red-500/30 tabular-nums">
                        <AlertTriangle className="w-3 h-3" />
                        Anulada{estadoAnul.ncNumero ? ` · NC C ${estadoAnul.ncNumero}` : ''}
                      </span>
                    ) : estadoAnul.anulacionPedida ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border bg-amber-100 dark:bg-amber-500/20 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-400/30">
                        <Clock className="w-3 h-3" />
                        Anulación pedida
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                          emitida
                            ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-400/30'
                            : 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-400/30'
                        }`}
                      >
                        {emitida ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                        {emitida ? 'Emitida con CAE' : 'Solicitada'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                    {v.receptorNombre || v.receptorTipo} — {v.descripcion}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-0.5 tabular-nums">
                    <span className="truncate pr-2">
                      {formatFechaAR(v.fecha)}
                      {v.cae ? ` • CAE: ${v.cae}` : ''}
                      {extraerVtoCae(v) ? ` (Vto. ${formatFechaAR(extraerVtoCae(v))})` : ''}
                    </span>
                    <strong className="text-sm font-black text-slate-900 dark:text-white tabular-nums shrink-0">{formatARS(v.importe)}</strong>
                  </div>

                  {emitida && (
                    <div className="pt-1 flex items-center justify-start">
                      <ComprobanteActionMenu
                        comprobante={v}
                        esNotaCredito={esNc}
                        estaAnulada={estadoAnul.anulada}
                        anulacionPedida={estadoAnul.anulacionPedida}
                        ncNumero={estadoAnul.ncNumero}
                        puedeAnular={!esNc && estadoAnul.puedeAnular && Boolean(onAnularFactura)}
                        compact
                        onVer={() => setVisorComprobante({ comprobante: v, estadoAnul })}
                        onTicketTermico={() =>
                          setVisorComprobante({
                            comprobante: v,
                            estadoAnul,
                            formatoInicial: 'TICKET_80'
                          })
                        }
                        onDescargarPdf={() => handleVerDescargarPdfVenta(v)}
                        onCompartirWhatsApp={() => handleCompartirPdfVenta(v)}
                        onDuplicar={
                          !esNc && onDuplicarFactura
                            ? () => onDuplicarFactura(v)
                            : undefined
                        }
                        onAnular={() => onAnularFactura?.(v)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {onIrAHistorial && (
          <button
            type="button"
            onClick={onIrAHistorial}
            className="w-full py-2.5 px-3.5 rounded-2xl bg-[#F8FAFC] hover:bg-petroleo-50 border border-slate-200 text-petroleo font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Ver historial completo</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>
      </div>

      {/* MODAL CONFIRMACIÓN SEGURA */}
      {modalConfirmacion && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !enviando && !verificandoBio && setModalConfirmacion(false)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-hueso" />
                <h4 className="font-extrabold text-base">Confirmar solicitud</h4>
              </div>
              <button
                type="button"
                onClick={() => setModalConfirmacion(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* En modo MANUAL_WEB muestra el cartel amarillo de revisión del estudio; en AUTOMATICO_WS se oculta */}
              {!esModoAutomatico ? (
                <div className="rounded-2xl p-3 flex items-start gap-2.5 text-xs border bg-hueso/80 border-hueso-border text-petroleo">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-ladrillo" />
                  <p>
                    Por seguridad, el comprobante se envía como <strong>“Solicitada”</strong> para que el estudio verifique los datos antes de emitir en ARCA.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl p-3 flex items-start gap-2.5 text-xs border bg-petroleo-50 border-petroleo/25 text-petroleo">
                  <Fingerprint className="w-4 h-4 shrink-0 mt-0.5 text-ladrillo" />
                  <p>
                    <strong>Emisión automática ARCA con seguridad biométrica:</strong> al confirmar te pediremos tu{' '}
                    <strong>huella, rostro o PIN del celular</strong> antes de emitir la <strong>{tipoComprobante}</strong>.
                  </p>
                </div>
              )}

              {errorModal && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs font-bold space-y-2.5 ${
                    estadoErrorEnvio?.tipo === 'INCERTIDUMBRE_RED'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        estadoErrorEnvio?.tipo === 'INCERTIDUMBRE_RED'
                          ? 'text-amber-600'
                          : 'text-red-600'
                      }`}
                    />
                    <span className="leading-snug">{errorModal}</span>
                  </div>

                  {estadoErrorEnvio?.tipo === 'INCERTIDUMBRE_RED' && onIrAHistorial && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalConfirmacion(false);
                        setEstadoErrorEnvio(null);
                        onIrAHistorial();
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs"
                    >
                      Revisar mi historial antes de reintentar
                    </button>
                  )}

                  {estadoErrorEnvio?.tipo === 'ERROR_CONFIRMADO_SIN_EMISION' &&
                    estadoErrorEnvio.permitirDerivarEstudio && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={enviando || derivandoEstudio}
                          onClick={handleConfirmarEnvio}
                          className="py-2.5 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-petroleo font-extrabold text-xs"
                        >
                          Reintentar
                        </button>
                        <button
                          type="button"
                          disabled={enviando || derivandoEstudio}
                          onClick={handleDerivarAEstudioPlanB}
                          className="py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs"
                        >
                          {derivandoEstudio ? 'Enviando al Estudio...' : 'Pedírsela al Estudio'}
                        </button>
                      </div>
                    )}
                </div>
              )}

              <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
                <div className="pb-2 mb-1 border-b border-slate-200 text-[11px] font-black text-petroleo">
                  {etiquetaComprobanteAuto}
                </div>
                <FilaResumen label="Comprobante" valor={cbteInfo.etiqueta} destacado />
                {cbteInfo.cbteTipo === 13 && (
                  <FilaResumen label="Factura asociada" valor={facturaAsociada} />
                )}
                <FilaResumen label="Fecha" valor={formatFechaAR(fecha)} />
                <FilaResumen
                  label="Concepto"
                  valor={
                    concepto === 'Servicios'
                      ? `Servicios (${formatFechaAR(fechaDesde)} al ${formatFechaAR(fechaHasta)})`
                      : 'Productos'
                  }
                />
                <FilaResumen
                  label="Receptor"
                  valor={
                    docDigitosActual
                      ? `${receptorNombre.trim() || 'Consumidor Final'} (${
                          docDigitosActual.length === 11
                            ? `CUIT ${formatCUIT(docDigitosActual)}`
                            : `DNI ${docDigitosActual}`
                        })`
                      : receptorNombre.trim() || 'Consumidor Final (Sin identificar)'
                  }
                />
                <FilaResumen
                  label="Condición IVA"
                  valor={condicionIvaEfectivaDesc || 'Consumidor Final'}
                />
                {receptorDomicilio.trim() && (
                  <FilaResumen label="Domicilio" valor={receptorDomicilio.trim()} />
                )}
                <FilaResumen
                  label="Condición venta"
                  valor={
                    cbteInfo.cbteTipo !== 13 && estadoPago === 'Pendiente de Cobro'
                      ? 'Cuenta Corriente (Te deben)'
                      : condicionVenta
                  }
                />
                {cbteInfo.cbteTipo !== 13 && (
                  <FilaResumen
                    label="Estado de cobro"
                    valor={
                      estadoPago === 'Pago Parcial'
                        ? `Solo una seña / parte (${formatARS(montoCanceladoFinal)} cobrados · Pendiente ${formatARS(
                            Math.max(0, importeNum - montoCanceladoFinal)
                          )})`
                        : estadoPago === 'Pendiente de Cobro'
                          ? 'Todavía no (Te deben)'
                          : 'Sí, el total'
                    }
                  />
                )}
                <FilaResumen label="Descripción" valor={descripcion} />
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                  <span className="font-extrabold text-slate-700">Importe Total</span>
                  <span className="text-lg font-black text-petroleo">{formatARS(importeNum)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={enviando || verificandoBio || derivandoEstudio}
                  onClick={() => setModalConfirmacion(false)}
                  className="py-3.5 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold text-xs hover:bg-slate-50"
                >
                  {estadoErrorEnvio?.tipo === 'INCERTIDUMBRE_RED' ? 'Cerrar' : 'Editar datos'}
                </button>
                {estadoErrorEnvio?.tipo !== 'INCERTIDUMBRE_RED' && (
                  <button
                    type="button"
                    disabled={enviando || verificandoBio || derivandoEstudio}
                    onClick={handleConfirmarEnvio}
                    className="py-3.5 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-1.5"
                  >
                    {esModoAutomatico && <Fingerprint className="w-4 h-4 shrink-0" />}
                    <span>
                      {verificandoBio
                        ? 'Validando huella...'
                        : enviando
                          ? modalidadFacturacion.textoEnviando
                          : esModoAutomatico
                            ? 'Validar huella y emitir'
                            : 'Pedir factura al Estudio'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
        </div>
      )}

      {/* MODAL ÉXITO COLA_ESTUDIO (EMISIÓN ASISTIDA) */}
      {solicitudEstudioExito && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSolicitudEstudioExito(null)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-emerald-700 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-100" />
                <h4 className="font-extrabold text-base">{MENSAJE_EXITO_MANUAL}</h4>
              </div>
              <button
                type="button"
                onClick={() => setSolicitudEstudioExito(null)}
                className="p-1 rounded-lg hover:bg-white/15"
                aria-label="Cerrar confirmación"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-sm font-bold text-slate-800 leading-snug">
                Tu pedido de <strong>{solicitudEstudioExito.tipoComprobante}</strong> quedó registrado en <strong>Pendientes</strong>.
              </p>
              <p className="text-slate-600 leading-relaxed">
                {solicitudEstudioExito.mensaje ||
                  'Nuestro equipo generará el comprobante en ARCA y te avisaremos apenas el PDF emitido esté listo.'}
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
                <FilaResumen label="Receptor" valor={solicitudEstudioExito.receptorNombre} />
                <FilaResumen label="Fecha" valor={formatFechaAR(solicitudEstudioExito.fecha)} />
                <FilaResumen label="Importe" valor={formatARS(solicitudEstudioExito.importe)} destacado />
              </div>
              {solicitudEstudioExito.resumenCobro && (
                <div className="rounded-2xl bg-hueso/60 border border-hueso-border p-3 text-[11px] font-bold text-slate-800 space-y-1">
                  <p>
                    Factura: <strong className="tabular-nums">{formatARS(solicitudEstudioExito.resumenCobro.montoTotal)}</strong>
                    {' · '}Cobrado:{' '}
                    <strong className="text-emerald-700 tabular-nums">
                      {formatARS(solicitudEstudioExito.resumenCobro.montoCobrado)}
                    </strong>
                    {solicitudEstudioExito.resumenCobro.medioPago
                      ? ` (${solicitudEstudioExito.resumenCobro.medioPago})`
                      : ''}
                    {' · '}Te deben:{' '}
                    <strong className="text-ladrillo tabular-nums">
                      {formatARS(solicitudEstudioExito.resumenCobro.saldoPendiente)}
                    </strong>
                  </p>
                  <p className="text-[10px] font-semibold text-slate-600">
                    Ya quedó anotado en <strong>Ventas › Cobros</strong> para que puedas cobrar el saldo en 1 toque.
                  </p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                {solicitudEstudioExito.resumenCobro && onIrACobros ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSolicitudEstudioExito(null);
                      onIrACobros();
                    }}
                    className="py-3 rounded-2xl border-2 border-ladrillo/40 bg-hueso/60 text-petroleo font-extrabold text-xs hover:bg-hueso flex items-center justify-center gap-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5 text-ladrillo" />
                    <span>Ver en Cobros</span>
                  </button>
                ) : onIrAHistorial ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSolicitudEstudioExito(null);
                      onIrAHistorial();
                    }}
                    className="py-3 rounded-2xl border-2 border-slate-200 text-petroleo font-extrabold text-xs hover:bg-slate-50"
                  >
                    Ver historial
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setSolicitudEstudioExito(null)}
                  className="py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MI MARCA Y DISEÑO (disponible desde Facturas ARCA y Presupuestos) */}
      <MarcaDisenoModal
        key={`${cliente?.CUIT || 'cli'}-${modalDisenoAbierto}`}
        abierto={modalDisenoAbierto}
        cliente={cliente}
        disenoInicial={disenoMarca}
        permiteDisenoFactura={permiteDisenoFactura}
        minPlanDiseno={minPlanDiseno}
        onAbrirUpgradePlan={onAbrirUpgradePlan}
        onGuardar={handleGuardarDiseno}
        onCerrar={() => setModalDisenoAbierto(false)}
      />

      {/* MODAL VISTA PREVIA VISUAL IN-APP (nunca descarga al abrir) */}
      <ComprobantePreviewModal
        abierto={Boolean(visorComprobante)}
        cliente={cliente}
        permiteDisenoFactura={permiteDisenoFactura}
        isDemo={String(cliente?.CUIT || '').replace(/\D/g, '') === '20000000000'}
        formatoInicial={visorComprobante?.formatoInicial || null}
        comprobante={
          visorComprobante?.comprobante
            ? {
                ...visorComprobante.comprobante,
                _anulada: Boolean(visorComprobante.estadoAnul?.anulada),
                _anuladaNcNumero: visorComprobante.estadoAnul?.ncNumero || ''
              }
            : null
        }
        onDescargarPdf={() =>
          visorComprobante?.comprobante &&
          handleVerDescargarPdfVenta(visorComprobante.comprobante)
        }
        onCompartirWhatsApp={() =>
          visorComprobante?.comprobante &&
          handleCompartirPdfVenta(visorComprobante.comprobante)
        }
        onDuplicar={
          visorComprobante?.comprobante &&
          !esNotaDeCreditoComprobante(visorComprobante.comprobante) &&
          onDuplicarFactura
            ? () => {
                const target = visorComprobante.comprobante;
                setVisorComprobante(null);
                onDuplicarFactura(target);
              }
            : null
        }
        onAnular={
          visorComprobante?.comprobante &&
          !esNotaDeCreditoComprobante(visorComprobante.comprobante) &&
          visorComprobante.estadoAnul?.puedeAnular &&
          onAnularFactura
            ? () => {
                const target = visorComprobante.comprobante;
                setVisorComprobante(null);
                onAnularFactura(target);
              }
            : null
        }
        onCerrar={() => setVisorComprobante(null)}
      />
    </div>
  );
}

function FilaResumen({ label, valor, destacado = false }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-slate-500 font-semibold shrink-0">{label}:</span>
      <span className={`text-right ${destacado ? 'font-black text-petroleo' : 'font-bold text-slate-800'}`}>
        {valor}
      </span>
    </div>
  );
}
