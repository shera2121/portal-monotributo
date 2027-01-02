import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  ImagePlus,
  Landmark,
  Loader2,
  Lock,
  RefreshCw,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  UploadCloud,
  Wallet
} from 'lucide-react';
import { CASO_PRUEBA_DUPLICADO } from '../data/mockData.js';
import { detectarComprobanteDuplicado } from '../utils/antiDuplicate.js';
import {
  formatARS,
  formatFechaAR,
  formatearImporteInputAR,
  getHoyISO,
  parseImporteInputAR,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import { comprimirImagenParaOcr, formatBytes } from '../utils/imageCompressor.js';
import {
  CLASIFICACIONES_GASTOS_COMUNES,
  DEFAULT_JURISDICCION_IIBB,
  ENTIDADES_EXTRACTO_RAPIDAS,
  normalizarRespuestaOcr,
  obtenerClasificacionGastoPorUnidad,
  obtenerEtiquetaVisibleClasificacion,
  obtenerOpcionesMesExtracto
} from '../utils/ocrMapper.js';
import { normalizarClasificacionGastoFijo } from '../utils/gastosFijos.js';
import { consumirArchivoCompartido } from '../utils/shareTargetStore.js';
import { parsearDictadoComprobante } from '../utils/voiceParser.js';
import {
  findMinPlanForFeature,
  isFeatureEnabled,
  normalizeQuotaLimit,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';
import LoadingOverlay from './LoadingOverlay.jsx';
import VoiceInputButton from './VoiceInputButton.jsx';

const CLASIFICACIONES = CLASIFICACIONES_GASTOS_COMUNES;
const OCR_TIMEOUT_MS = 25000;

const PATRON_ARCHIVO_EXTRACTO =
  /\.csv$|extracto|resumen|movimientos|mercadopago|mercado.?pago|galicia|santander|macro|bbva/i;

export default function CargarComprobanteTab({
  cliente = null,
  planInfo = null,
  comprasGastos = [],
  unidades = [],
  unidadActiva = null,
  modoDemo = false,
  soloLecturaMora = false,
  sharedFileNonce = 0,
  gastoFijoPrecargado = null,
  onConsumirGastoFijoPrecargado,
  clasificacionInicial = null,
  onConsumirClasificacionInicial,
  onGastoFijoPagadoConBoleta,
  onAnalizarComprobante,
  onSubirComprobante,
  onIrAHistorial,
  onIrAMiMonotributoPago,
  onAbrirUpgradePlan,
  onToast
}) {
  const listaComprasSegura = Array.isArray(comprasGastos) ? comprasGastos : [];
  const planActivo = planInfo || cliente?.planInfo || null;
  const planCfg = resolvePlanConfig({ ...(planActivo || {}), planInfo: planActivo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo: planActivo });
  const permiteLecturaIa = isFeatureEnabled(planCfg, 'habilitaLecturaIaGastos', {
    esSesionDemo: modoDemo
  });
  const permiteDictadoVoz = isFeatureEnabled(planCfg, 'habilitaDictadoVoz', {
    esSesionDemo: modoDemo
  });
  const permiteSubidaExtractos = isFeatureEnabled(planCfg, 'habilitaSubidaExtractos', {
    esSesionDemo: modoDemo
  });
  const minPlanIa = findMinPlanForFeature(planesComparativa, 'habilitaLecturaIaGastos', planCfg);
  const minPlanVoz = findMinPlanForFeature(planesComparativa, 'habilitaDictadoVoz', planCfg);
  const minPlanExtractos = findMinPlanForFeature(planesComparativa, 'habilitaSubidaExtractos', planCfg);
  const limiteGastosMes = normalizeQuotaLimit(planCfg.maxGastosMes);
  const gastosMesActual = Number(planActivo?.usoMes?.gastosMes ?? planActivo?.usoActual?.gastosMes ?? 0);
  const limiteGastosAlcanzado =
    !modoDemo &&
    permiteLecturaIa &&
    limiteGastosMes !== null &&
    limiteGastosMes > 0 &&
    gastosMesActual >= Number(limiteGastosMes);
  const limiteExtractosMes = normalizeQuotaLimit(planCfg.maxExtractosMes);
  const extractosMesActual = Number(planActivo?.usoMes?.extractosMes ?? planActivo?.usoActual?.extractosMes ?? 0);
  const limiteExtractosAlcanzado =
    !modoDemo && limiteExtractosMes !== null && extractosMesActual >= Number(limiteExtractosMes);

  // 1. Refs
  const inputCamaraRef = useRef(null);
  const inputGaleriaRef = useRef(null);
  const camposEditadosRef = useRef(new Set());
  const ocrAbortRef = useRef(null);
  const ocrRequestIdRef = useRef(0);
  const observacionRef = useRef('');
  const procesarArchivoRef = useRef(null);

  // 2. States
  const [archivo, setArchivo] = useState(null);
  const [procesandoArchivo, setProcesandoArchivo] = useState(false);
  const [arrastrandoArchivo, setArrastrandoArchivo] = useState(false);
  const [recibidoPorShareTarget, setRecibidoPorShareTarget] = useState(false);

  const [clasificacion, setClasificacion] = useState(
    () =>
      clasificacionInicial?.clasificacion ||
      obtenerClasificacionGastoPorUnidad(unidadActiva, cliente)
  );
  const [unidadImputadaId, setUnidadImputadaId] = useState(
    () => unidadActiva?.id || 'U-1'
  );
  const [medioCobroGasto, setMedioCobroGasto] = useState('Transferencia / QR');

  const opcionesMesExtracto = useMemo(() => obtenerOpcionesMesExtracto(), []);
  const [entidadExtractoOtro, setEntidadExtractoOtro] = useState(false);

  const [fecha, setFecha] = useState(getHoyISO());
  const [periodoPago, setPeriodoPago] = useState(() => {
    const p = getHoyISO().split('-');
    return `${p[1]}/${p[0]}`;
  });
  const [importeStr, setImporteStr] = useState('');
  const [estadoPago, setEstadoPago] = useState('Pagado'); // 'Pagado' | 'Pendiente de Pago' | 'Pago Parcial'
  const [montoParcialStr, setMontoParcialStr] = useState('');
  const [proveedor, setProveedor] = useState('');
  const [cuitEmisor, setCuitEmisor] = useState('');
  const [numeroComprobante, setNumeroComprobante] = useState('');
  const [observacion, setObservacion] = useState('');

  // Campos fiscales detectados por IA
  const [tipoComprobante, setTipoComprobante] = useState('');
  const [tipoOperacion, setTipoOperacion] = useState(() =>
    clasificacionInicial?.clasificacion === 'Resumen Bancario / Mercado Pago'
      ? 'CONCILIACION'
      : ''
  );
  const [cae, setCae] = useState('');
  const [netoGravadoStr, setNetoGravadoStr] = useState('');
  const [iva21Str, setIva21Str] = useState('');
  const [iva105Str, setIva105Str] = useState('');
  const [otrosTributosStr, setOtrosTributosStr] = useState('');
  const [percepcionIIBBStr, setPercepcionIIBBStr] = useState('');
  const [jurisdiccionIIBB, setJurisdiccionIIBB] = useState(DEFAULT_JURISDICCION_IIBB);
  const [percepcionIVAStr, setPercepcionIVAStr] = useState('');
  const [retencionesDetectadas, setRetencionesDetectadas] = useState([]);
  const [mostrarDetallesIA, setMostrarDetallesIA] = useState(false);
  const [mostrarManualesOpcionales, setMostrarManualesOpcionales] = useState(false);

  // Estados de lectura IA, voz, conciliación y envío
  const [analizandoIA, setAnalizandoIA] = useState(false);
  const [datosFiscalesPrecargadosIA, setDatosFiscalesPrecargadosIA] = useState(false);
  const [avisoIA, setAvisoIA] = useState('');
  const [errorIA, setErrorIA] = useState('');
  const [ocrTelemetria, setOcrTelemetria] = useState(null);
  const [errorForm, setErrorForm] = useState('');
  const [avisoVoz, setAvisoVoz] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultadoConciliacion, setResultadoConciliacion] = useState(null);
  const [gastoFijoOrigen, setGastoFijoOrigen] = useState(null);

  // Estado del validador anti-duplicados
  const [alertaDuplicadoModal, setAlertaDuplicadoModal] = useState(null);
  const [confirmadoDistinto, setConfirmadoDistinto] = useState(false);

  observacionRef.current = observacion;

  // 3. Memos y derivados
  const unidadImputadaObj = useMemo(() => {
    if (unidadImputadaId === 'COMPARTIDO') return null;
    return (
      (Array.isArray(unidades) ? unidades : []).find((u) => u.id === unidadImputadaId) ||
      unidadActiva ||
      null
    );
  }, [unidadImputadaId, unidades, unidadActiva]);

  const importeNum = parseImporteInputAR(importeStr);
  const montoParcialNum = parseImporteInputAR(montoParcialStr);
  const percepcionIIBBNum = parseMontoSeguro(percepcionIIBBStr, 0);
  const percepcionIVANum = parseMontoSeguro(percepcionIVAStr, 0);
  const totalRetencionesNum = useMemo(
    () =>
      Math.round(
        (Array.isArray(retencionesDetectadas) ? retencionesDetectadas : []).reduce(
          (acc, r) => acc + parseMontoSeguro(r?.importe, 0),
          0
        ) * 100
      ) / 100,
    [retencionesDetectadas]
  );
  const tienePercepcionesORetenciones = Boolean(
    percepcionIIBBNum > 0 ||
      percepcionIVANum > 0 ||
      (retencionesDetectadas.length > 0 && totalRetencionesNum > 0)
  );
  const montoCanceladoFinal =
    estadoPago === 'Pagado'
      ? importeNum
      : estadoPago === 'Pendiente de Pago'
        ? 0
        : Math.round(montoParcialNum * 100) / 100;
  const esModoConciliacion =
    clasificacion === 'Resumen Bancario / Mercado Pago' ||
    String(tipoOperacion || '').toUpperCase() === 'CONCILIACION';
  const esPagoVep =
    !esModoConciliacion &&
    (clasificacion === 'Pago VEP / Monotributo' ||
      String(tipoOperacion || '').toUpperCase() === 'PAGO_VEP');
  const esPagoHonorarios =
    !esModoConciliacion &&
    (clasificacion === 'Pago Honorarios' ||
      String(tipoOperacion || '').toUpperCase() === 'PAGO_HONORARIOS');

  useEffect(() => {
    if (!clasificacionInicial?.clasificacion) return;
    setClasificacion(clasificacionInicial.clasificacion);
    if (clasificacionInicial.clasificacion === 'Pago VEP / Monotributo') {
      setTipoOperacion('PAGO_VEP');
      setProveedor('ARCA - Monotributo');
      if (!importeStr && Number(cliente?.Importe_Cuota) > 0) {
        setImporteStr(String(cliente.Importe_Cuota));
      }
    } else if (clasificacionInicial.clasificacion === 'Pago Honorarios') {
      setTipoOperacion('PAGO_HONORARIOS');
      setProveedor('GR Estudio');
      if (!importeStr && Number(cliente?.honorarioMensual ?? cliente?.Honorario_Mensual) > 0) {
        setImporteStr(String(cliente.honorarioMensual ?? cliente.Honorario_Mensual));
      }
    }
    onConsumirClasificacionInicial?.();
  }, [clasificacionInicial]); // eslint-disable-line react-hooks/exhaustive-deps

  // Detección EN TIEMPO REAL (no bloquea extractos bancarios/MP en Modo Conciliación)
  const chequeoTiempoReal = useMemo(() => {
    if (esModoConciliacion) {
      return { isDuplicate: false, regla: null, motivo: '', matchedReceipt: null };
    }
    return detectarComprobanteDuplicado(
      {
        archivoNombre: archivo?.nombre || '',
        archivoTamano: archivo?.tamanoOriginal || 0,
        fecha,
        importe: importeNum,
        proveedor,
        cuitEmisor,
        numeroComprobante
      },
      listaComprasSegura
    );
  }, [esModoConciliacion, archivo, fecha, importeNum, proveedor, cuitEmisor, numeroComprobante, listaComprasSegura]);

  const tieneDatosFiscalesIA = Boolean(
    tipoComprobante ||
      tipoOperacion ||
      cuitEmisor ||
      cae ||
      netoGravadoStr ||
      iva21Str ||
      iva105Str ||
      otrosTributosStr ||
      tienePercepcionesORetenciones
  );

  // 4. Callbacks y helpers
  const marcarCampoEditado = useCallback((campo) => {
    if (campo) camposEditadosRef.current.add(campo);
  }, []);

  const cancelarOcrEnCurso = useCallback(() => {
    ocrRequestIdRef.current += 1;
    if (ocrAbortRef.current) {
      try {
        ocrAbortRef.current.abort();
      } catch {
        // Ignorar
      }
      ocrAbortRef.current = null;
    }
    setAnalizandoIA(false);
  }, []);

  const limpiarFormulario = ({ mantenerResultadoConciliacion = false } = {}) => {
    cancelarOcrEnCurso();
    camposEditadosRef.current.clear();
    setArchivo(null);
    setGastoFijoOrigen(null);
    setClasificacion(obtenerClasificacionGastoPorUnidad(unidadActiva, cliente));
    setFecha(getHoyISO());
    setImporteStr('');
    setProveedor('');
    setCuitEmisor('');
    setNumeroComprobante('');
    setObservacion('');
    setMostrarManualesOpcionales(false);
    setTipoComprobante('');
    setTipoOperacion('');
    setEntidadExtractoOtro(false);
    setCae('');
    setNetoGravadoStr('');
    setIva21Str('');
    setIva105Str('');
    setOtrosTributosStr('');
    setPercepcionIIBBStr('');
    setJurisdiccionIIBB(DEFAULT_JURISDICCION_IIBB);
    setPercepcionIVAStr('');
    setRetencionesDetectadas([]);
    setMostrarDetallesIA(false);
    setDatosFiscalesPrecargadosIA(false);
    setEstadoPago('Pagado');
    setMontoParcialStr('');
    setRecibidoPorShareTarget(false);
    setAnalizandoIA(false);
    setAvisoIA('');
    setErrorIA('');
    setOcrTelemetria(null);
    setErrorForm('');
    setAvisoVoz('');
    setAlertaDuplicadoModal(null);
    setConfirmadoDistinto(false);
    if (!mantenerResultadoConciliacion) {
      setResultadoConciliacion(null);
    }
    if (inputCamaraRef.current) inputCamaraRef.current.value = '';
    if (inputGaleriaRef.current) inputGaleriaRef.current.value = '';
  };

  const aplicarDatosIA = useCallback((respuesta = null, { respetarEditados = true } = {}) => {
    const norm = normalizarRespuestaOcr(respuesta);
    if (!norm) return false;

    const puedeEscribir = (campo) =>
      !respetarEditados || !camposEditadosRef.current.has(campo);

    setConfirmadoDistinto(false);

    if (norm.esConciliacion) {
      if (puedeEscribir('clasificacion')) setClasificacion('Resumen Bancario / Mercado Pago');
      if (puedeEscribir('tipoOperacion')) setTipoOperacion('CONCILIACION');
      if (norm.proveedor && puedeEscribir('proveedor')) setProveedor(norm.proveedor);

      const partesObs = [];
      if (norm.periodo) partesObs.push(`Período ${norm.periodo}`);
      if (norm.cantidadMovimientos) {
        partesObs.push(`${norm.cantidadMovimientos} movimientos detectados`);
      }
      const obsAuto = norm.observacion || partesObs.join(' — ');
      if (obsAuto && puedeEscribir('observacion')) setObservacion(obsAuto);
      if (norm.fecha && puedeEscribir('fecha')) setFecha(norm.fecha);
      if (norm.percepcionIIBB && puedeEscribir('percepcionIIBB')) {
        setPercepcionIIBBStr(norm.percepcionIIBB);
      }
      if (norm.jurisdiccionIIBB && puedeEscribir('jurisdiccionIIBB')) {
        setJurisdiccionIIBB(norm.jurisdiccionIIBB);
      }
      if (norm.percepcionIVA && puedeEscribir('percepcionIVA')) {
        setPercepcionIVAStr(norm.percepcionIVA);
      }
      if (
        Array.isArray(norm.retencionesDetectadas) &&
        norm.retencionesDetectadas.length > 0 &&
        puedeEscribir('retencionesDetectadas')
      ) {
        setRetencionesDetectadas(norm.retencionesDetectadas);
      }
      return true;
    }

    if (norm.clasificacion && puedeEscribir('clasificacion')) {
      setClasificacion(norm.clasificacion);
    }
    if (norm.fecha && puedeEscribir('fecha')) {
      setFecha(norm.fecha);
    }
    if (norm.importe && puedeEscribir('importe')) {
      setImporteStr(norm.importe);
    }
    if (norm.proveedor && puedeEscribir('proveedor')) {
      setProveedor(norm.proveedor);
    }
    if (norm.numeroComprobante && puedeEscribir('numeroComprobante')) {
      setNumeroComprobante(norm.numeroComprobante);
    }
    if (norm.observacion && puedeEscribir('observacion')) {
      setObservacion(norm.observacion);
    }

    let completoAlgunFiscal = false;
    if (norm.tipoComprobante && puedeEscribir('tipoComprobante')) {
      setTipoComprobante(norm.tipoComprobante);
      completoAlgunFiscal = true;
    }
    if (norm.tipoOperacion && puedeEscribir('tipoOperacion')) {
      setTipoOperacion(norm.tipoOperacion);
      completoAlgunFiscal = true;
    }
    if (norm.cuitEmisor && puedeEscribir('cuitEmisor')) {
      setCuitEmisor(norm.cuitEmisor);
      completoAlgunFiscal = true;
    }
    if (norm.cae && puedeEscribir('cae')) {
      setCae(norm.cae);
      completoAlgunFiscal = true;
    }
    if (norm.netoGravado && puedeEscribir('netoGravado')) {
      setNetoGravadoStr(norm.netoGravado);
      if (Number(norm.netoGravado) > 0) completoAlgunFiscal = true;
    }
    if (norm.iva21 && puedeEscribir('iva21')) {
      setIva21Str(norm.iva21);
      if (Number(norm.iva21) > 0) completoAlgunFiscal = true;
    }
    if (norm.iva105 && puedeEscribir('iva105')) {
      setIva105Str(norm.iva105);
      if (Number(norm.iva105) > 0) completoAlgunFiscal = true;
    }
    if (norm.otrosTributos && puedeEscribir('otrosTributos')) {
      setOtrosTributosStr(norm.otrosTributos);
      if (Number(norm.otrosTributos) > 0) completoAlgunFiscal = true;
    }
    if (norm.percepcionIIBB && puedeEscribir('percepcionIIBB')) {
      setPercepcionIIBBStr(norm.percepcionIIBB);
      if (Number(norm.percepcionIIBB) > 0) completoAlgunFiscal = true;
    }
    if (norm.jurisdiccionIIBB && puedeEscribir('jurisdiccionIIBB')) {
      setJurisdiccionIIBB(norm.jurisdiccionIIBB);
    }
    if (norm.percepcionIVA && puedeEscribir('percepcionIVA')) {
      setPercepcionIVAStr(norm.percepcionIVA);
      if (Number(norm.percepcionIVA) > 0) completoAlgunFiscal = true;
    }
    if (
      Array.isArray(norm.retencionesDetectadas) &&
      norm.retencionesDetectadas.length > 0 &&
      puedeEscribir('retencionesDetectadas')
    ) {
      setRetencionesDetectadas(norm.retencionesDetectadas);
      completoAlgunFiscal = true;
    }

    if (completoAlgunFiscal || norm.tieneDatosFiscales || norm.tienePercepcionesORetenciones) {
      setDatosFiscalesPrecargadosIA(true);
      setMostrarDetallesIA(true);
    }

    return true;
  }, []);

  const ejecutarLecturaIA = useCallback(
    async (archivoObj, { respetarEditados = true } = {}) => {
      if (!permiteLecturaIa) {
        setAvisoIA(
          `Carga manual activa: la lectura automática con IA está ${minPlanIa.label.toLowerCase()}. Completá los datos y tocá Enviar.`
        );
        return;
      }
      if (!onAnalizarComprobante || !archivoObj?.base64) return;

      cancelarOcrEnCurso();
      const requestId = ocrRequestIdRef.current;
      const controller = new AbortController();
      ocrAbortRef.current = controller;

      let timeoutTimer = null;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutTimer = setTimeout(() => {
          try {
            controller.abort();
          } catch {
            // Ignorar
          }
          const err = new Error('La lectura IA excedió los 25 segundos.');
          err.code = 'OCR_TIMEOUT';
          reject(err);
        }, OCR_TIMEOUT_MS);
      });

      setAnalizandoIA(true);
      setAvisoIA('');
      setErrorIA('');
      setOcrTelemetria(null);
      const tOcrInicio = Date.now();

      try {
        const res = await Promise.race([
          onAnalizarComprobante({
            archivoBase64: archivoObj.base64,
            archivoTipo: archivoObj.tipo || 'image/jpeg',
            archivoNombre: archivoObj.nombre || 'comprobante.jpg',
            observacion: String(observacionRef.current || '').trim(),
            isDemo: Boolean(modoDemo),
            timeoutMs: OCR_TIMEOUT_MS,
            signal: controller.signal
          }),
          timeoutPromise
        ]);

        if (requestId !== ocrRequestIdRef.current) return;

        const duracionOcrMs =
          Number(res?.ocrDuracionMs) > 0
            ? Number(res.ocrDuracionMs)
            : Math.max(0, Date.now() - tOcrInicio);
        setOcrTelemetria({
          via:
            res?.viaOcr ||
            (res?.fastAnalyze ? 'Vercel' : res?.fallbackAppsScript ? 'Apps Script' : res?.demo ? 'Demo' : 'OCR'),
          duracionMs: duracionOcrMs,
          fallbackReason: String(res?.fastAnalyzeFallbackReason || '').trim(),
          modeloUsado: String(res?.modeloUsado || '').trim()
        });

        if (res?.ok === false) {
          const detalleError = String(res?.error || res?.mensaje || res?.detalle || '').trim();
          setErrorIA(
            detalleError
              ? `No se pudo leer con IA: ${detalleError}. Igual podés enviar solo con la foto o completar manualmente.`
              : 'No se pudieron detectar datos automáticamente. Podés enviar igual solo con la foto o completar manualmente.'
          );
          return;
        }

        const datosNormalizadosAplicados = aplicarDatosIA(res, { respetarEditados });
        if (datosNormalizadosAplicados) {
          setAvisoIA(
            res?.demo && res?.mensaje
              ? res.mensaje
              : '✨ Datos leídos con IA — revisá y tocá Enviar'
          );
        } else {
          const detalleVacio = String(res?.error || res?.mensaje || '').trim();
          setErrorIA(
            detalleVacio
              ? `Lectura IA sin datos: ${detalleVacio}. Podés enviar igual solo con la foto o completar manualmente.`
              : 'No se pudieron detectar datos automáticamente. Podés enviar igual solo con la foto o completar manualmente.'
          );
        }
      } catch (err) {
        if (requestId !== ocrRequestIdRef.current) return;
        if (err?.name === 'AbortError' && err?.code !== 'OCR_TIMEOUT') return;
        const fueTimeout = err?.code === 'OCR_TIMEOUT' || err?.name === 'TimeoutError';
        const detalleErr = String(err?.mensaje || err?.message || '').trim();
        setErrorIA(
          fueTimeout
            ? 'La lectura IA demoró más de 25 s. Podés enviar igual solo con la foto o completar los campos manualmente.'
            : detalleErr
              ? `No se pudo analizar con IA (${detalleErr}). Igual podés enviar el comprobante solo con la foto.`
              : 'No se pudo analizar con IA en este momento. Igual podés enviar el comprobante solo con la foto y el estudio lo procesa.'
        );
      } finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        if (requestId === ocrRequestIdRef.current) {
          ocrAbortRef.current = null;
          setAnalizandoIA(false);
        }
      }
    },
    [onAnalizarComprobante, permiteLecturaIa, modoDemo, cancelarOcrEnCurso, aplicarDatosIA]
  );

  // Handler unificado (input archivo + Web Share Target) declarado con useCallback antes del useEffect
  const procesarArchivoSeleccionado = useCallback(
    async (file) => {
      if (!file) return;
      cancelarOcrEnCurso();
      camposEditadosRef.current.clear();
      setDatosFiscalesPrecargadosIA(false);
      setRetencionesDetectadas([]);
      setErrorForm('');
      setAvisoIA('');
      setErrorIA('');
      setResultadoConciliacion(null);
      setConfirmadoDistinto(false);
      setProcesandoArchivo(true);
      try {
        // Compresión rápida en cliente (máx. 1024px lado mayor, JPEG 0.70; PDF intacto)
        const proc = await comprimirImagenParaOcr(file);
        setArchivo(proc);

        // Autodetectar extractos bancarios o Mercado Pago por nombre o extensión .csv
        if (proc.esCsv || PATRON_ARCHIVO_EXTRACTO.test(proc.nombre || '')) {
          setClasificacion('Resumen Bancario / Mercado Pago');
          setTipoOperacion('CONCILIACION');
        }

        if (proc.comprimido) {
          onToast?.(
            `Foto optimizada para lectura rápida (${formatBytes(proc.tamanoOriginal)} → ${formatBytes(proc.tamanoFinal)}).`
          );
        }
        setProcesandoArchivo(false);

        // Disparar analyzeReceipt automáticamente en segundo plano sin bloquear edición manual
        void ejecutarLecturaIA(proc, { respetarEditados: true });
      } catch (err) {
        setProcesandoArchivo(false);
        setErrorForm(err?.message || 'No se pudo cargar el archivo.');
      }
    },
    [cancelarOcrEnCurso, ejecutarLecturaIA, onToast]
  );

  const handleSeleccionarArchivo = async (e) => {
    const file = e?.target?.files?.[0];
    if (!file) return;
    await procesarArchivoSeleccionado(file);
  };

  const handleDragOverArchivo = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!procesandoArchivo && !enviando) {
      setArrastrandoArchivo(true);
    }
  };

  const handleDragLeaveArchivo = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setArrastrandoArchivo(false);
  };

  const handleDropArchivo = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setArrastrandoArchivo(false);
    if (procesandoArchivo || enviando) return;
    const file = e?.dataTransfer?.files?.[0];
    if (file) {
      await procesarArchivoSeleccionado(file);
    }
  };

  procesarArchivoRef.current = procesarArchivoSeleccionado;

  // 5. Effects (siempre declarados al final, después de states, memos y callbacks)
  useEffect(() => () => cancelarOcrEnCurso(), [cancelarOcrEnCurso]);

  useEffect(() => {
    if (unidadActiva?.id && unidadImputadaId !== 'COMPARTIDO') {
      setUnidadImputadaId(unidadActiva.id);
    }
  }, [unidadActiva?.id, unidadImputadaId]);

  useEffect(() => {
    if (!gastoFijoOrigen) {
      setClasificacion((prev) =>
        prev === 'Resumen Bancario / Mercado Pago'
          ? prev
          : obtenerClasificacionGastoPorUnidad(unidadActiva, cliente)
      );
    }
  }, [unidadActiva, cliente, gastoFijoOrigen]);

  useEffect(() => {
    if (!gastoFijoPrecargado?.gastoFijoOrigenId) return;
    camposEditadosRef.current.clear();
    camposEditadosRef.current.add('clasificacion');
    camposEditadosRef.current.add('observacion');
    camposEditadosRef.current.add('proveedor');
    camposEditadosRef.current.add('importe');

    const clasif = normalizarClasificacionGastoFijo(gastoFijoPrecargado.clasificacionGasto);
    setClasificacion(clasif);
    const montoRaw = parseMontoSeguro(gastoFijoPrecargado.monto, 0);
    setImporteStr(
      montoRaw > 0 ? formatearImporteInputAR(String(montoRaw).replace('.', ',')) : ''
    );
    const nom = String(gastoFijoPrecargado.nombre || '').trim();
    setProveedor(nom);
    setObservacion(nom ? `Gasto fijo mensual: ${nom}` : 'Gasto fijo mensual');
    setEstadoPago('Pagado');
    setMontoParcialStr('');
    setMostrarManualesOpcionales(true);
    setGastoFijoOrigen({
      id: gastoFijoPrecargado.gastoFijoOrigenId,
      nombre: nom || 'Gasto fijo'
    });
  }, [gastoFijoPrecargado?.nonce]);

  useEffect(() => {
    if (!clasificacionInicial?.clasificacion) return;
    camposEditadosRef.current.add('clasificacion');
    setClasificacion(clasificacionInicial.clasificacion);
    if (clasificacionInicial.clasificacion === 'Resumen Bancario / Mercado Pago') {
      camposEditadosRef.current.add('tipoOperacion');
      setTipoOperacion('CONCILIACION');
      setGastoFijoOrigen(null);
    }
    onConsumirClasificacionInicial?.();
  }, [clasificacionInicial?.nonce]);

  useEffect(() => {
    if (!alertaDuplicadoModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setAlertaDuplicadoModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [alertaDuplicadoModal]);

  // Consumir archivo compartido desde WhatsApp / Android (Web Share Target API)
  useEffect(() => {
    let cancelado = false;
    consumirArchivoCompartido()
      .then((res) => {
        if (cancelado || !res?.file) return;
        setRecibidoPorShareTarget(true);
        if (res.textoCompartido) {
          setObservacion((prev) => prev || String(res.textoCompartido).slice(0, 240));
        }
        onToast?.('Comprobante recibido desde WhatsApp. Elegí Pagado o Pendiente de Pago y envialo.');
        procesarArchivoRef.current?.(res.file);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [sharedFileNonce, onToast]);

  const handleDictadoComprobante = (transcript) => {
    const parsed = parsearDictadoComprobante(transcript);
    setErrorForm('');
    setConfirmadoDistinto(false);

    if (parsed.clasificacion) {
      marcarCampoEditado('clasificacion');
      setClasificacion(parsed.clasificacion);
    }
    if (parsed.fecha) {
      marcarCampoEditado('fecha');
      setFecha(parsed.fecha);
    }
    if (parsed.importe) {
      marcarCampoEditado('importe');
      setImporteStr(String(parsed.importe));
    }
    if (parsed.proveedor) {
      marcarCampoEditado('proveedor');
      setProveedor(parsed.proveedor);
    }
    if (parsed.numeroComprobante) {
      marcarCampoEditado('numeroComprobante');
      setNumeroComprobante(parsed.numeroComprobante);
    }
    if (parsed.observacion) {
      marcarCampoEditado('observacion');
      setObservacion(parsed.observacion);
    }

    const resumenCampos =
      parsed.camposDetectados.length > 0 ? ` (${parsed.camposDetectados.join(', ')})` : '';
    setAvisoVoz(`Datos del comprobante completados por voz, revisá y confirmá${resumenCampos}.`);
  };

  const cargarEjemploDuplicado = () => {
    setResultadoConciliacion(null);
    setTipoOperacion('');
    setClasificacion('Gasto operativo');
    setFecha(CASO_PRUEBA_DUPLICADO.fecha);
    setImporteStr(String(CASO_PRUEBA_DUPLICADO.importe));
    setProveedor(CASO_PRUEBA_DUPLICADO.proveedor);
    setNumeroComprobante(CASO_PRUEBA_DUPLICADO.numeroComprobante);
    setObservacion('Prueba de detector anti-duplicados');
    setArchivo({
      nombre: CASO_PRUEBA_DUPLICADO.archivoNombre,
      tipo: 'application/pdf',
      tamanoOriginal: 184320,
      tamanoFinal: 184320,
      comprimido: false,
      esPdf: true,
      esCsv: false,
      previewUrl: '',
      base64: ''
    });
    setConfirmadoDistinto(false);
    setErrorForm('');
  };

  const ejecutarEnvioReal = async (fueConfirmadoDistinto = false) => {
    cancelarOcrEnCurso();
    setEnviando(true);
    try {
      const esCompartido = unidadImputadaId === 'COMPARTIDO';
      const unidadExplotacionFinal = esCompartido
        ? 'Compartido'
        : unidadImputadaObj?.nombreComercial || '';
      const tipoUnidadFinal = esCompartido
        ? 'COMPARTIDO'
        : unidadImputadaObj?.tipo || (clasificacion === 'Compra / Proveedor' ? 'COMERCIO' : 'SERVICIOS');
      const categoriaGastoFinal =
        clasificacion === 'Compra / Proveedor'
          ? 'Compra de mercadería'
          : clasificacion === 'Gasto operativo'
            ? 'Gastos operativos'
            : clasificacion === 'Gasto personal'
              ? 'Gasto personal'
              : clasificacion === 'Bien de uso'
                ? 'Bien de uso'
                : clasificacion || 'Gastos operativos';

      const res = await onSubirComprobante({
        clasificacion: clasificacion || '',
        categoriaGasto: categoriaGastoFinal,
        unidadId: esCompartido ? 'COMPARTIDO' : unidadImputadaObj?.id || 'U-1',
        unidadExplotacion: unidadExplotacionFinal,
        tipoUnidad: tipoUnidadFinal,
        medioCobro:
          estadoPago === 'Pendiente de Pago' ? 'Cuenta Corriente' : medioCobroGasto,
        estadoFiscal: 'COMPROBANTE_GASTO',
        tipoComprobante: tipoComprobante.trim(),
        tipoOperacion: esModoConciliacion
          ? 'CONCILIACION'
          : esPagoVep
            ? 'PAGO_VEP'
            : esPagoHonorarios
              ? 'PAGO_HONORARIOS'
              : tipoOperacion.trim(),
        fecha: fecha || '',
        ...(esPagoVep || esPagoHonorarios
          ? { periodoPago: periodoPago.trim(), periodo: periodoPago.trim() }
          : {}),
        importe: esModoConciliacion ? (importeStr ? importeNum : 0) : importeStr ? importeNum : 0,
        proveedor: proveedor.trim(),
        entidad: esModoConciliacion ? proveedor.trim() : '',
        cuitEmisor: cuitEmisor.trim(),
        numeroComprobante: numeroComprobante.trim(),
        cae: cae.trim(),
        netoGravado: netoGravadoStr ? parseMontoSeguro(netoGravadoStr, 0) : 0,
        iva21: iva21Str ? parseMontoSeguro(iva21Str, 0) : 0,
        iva105: iva105Str ? parseMontoSeguro(iva105Str, 0) : 0,
        otrosTributos: otrosTributosStr ? parseMontoSeguro(otrosTributosStr, 0) : 0,
        percepcionIIBB: percepcionIIBBNum,
        percepcionIVA: percepcionIVANum,
        jurisdiccionIIBB: String(jurisdiccionIIBB || DEFAULT_JURISDICCION_IIBB).trim() || DEFAULT_JURISDICCION_IIBB,
        retencionesDetectadas: Array.isArray(retencionesDetectadas) ? retencionesDetectadas : [],
        isDemo: Boolean(modoDemo),
        observacion: observacion.trim(),
        estadoPago: esModoConciliacion ? 'Pagado' : estadoPago,
        montoCancelado: esModoConciliacion ? 0 : montoCanceladoFinal,
        archivoNombre: archivo?.nombre || 'sin-adjunto.jpg',
        archivoTipo: archivo?.tipo || 'image/jpeg',
        archivoTamano: archivo?.tamanoOriginal || 0,
        archivoTamanoComprimido: archivo?.tamanoFinal || 0,
        archivoBase64: archivo?.base64 || '',
        archivoPreview: archivo?.previewUrl || '',
        origenGasto:
          !esModoConciliacion && (!permiteLecturaIa || !archivo?.base64)
            ? 'MANUAL'
            : esModoConciliacion
              ? 'EXTRACTO'
              : 'OCR',
        consumeOcr: Boolean(permiteLecturaIa && archivo?.base64 && !esModoConciliacion),
        confirmadoDistinto: fueConfirmadoDistinto,
        _ocrTelemetria: ocrTelemetria
      });

      if (res?.errorCode === 'LIMITE_PLAN_ALCANZADO') {
        onAbrirUpgradePlan?.({
          motivo:
            res?.mensaje ||
            `Alcanzaste el límite mensual de carga de gastos de tu ${planActivo?.nombre || 'plan actual'}.`,
          recursoBloqueado: 'Límite mensual de gastos'
        });
        return;
      }

      if (gastoFijoOrigen?.id) {
        onGastoFijoPagadoConBoleta?.(gastoFijoOrigen.id, fecha || getHoyISO());
        setGastoFijoOrigen(null);
        onConsumirGastoFijoPrecargado?.();
      }

      if (res?.resumenConciliacion) {
        setResultadoConciliacion(res.resumenConciliacion);
        limpiarFormulario({ mantenerResultadoConciliacion: true });
      } else {
        limpiarFormulario();
      }
    } catch (err) {
      if (err?.errorCode === 'LIMITE_PLAN_ALCANZADO' || /LIMITE_PLAN_ALCANZADO/i.test(String(err?.message || ''))) {
        onAbrirUpgradePlan?.({
          motivo:
            err?.mensaje ||
            err?.message ||
            `Alcanzaste el límite mensual de carga de gastos de tu ${planActivo?.nombre || 'plan actual'}.`,
          recursoBloqueado: 'Límite mensual de gastos'
        });
      }
      // El toast de error ya lo muestra App.jsx
    } finally {
      setEnviando(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorForm('');

    if (esModoConciliacion && !permiteSubidaExtractos) {
      onAbrirUpgradePlan?.({
        motivo: `La subida de extractos Banco / MP está ${minPlanExtractos.label.toLowerCase()}.`,
        recursoBloqueado: 'Subida de extractos Banco / MP'
      });
      return;
    }

    if (esModoConciliacion && limiteExtractosAlcanzado) {
      onAbrirUpgradePlan?.({
        motivo:
          limiteExtractosMes === 0
            ? `La subida de extractos Banco / MP no está incluida en tu ${planCfg.nombreVisible || 'Plan Esencial'}.`
            : `Alcanzaste el límite mensual de ${limiteExtractosMes} extractos Banco / MP de tu ${planCfg.nombreVisible || 'plan actual'}.`,
        recursoBloqueado: 'Límite mensual de extractos'
      });
      return;
    }

    if (limiteGastosAlcanzado && !esModoConciliacion && archivo?.base64) {
      onAbrirUpgradePlan?.({
        motivo: `Alcanzaste el límite mensual de ${limiteGastosMes} gastos OCR de tu ${planCfg.nombreVisible || planActivo?.nombre || 'plan actual'}. Podés seguir registrando gastos manuales sin OCR o mejorar tu plan.`,
        recursoBloqueado: 'Límite mensual de gastos OCR'
      });
      return;
    }

    // En Plan Esencial (!permiteLecturaIa) y sin modo conciliación/pago, se permite carga manual
    // directa sin adjuntar foto si el usuario completó proveedor e importe > 0.
    const esCargaManualSinAdjunto =
      !esModoConciliacion && !esPagoVep && !esPagoHonorarios && !permiteLecturaIa && !archivo;
    if (esCargaManualSinAdjunto) {
      if (!proveedor.trim() || !(importeNum > 0)) {
        setErrorForm('En carga manual sin foto, completá al menos Proveedor e Importe mayor a $ 0.');
        return;
      }
    } else if (!archivo) {
      setErrorForm('Sacá una foto o subí el PDF, CSV o imagen del comprobante antes de enviar.');
      return;
    }

    if (!esModoConciliacion && estadoPago === 'Pago Parcial') {
      if (!(montoParcialNum > 0)) {
        setErrorForm('Ingresá el monto pagado parcial mayor a $ 0.');
        return;
      }
      if (importeNum > 0 && montoParcialNum > importeNum) {
        setErrorForm(
          `El monto pagado parcial no puede superar el importe del comprobante (${formatARS(importeNum)}).`
        );
        return;
      }
    }

    // FRENO CRÍTICO ANTI-DUPLICADOS ANTES DE SUBIR (solo para tickets/facturas, no extractos)
    if (!esModoConciliacion && chequeoTiempoReal.isDuplicate && !confirmadoDistinto) {
      setAlertaDuplicadoModal(chequeoTiempoReal);
      return;
    }

    await ejecutarEnvioReal(confirmadoDistinto);
  };

  // Nunca mostrar overlay bloqueante durante la lectura IA en segundo plano
  const mensajeOverlayCarga = procesandoArchivo
    ? 'Optimizando imagen...'
    : enviando
      ? 'Enviando comprobante al Estudio...'
      : '';

  return (
    <div className="space-y-4">
      <LoadingOverlay visible={Boolean(mensajeOverlayCarga)} message={mensajeOverlayCarga} />
      {/* TARJETA DE RESULTADO DE CONCILIACIÓN (SI EL SERVIDOR DEVUELVE resumenConciliacion) */}
      {resultadoConciliacion && (
        <section className="bg-white rounded-3xl shadow-md border-2 border-emerald-400 overflow-hidden">
          <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5 text-hueso" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-hueso block">
                  Conciliación completada
                </span>
                <h3 className="text-base font-black leading-tight truncate">
                  {resultadoConciliacion.entidad || 'Extracto Bancario / Mercado Pago'}
                </h3>
              </div>
            </div>
            {resultadoConciliacion.periodo && (
              <span className="text-xs font-extrabold bg-white/15 px-2.5 py-1 rounded-xl shrink-0">
                {resultadoConciliacion.periodo}
              </span>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* Contadores de movimientos */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-3 text-center">
                <span className="text-[10px] font-extrabold uppercase text-slate-500 block">
                  Movimientos procesados
                </span>
                <strong className="text-2xl font-black text-petroleo tabular-nums">
                  {resultadoConciliacion.movimientosProcesados ?? 0}
                </strong>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-center">
                <span className="text-[10px] font-extrabold uppercase text-emerald-700 block">
                  Conciliados OK
                </span>
                <strong className="text-2xl font-black text-emerald-800 tabular-nums">
                  {resultadoConciliacion.conciliadosOk ?? 0}
                </strong>
              </div>
            </div>

            {/* Totales en pesos argentinos */}
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">Total Haber (Ingresos):</span>
                <strong className="font-black text-petroleo whitespace-nowrap tabular-nums">
                  {formatARS(resultadoConciliacion.totalHaber)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">Total Debe (Egresos):</span>
                <strong className="font-black text-slate-800 whitespace-nowrap tabular-nums">
                  {formatARS(resultadoConciliacion.totalDebe)}
                </strong>
              </div>
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700">Ingresos sin facturar:</span>
                  <strong
                    className={`font-black whitespace-nowrap tabular-nums ${
                      Number(resultadoConciliacion.ingresosSinFacturar) > 0
                        ? 'text-red-700 bg-red-100 px-2 py-0.5 rounded-lg'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatARS(resultadoConciliacion.ingresosSinFacturar)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700">Egresos sin comprobante:</span>
                  <strong
                    className={`font-black whitespace-nowrap tabular-nums ${
                      Number(resultadoConciliacion.egresosSinComprobante) > 0
                        ? 'text-amber-900 bg-amber-100 px-2 py-0.5 rounded-lg'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatARS(resultadoConciliacion.egresosSinComprobante)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setResultadoConciliacion(null)}
                className="py-3 px-3 rounded-2xl border-2 border-slate-200 hover:bg-slate-50 text-slate-700 font-extrabold text-xs transition"
              >
                Cargar otro archivo
              </button>
              {onIrAHistorial && (
                <button
                  type="button"
                  onClick={onIrAHistorial}
                  className="py-3 px-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm transition"
                >
                  Ver en Historial
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-black text-petroleo leading-tight">
                {esModoConciliacion
                  ? 'Subir Extracto Bancario / Mercado Pago'
                  : 'Cargar Comprobante'}
              </h2>
              {planActivo && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold border ${
                    limiteGastosAlcanzado
                      ? 'bg-red-100 text-red-800 border-red-200'
                      : 'bg-slate-100 text-petroleo border-slate-200'
                  }`}
                >
                  Gastos mes:{' '}
                  {limiteGastosMes !== null
                    ? `${gastosMesActual}/${limiteGastosMes}`
                    : `${gastosMesActual} (Ilimitado)`}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {esModoConciliacion
                ? 'Subí el resumen mensual en PDF o CSV desde tu homebanking o Mercado Pago'
                : 'Subí tickets, facturas o extractos bancarios/MP (.pdf, .csv o foto).'}
            </p>
          </div>

          {modoDemo && (
            <button
              type="button"
              onClick={cargarEjemploDuplicado}
              className="inline-flex items-center gap-1 text-[11px] font-extrabold bg-hueso hover:bg-hueso-border/70 text-petroleo border border-hueso-border px-2.5 py-1.5 rounded-xl shrink-0 transition"
              title="Completa los datos de EDESA para probar la alerta anti-duplicados"
            >
              <FlaskConical className="w-3.5 h-3.5 text-ladrillo" />
              <span>Probar duplicado</span>
            </button>
          )}
        </div>

        {/* CANDADO DIRECTO DESDE EL INICIO EN PLAN 1, EXTRACTO BLOQUEADO, CUPO 60 ALCANZADO O MORA SOLO LECTURA */}
        {(() => {
          const esPagoPermitido = esPagoVep || esPagoHonorarios;
          const bloqueadoMora = !modoDemo && soloLecturaMora && !esPagoPermitido;
          const soloCargaManualPlan =
            !modoDemo && !esModoConciliacion && !esPagoPermitido && (!permiteLecturaIa || limiteGastosMes === 0);
          const bloqueadoExtractoPlan =
            !modoDemo && esModoConciliacion && !permiteSubidaExtractos;
          const bloqueadoCupoGastos =
            !modoDemo &&
            !esModoConciliacion &&
            !esPagoPermitido &&
            permiteLecturaIa &&
            limiteGastosAlcanzado;

          if (bloqueadoMora) {
            return (
              <div
                data-testid="cargar-bloqueado-mora"
                className="rounded-3xl bg-red-50 border-2 border-red-300 p-5 space-y-3 text-center"
              >
                <div className="w-12 h-12 rounded-2xl bg-red-600 text-white mx-auto flex items-center justify-center shadow-sm">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-black text-red-950">
                    Cuenta en modo solo lectura (día 20)
                  </h3>
                  <p className="text-xs font-semibold text-red-900 leading-relaxed">
                    La carga de gastos OCR y extractos está pausada hasta regularizar los honorarios del mes. Podés informar tu comprobante de pago desde Mi Monotributo para reactivar tu cuenta.
                  </p>
                </div>
                {onIrAMiMonotributoPago && (
                  <button
                    type="button"
                    onClick={onIrAMiMonotributoPago}
                    className="w-full py-3 px-4 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-black text-xs transition"
                  >
                    Subir comprobante de pago en Mi Monotributo
                  </button>
                )}
              </div>
            );
          }

          if (bloqueadoExtractoPlan) {
            return (
              <div
                data-testid="cargar-bloqueado-extractos"
                className="rounded-3xl bg-amber-50/80 border-2 border-amber-300 p-5 space-y-3 text-center"
              >
                <div className="w-12 h-12 rounded-2xl bg-petroleo text-hueso mx-auto flex items-center justify-center shadow-sm">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-petroleo text-hueso">
                    Exclusivo {minPlanExtractos.nombreVisible}
                  </span>
                  <h3 className="text-sm font-black text-petroleo">
                    Extractos bancarios / Mercado Pago y SIRCUPA
                  </h3>
                  <p className="text-xs font-semibold text-slate-700 leading-relaxed">
                    La conciliación automática de extractos PDF/CSV y detección de retenciones SIRCREB/SIRCUPA está disponible en <strong>{minPlanExtractos.nombreVisible}</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onAbrirUpgradePlan?.({
                      motivo: `La conciliación de extractos bancarios y SIRCUPA es exclusiva de ${minPlanExtractos.nombreVisible}.`,
                      recursoBloqueado: 'Extractos bancarios / Mercado Pago'
                    })
                  }
                  className="w-full py-3 px-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs transition"
                >
                  Mejorar a {minPlanExtractos.nombreVisible}
                </button>
              </div>
            );
          }

          if (bloqueadoCupoGastos) {
            return (
              <div
                data-testid="cargar-bloqueado-cupo60"
                className="rounded-3xl bg-amber-50 border-2 border-amber-300 p-5 space-y-3 text-center"
              >
                <div className="w-12 h-12 rounded-2xl bg-amber-600 text-white mx-auto flex items-center justify-center shadow-sm">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950">
                    {gastosMesActual} / {limiteGastosMes} gastos OCR usados este mes
                  </span>
                  <h3 className="text-sm font-black text-amber-950">
                    Alcanzaste tu cupo mensual de {limiteGastosMes} gastos OCR
                  </h3>
                  <p className="text-xs font-semibold text-amber-900 leading-relaxed">
                    Tu <strong>{planCfg.nombreVisible}</strong> incluye hasta {limiteGastosMes} comprobantes de gastos con lectura IA por mes calendario. Pasate a <strong>Plan Integral</strong> para gastos y extractos ilimitados.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onAbrirUpgradePlan?.({
                      motivo: `Alcanzaste el cupo de ${limiteGastosMes} gastos OCR de este mes (${gastosMesActual}/${limiteGastosMes}). Plan Integral tiene cupo ilimitado.`,
                      recursoBloqueado: 'Cupo mensual de Gastos OCR'
                    })
                  }
                  className="w-full py-3 px-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-black text-xs transition"
                >
                  Mejorar a Plan Integral (ilimitado)
                </button>
              </div>
            );
          }

          return (
            <>
              {/* AVISO DE CARGA MANUAL SIN OCR EN PLAN ESENCIAL */}
              {soloCargaManualPlan && (
                <div
                  data-testid="cargar-plan1-manual-notice"
                  className="rounded-2xl bg-hueso/75 border border-petroleo/25 px-3.5 py-3 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <p className="text-xs font-black text-petroleo flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-ladrillo shrink-0" />
                      <span>Carga manual activa · Lectura IA (OCR) disponible desde {minPlanIa.nombreVisible}</span>
                    </p>
                    <p className="text-[11px] font-semibold text-slate-600 leading-snug">
                      Podés registrar tus gastos manualmente (proveedor, fecha e importe) sin consumir cupo OCR.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirUpgradePlan?.({
                        motivo: `La lectura automática de tickets y facturas con IA (OCR) está disponible desde ${minPlanIa.nombreVisible} (60 gastos OCR/mes).`,
                        recursoBloqueado: 'Gastos OCR con IA'
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white text-[11px] font-extrabold shrink-0 transition"
                  >
                    Ver {minPlanIa.nombreVisible}
                  </button>
                </div>
              )}
              {/* CONTADOR DISCRETO DE CUPO DE GASTOS OCR EN PLAN PLUS (EJ. 12 / 60 USADOS ESTE MES) */}
              {!esModoConciliacion &&
                !esPagoPermitido &&
                permiteLecturaIa &&
                limiteGastosMes !== null &&
                limiteGastosMes > 0 && (
                  <div
                    data-testid="contador-gastos-ocr-mes"
                    className="p-3 rounded-2xl bg-petroleo-50/80 border border-petroleo/20 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-extrabold text-petroleo">
                      Cupo mensual de Gastos OCR ({planCfg.nombreVisible})
                    </span>
                    <span
                      className={`font-black tabular-nums px-2.5 py-0.5 rounded-full border text-[11px] ${
                        gastosMesActual >= Math.floor(limiteGastosMes * 0.85)
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : 'bg-white text-petroleo border-petroleo/25'
                      }`}
                    >
                      {gastosMesActual} / {limiteGastosMes} usados este mes
                    </span>
                  </div>
                )}

        {gastoFijoOrigen && (
          <div className="p-3 rounded-2xl bg-petroleo-50 border border-petroleo/25 text-xs font-bold text-petroleo flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Pagando gasto fijo: <strong>{gastoFijoOrigen.nombre}</strong> · Al enviar se marcará pagado este mes.
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setGastoFijoOrigen(null);
                onConsumirGastoFijoPrecargado?.();
              }}
              className="text-[11px] font-extrabold underline shrink-0"
            >
              Desvincular
            </button>
          </div>
        )}

        {recibidoPorShareTarget && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-start gap-2">
            <Share2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Comprobante recibido directo desde <strong>WhatsApp / Compartir</strong>. Elegí abajo si está <strong>Pagado</strong> o <strong>Pendiente de Pago</strong> y tocá enviar.
            </span>
          </div>
        )}

        {/* ALERTA EN TIEMPO REAL SI COINCIDE CON UN COMPROBANTE PREVIO (DESACTIVADA EN MODO CONCILIACIÓN) */}
        {!esModoConciliacion && chequeoTiempoReal.isDuplicate && !confirmadoDistinto && (
          <div className="rounded-2xl bg-red-50 border-2 border-red-400 p-3.5 space-y-2.5 animate-pulse-alert">
            <div className="flex items-start gap-2.5">
              <AlertOctagon className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="text-xs text-red-950 space-y-1">
                <p className="font-black uppercase tracking-wide text-red-700">
                  Posible comprobante duplicado detectado
                </p>
                <p className="font-semibold">{chequeoTiempoReal.motivo}</p>
              </div>
            </div>

            {chequeoTiempoReal.matchedReceipt && (
              <div className="bg-white rounded-xl p-2.5 border border-red-200 text-[11px] text-slate-700 space-y-0.5">
                <p className="font-extrabold text-petroleo">
                  Comprobante previo: {chequeoTiempoReal.matchedReceipt.proveedor}
                </p>
                <p>
                  Fecha: <strong>{formatFechaAR(chequeoTiempoReal.matchedReceipt.fecha)}</strong> • Importe:{' '}
                  <strong>{formatARS(chequeoTiempoReal.matchedReceipt.importe)}</strong>
                </p>
                <p>
                  N°: <strong className="font-mono">{chequeoTiempoReal.matchedReceipt.numeroComprobante || 'S/N'}</strong> • Estado:{' '}
                  <strong>{chequeoTiempoReal.matchedReceipt.estado}</strong>
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  limpiarFormulario();
                  onToast('Carga cancelada. Se evitó subir un comprobante repetido.');
                }}
                className="py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs transition"
              >
                Cancelar (ya lo envié)
              </button>
              <button
                type="button"
                onClick={() => setConfirmadoDistinto(true)}
                className="py-2.5 px-3 rounded-xl bg-white hover:bg-red-100 text-red-800 border border-red-300 font-extrabold text-xs transition"
              >
                Confirmar: es un comprobante distinto
              </button>
            </div>
          </div>
        )}

        {confirmadoDistinto && !esModoConciliacion && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 flex items-center justify-between gap-2">
            <span>Confirmaste que es un comprobante distinto. Podés continuar con la carga.</span>
            <button
              type="button"
              onClick={() => setConfirmadoDistinto(false)}
              className="underline text-[11px] shrink-0"
            >
              Revisar
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
          {/* 1. CAPTURA: SACAR FOTO / SUBIR PDF, CSV O GALERÍA */}
          <div className="space-y-2.5">
            <label className="block text-xs font-extrabold uppercase tracking-wide text-petroleo">
              {esModoConciliacion ? '1. Archivo del extracto (PDF o CSV) *' : '1. Foto o archivo del comprobante *'}
            </label>

            {/* Inputs ocultos */}
            <input
              ref={inputCamaraRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleSeleccionarArchivo}
              className="hidden"
            />
            <input
              ref={inputGaleriaRef}
              type="file"
              accept="image/*,application/pdf,.csv,text/csv"
              onChange={handleSeleccionarArchivo}
              className="hidden"
            />

            {!archivo ? (
              esModoConciliacion ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={procesandoArchivo || enviando}
                    onClick={() => inputGaleriaRef.current?.click()}
                    onDragOver={handleDragOverArchivo}
                    onDragLeave={handleDragLeaveArchivo}
                    onDrop={handleDropArchivo}
                    className={`w-full py-6 px-4 rounded-2xl border-2 border-dashed disabled:opacity-50 flex flex-col items-center justify-center gap-2 transition active:scale-[0.99] ${
                      arrastrandoArchivo
                        ? 'border-ladrillo bg-ladrillo-50 text-ladrillo-dark scale-[1.01]'
                        : 'border-petroleo/50 bg-petroleo-50/70 hover:bg-petroleo-50 text-petroleo'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-petroleo text-white flex items-center justify-center shadow-sm">
                      <FileSpreadsheet className="w-6 h-6 text-hueso" />
                    </div>
                    <span className="text-sm font-black">Subir PDF o CSV del extracto</span>
                    <span className="text-[11px] text-slate-500 font-semibold">
                      Elegí o arrastrá el archivo desde tu celular o PC (.pdf / .csv)
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={procesandoArchivo || enviando}
                    onClick={() => inputCamaraRef.current?.click()}
                    className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-ladrillo-50/70 text-slate-700 hover:text-ladrillo-dark text-xs font-extrabold flex items-center justify-center gap-2 transition"
                  >
                    <Camera className="w-4 h-4 text-ladrillo shrink-0" />
                    <span>Sacar foto</span>
                  </button>
                </div>
              ) : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:hidden">
                  <button
                    type="button"
                    disabled={procesandoArchivo || enviando}
                    onClick={() => inputCamaraRef.current?.click()}
                    className="py-5 px-3 rounded-2xl border-2 border-dashed border-ladrillo/60 bg-ladrillo-50/70 hover:bg-ladrillo-50 disabled:opacity-50 text-ladrillo-dark flex flex-col items-center justify-center gap-2 transition active:scale-[0.98]"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-ladrillo text-white flex items-center justify-center shadow-sm">
                      <Camera className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-black">Sacar foto</span>
                    <span className="text-[10px] text-slate-500 font-semibold">
                      {permiteLecturaIa ? 'Lectura automática IA' : 'Desde la cámara'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={procesandoArchivo || enviando}
                    onClick={() => inputGaleriaRef.current?.click()}
                    className="py-5 px-3 rounded-2xl border-2 border-dashed border-petroleo/40 bg-petroleo-50/60 hover:bg-petroleo-50 disabled:opacity-50 text-petroleo flex flex-col items-center justify-center gap-2 transition active:scale-[0.98]"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-petroleo text-white flex items-center justify-center shadow-sm">
                      <ImagePlus className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-black">Subir PDF / Galería</span>
                    <span className="text-[10px] text-slate-500 font-semibold">PDF, CSV, JPG o PNG</span>
                  </button>
                </div>

                {/* Zona PC con Drag & Drop prioritaria */}
                <div className="hidden lg:flex lg:flex-col gap-2.5">
                  <button
                    type="button"
                    disabled={procesandoArchivo || enviando}
                    onClick={() => inputGaleriaRef.current?.click()}
                    onDragOver={handleDragOverArchivo}
                    onDragLeave={handleDragLeaveArchivo}
                    onDrop={handleDropArchivo}
                    className={`w-full py-8 px-4 rounded-2xl border-2 border-dashed disabled:opacity-50 flex flex-col items-center justify-center gap-2 transition ${
                      arrastrandoArchivo
                        ? 'border-ladrillo bg-ladrillo-50 text-ladrillo-dark scale-[1.01]'
                        : 'border-petroleo/40 bg-petroleo-50/50 hover:bg-petroleo-50 text-petroleo'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-petroleo text-white flex items-center justify-center shadow-sm">
                      <UploadCloud className="w-6 h-6 text-hueso" />
                    </div>
                    <span className="text-sm font-black">Subir o arrastrar PDF / Imagen / CSV</span>
                    <span className="text-[11px] text-slate-500 font-semibold">
                      Soltá tu factura, ticket o extracto acá · {permiteLecturaIa ? 'Lectura automática IA' : 'Carga directa'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={procesandoArchivo || enviando}
                    onClick={() => inputCamaraRef.current?.click()}
                    className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-ladrillo-50/70 text-slate-700 hover:text-ladrillo-dark text-xs font-extrabold flex items-center justify-center gap-2 transition"
                  >
                    <Camera className="w-4 h-4 text-ladrillo shrink-0" />
                    <span>Usar cámara</span>
                  </button>
                </div>
              </>
              )
            ) : (
              <div className="rounded-2xl border-2 border-petroleo/30 bg-[#F8FAFC] p-3 space-y-2.5">
                <div className="flex items-center gap-3">
                  {archivo.esCsv ? (
                    <div className="w-14 h-14 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-7 h-7 text-hueso" />
                    </div>
                  ) : archivo.esPdf || !archivo.previewUrl ? (
                    <div className="w-14 h-14 rounded-xl bg-petroleo text-white flex items-center justify-center shrink-0">
                      <FileText className="w-7 h-7 text-hueso" />
                    </div>
                  ) : (
                    <img
                      src={archivo.previewUrl}
                      alt="Vista previa del comprobante"
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-petroleo truncate">{archivo.nombre}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {archivo.esCsv
                        ? 'Extracto CSV (Conciliación)'
                        : archivo.esPdf
                          ? 'Documento PDF'
                          : 'Imagen lista'}{' '}
                      •{' '}
                      {archivo.comprimido ? (
                        <span className="text-emerald-700 font-bold">
                          Optimizada ({formatBytes(archivo.tamanoOriginal)} → {formatBytes(archivo.tamanoFinal)})
                        </span>
                      ) : (
                        formatBytes(archivo.tamanoFinal)
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      cancelarOcrEnCurso();
                      camposEditadosRef.current.clear();
                      setArchivo(null);
                      setAvisoIA('');
                      setErrorIA('');
                      setOcrTelemetria(null);
                      setDatosFiscalesPrecargadosIA(false);
                      setConfirmadoDistinto(false);
                    }}
                    className="p-2 rounded-xl text-red-600 hover:bg-red-50 transition"
                    aria-label="Quitar archivo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {!archivo.esPdf && !archivo.esCsv && archivo.previewUrl && (
                  <img
                    src={archivo.previewUrl}
                    alt="Comprobante cargado"
                    className="w-full max-h-48 object-contain rounded-xl bg-white border border-slate-200"
                  />
                )}
              </div>
            )}

            {procesandoArchivo && (
              <p className="text-xs font-bold text-petroleo text-center">
                Procesando archivo...
              </p>
            )}

            {/* INDICADOR DE LECTURA AUTOMÁTICA CON IA */}
            {analizandoIA && (
              <div className="p-3 rounded-2xl bg-petroleo-50 border border-petroleo/25 text-xs font-extrabold text-petroleo flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-ladrillo shrink-0" />
                <span>✨ Leyendo comprobante con IA...</span>
              </div>
            )}

            {/* AVISO COMPACTO CUANDO LA IA COMPLETÓ LOS DATOS + BOTÓN DISCRETO RE-LEER */}
            {!analizandoIA && avisoIA && (
              <div className="p-2.5 px-3 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-center justify-between gap-2">
                <span className="leading-snug">{avisoIA}</span>
                {archivo?.base64 && (
                  <button
                    type="button"
                    onClick={() => ejecutarLecturaIA(archivo, { respetarEditados: false })}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-petroleo bg-white hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-xl shrink-0 transition"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Re-leer con IA</span>
                  </button>
                )}
              </div>
            )}

            {/* AVISO AMIGABLE SI FALLÓ LA LECTURA IA + REINTENTO */}
            {!analizandoIA && errorIA && (
              <div className="p-2.5 px-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-950 flex items-center justify-between gap-2">
                <span className="leading-snug">{errorIA}</span>
                {archivo?.base64 && (
                  <button
                    type="button"
                    onClick={() => ejecutarLecturaIA(archivo, { respetarEditados: true })}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-petroleo bg-white hover:bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-xl shrink-0 transition"
                  >
                    <Sparkles className="w-3 h-3 text-ladrillo" />
                    <span>Re-leer con IA</span>
                  </button>
                )}
              </div>
            )}

            {!analizandoIA && ocrTelemetria && (
              <div className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 flex flex-wrap items-center justify-between gap-1.5">
                <span>
                  OCR: {(ocrTelemetria.duracionMs / 1000).toFixed(1)}s {ocrTelemetria.via}
                  {ocrTelemetria.modeloUsado ? ` (${ocrTelemetria.modeloUsado})` : ''}
                </span>
                {ocrTelemetria.fallbackReason && (
                  <span className="text-amber-700 font-bold">
                    Fallback: {ocrTelemetria.fallbackReason}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 2. DICTADO RÁPIDO POR VOZ (solo cuando está habilitado y fuera de Modo Conciliación) */}
          {!esModoConciliacion && permiteDictadoVoz && (
            <div className="space-y-2">
              <VoiceInputButton
                titulo="Dictar datos del ticket por voz"
                ejemplo="Ej: Gasto de EDESA, 45.800 pesos, hoy, factura 0012-00458912"
                onResultadoFinal={handleDictadoComprobante}
              />
              {avisoVoz && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{avisoVoz}</span>
                </div>
              )}
            </div>
          )}
          </div>

          <div className="lg:col-span-7 space-y-4">
          {/* 3. CLASIFICACIÓN (SE AUTOCOMPLETA SEGÚN ACTIVIDAD / IA / EXTENSIÓN CSV) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-extrabold uppercase tracking-wide text-petroleo">
                2. Clasificación
              </label>
              <span className="text-[10px] font-semibold text-slate-400">
                {permiteLecturaIa ? 'Autocompletada por IA (opcional)' : 'Elegí una opción (opcional)'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {CLASIFICACIONES.map((item) => {
                const seleccionada = clasificacion === item;
                const etiquetaVisible = obtenerEtiquetaVisibleClasificacion(item);
                const subtituloVisible =
                  item === 'Gasto operativo' ? 'Luz, internet, alquiler, insumos' : '';
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      marcarCampoEditado('clasificacion');
                      setClasificacion(item);
                      if (item === 'Resumen Bancario / Mercado Pago') {
                        marcarCampoEditado('tipoOperacion');
                        setTipoOperacion('CONCILIACION');
                      } else if (tipoOperacion === 'CONCILIACION') {
                        marcarCampoEditado('tipoOperacion');
                        setTipoOperacion('');
                      }
                    }}
                    className={`p-3 rounded-2xl border-2 text-left text-xs font-extrabold transition leading-snug ${
                      seleccionada
                        ? 'bg-petroleo text-white border-petroleo shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-petroleo/40'
                    }`}
                  >
                    <span className="block">{etiquetaVisible}</span>
                    {subtituloVisible && (
                      <span
                        className={`block text-[10px] font-medium leading-tight mt-0.5 ${
                          seleccionada ? 'text-white/80' : 'text-slate-500'
                        }`}
                      >
                        {subtituloVisible}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {!esModoConciliacion && !esPagoVep && !esPagoHonorarios && (
              <div className="pt-2 space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-600 block">
                  ¿Este gasto es del negocio o personal?
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: 'NEGOCIO',
                      titulo: 'Del negocio',
                      sub: 'computa en tope 40%/80%',
                      activo:
                        clasificacion !== 'Gasto personal' && clasificacion !== 'Bien de uso',
                      clsActivo: 'bg-petroleo text-white border-petroleo shadow-sm',
                      onClick: () => {
                        marcarCampoEditado('clasificacion');
                        if (
                          clasificacion === 'Gasto personal' ||
                          clasificacion === 'Bien de uso'
                        ) {
                          setClasificacion(
                            obtenerClasificacionGastoPorUnidad(unidadActiva, cliente)
                          );
                        }
                      }
                    },
                    {
                      id: 'PERSONAL',
                      titulo: 'Personal',
                      sub: 'no suma al 40%/80%',
                      activo: clasificacion === 'Gasto personal',
                      clsActivo: 'bg-violet-700 text-white border-violet-700 shadow-sm',
                      onClick: () => {
                        marcarCampoEditado('clasificacion');
                        setClasificacion('Gasto personal');
                      }
                    },
                    {
                      id: 'BIEN_DE_USO',
                      titulo: 'Bien de uso / Inversión',
                      sub: 'no suma al 40%/80%',
                      activo: clasificacion === 'Bien de uso',
                      clsActivo: 'bg-sky-700 text-white border-sky-700 shadow-sm',
                      onClick: () => {
                        marcarCampoEditado('clasificacion');
                        setClasificacion('Bien de uso');
                      }
                    }
                  ].map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={op.onClick}
                      className={`p-2.5 rounded-2xl border-2 text-left transition leading-snug ${
                        op.activo
                          ? op.clsActivo
                          : 'bg-white text-slate-700 border-slate-200 hover:border-petroleo/40'
                      }`}
                    >
                      <span className="block text-[11px] font-extrabold">{op.titulo}</span>
                      <span
                        className={`block text-[10px] font-medium mt-0.5 ${
                          op.activo ? 'text-white/85' : 'text-slate-500'
                        }`}
                      >
                        {op.sub}
                      </span>
                    </button>
                  ))}
                </div>
                {clasificacion === 'Gasto personal' && (
                  <p className="text-[10px] font-semibold text-violet-900 bg-violet-50 border border-violet-200 rounded-xl px-3 py-1.5">
                    No computa en el límite del 40%/80% (Art. 20 inc. k). Se monitorea aparte frente a tus ingresos declarados (Art. 20 inc. e).
                  </p>
                )}
                {clasificacion === 'Bien de uso' && (
                  <p className="text-[10px] font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-xl px-3 py-1.5">
                    Los bienes de uso o inversiones (ej. maquinaria, rodado, PC de trabajo) no computan en el tope del 40%/80% (Art. 20 inc. k).
                  </p>
                )}
              </div>
            )}

            {onIrAMiMonotributoPago && (
              <button
                type="button"
                onClick={() => onIrAMiMonotributoPago('PAGO_VEP')}
                className="w-full text-left px-3 py-2 rounded-xl bg-hueso/55 hover:bg-hueso border border-hueso-border text-[11px] font-bold text-petroleo transition flex items-center justify-between gap-2"
              >
                <span>
                  ¿Pagaste tu cuota de Monotributo (VEP) u Honorarios?{' '}
                  <strong className="underline text-ladrillo">Informalo en Mi Monotributo →</strong>
                </span>
              </button>
            )}

            {/* Imputación a Unidad de Explotación o Compartido (solo si el cliente tiene 2-3 unidades) */}
            {Array.isArray(unidades) && unidades.length >= 2 && (
              <div className="pt-2 space-y-1.5">
                <span className="text-[11px] font-extrabold text-slate-600 block">
                  ¿A qué unidad corresponde este gasto?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {unidades.map((u) => {
                    const activo = unidadImputadaId === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setUnidadImputadaId(u.id)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border-2 transition ${
                          activo
                            ? 'bg-petroleo text-white border-petroleo'
                            : 'bg-[#F8FAFC] text-slate-700 border-slate-200'
                        }`}
                      >
                        {u.tipo === 'COMERCIO' ? '🛍️' : u.tipo === 'ALQUILER' ? '🏠' : '🔧'} {u.nombreComercial}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setUnidadImputadaId('COMPARTIDO')}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border-2 transition ${
                      unidadImputadaId === 'COMPARTIDO'
                        ? 'bg-ladrillo text-white border-ladrillo'
                        : 'bg-[#F8FAFC] text-slate-700 border-slate-200'
                    }`}
                  >
                    ⚖️ Compartido
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* AVISO CLARO DE MODO CONCILIACIÓN */}
          {esModoConciliacion && (
            <div className="p-3.5 rounded-2xl bg-hueso border border-hueso-border text-xs font-bold text-petroleo leading-relaxed">
              🏦 <strong>Modo Conciliación:</strong> el estudio cruzará los ingresos y egresos del extracto contra tus facturas y compras.
            </div>
          )}

          {/* 4. DATOS DEL COMPROBANTE (SIMPLIFICADO EN MODO CONCILIACIÓN) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="block text-xs font-extrabold uppercase tracking-wide text-petroleo">
                {esModoConciliacion ? '3. Datos del extracto' : '3. Datos del comprobante'}
              </label>
              {analizandoIA ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-petroleo bg-petroleo-50 border border-petroleo/25 px-2.5 py-1 rounded-full">
                  <Loader2 className="w-3 h-3 animate-spin text-ladrillo shrink-0" />
                  <span>✨ Leyendo datos del comprobante con IA...</span>
                </span>
              ) : errorIA ? (
                <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Lectura IA omitida · Podés enviar solo con la foto
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-slate-400">
                  {esModoConciliacion ? 'Campos opcionales' : 'Podés enviar solo con la foto/PDF'}
                </span>
              )}
            </div>

            {esModoConciliacion ? (
              <div className="space-y-3.5">
                {/* 1. ¿De qué banco o billetera es? */}
                <div className="space-y-2">
                  <label className="block text-xs font-extrabold text-slate-700">
                    ¿De qué banco o billetera es?
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ENTIDADES_EXTRACTO_RAPIDAS.map((entidad) => {
                      const presetsPrincipales = ENTIDADES_EXTRACTO_RAPIDAS.slice(0, 3);
                      const esOtro = entidad === 'Otro';
                      const activo = esOtro
                        ? entidadExtractoOtro || (Boolean(proveedor) && !presetsPrincipales.includes(proveedor))
                        : !entidadExtractoOtro && proveedor === entidad;
                      return (
                        <button
                          key={entidad}
                          type="button"
                          onClick={() => {
                            marcarCampoEditado('proveedor');
                            if (esOtro) {
                              setEntidadExtractoOtro(true);
                              if (presetsPrincipales.includes(proveedor)) setProveedor('');
                            } else {
                              setEntidadExtractoOtro(false);
                              setProveedor(entidad);
                            }
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border-2 transition ${
                            activo
                              ? 'bg-petroleo text-white border-petroleo shadow-sm'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-petroleo/40'
                          }`}
                        >
                          {entidad}
                        </button>
                      );
                    })}
                  </div>

                  {(entidadExtractoOtro ||
                    (Boolean(proveedor) &&
                      !ENTIDADES_EXTRACTO_RAPIDAS.slice(0, 3).includes(proveedor))) && (
                    <input
                      type="text"
                      value={proveedor}
                      onChange={(e) => {
                        marcarCampoEditado('proveedor');
                        setProveedor(e.target.value);
                      }}
                      placeholder="Escribí el nombre del banco o billetera (ej: Galicia, Santander, Naranja X...)"
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-sm font-semibold focus:outline-none focus:border-petroleo"
                    />
                  )}
                </div>

                {/* 2. ¿A qué mes corresponde? */}
                <div className="space-y-2">
                  <label className="block text-xs font-extrabold text-slate-700">
                    ¿A qué mes corresponde?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {opcionesMesExtracto.map((opt) => {
                      const seleccionado = String(fecha || '').slice(0, 7) === opt.periodo;
                      return (
                        <button
                          key={opt.periodo}
                          type="button"
                          onClick={() => {
                            marcarCampoEditado('fecha');
                            setFecha(opt.fechaReferenciaISO);
                            if (!camposEditadosRef.current.has('observacion') || /^Extracto\s+/i.test(observacion)) {
                              setObservacion(`Extracto ${opt.label} (${opt.periodo})`);
                            }
                          }}
                          className={`p-2.5 rounded-xl border-2 text-left transition ${
                            seleccionado
                              ? 'bg-petroleo-50 border-petroleo text-petroleo shadow-sm'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-petroleo/40'
                          }`}
                        >
                          <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-75 block">
                            {opt.etiquetaCorta}
                          </span>
                          <span className="text-xs font-black">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Observación (opcional)
                  </label>
                  <input
                    type="text"
                    value={observacion}
                    onChange={(e) => {
                      marcarCampoEditado('observacion');
                      setObservacion(e.target.value);
                    }}
                    placeholder="Ej: Extracto Noviembre 2026 — cuenta corriente / caja de ahorro"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm focus:outline-none focus:border-petroleo"
                  />
                </div>

                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-950 leading-relaxed">
                  Se envía directo a GR Estudio para conciliación. No suma como gasto duplicado en tu tablero ni en tu tope de Monotributo.
                </div>

                {retencionesDetectadas.length > 0 && (
                  <div className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-900">
                        <Sparkles className="w-3.5 h-3.5 text-ladrillo shrink-0" />
                        <span>SIRCREB / SIRCUPA / Retenciones detectadas ({retencionesDetectadas.length})</span>
                      </span>
                      <span className="text-xs font-black text-petroleo bg-white border border-emerald-200 px-2.5 py-0.5 rounded-full">
                        Total: {formatARS(totalRetencionesNum)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {retencionesDetectadas.map((ret, idx) => (
                        <div
                          key={`${ret.tipo}-${idx}`}
                          className="flex items-center justify-between gap-2 text-[11px] bg-white/90 rounded-xl px-2.5 py-1.5 border border-emerald-200/70"
                        >
                          <div className="min-w-0">
                            <span className="font-extrabold text-petroleo">{ret.tipo}</span>
                            {ret.jurisdiccion && (
                              <span className="text-slate-500"> · {ret.jurisdiccion}</span>
                            )}
                            {ret.fecha && (
                              <span className="text-slate-400"> · {formatFechaAR(ret.fecha)}</span>
                            )}
                          </div>
                          <span className="font-black text-emerald-800 shrink-0">
                            {formatARS(ret.importe)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {(esPagoVep || esPagoHonorarios) && (
                  <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-petroleo">
                        {esPagoVep
                          ? 'Pago de VEP Monotributo (impacta en Control VEP)'
                          : 'Pago de Honorarios (registra gasto del mes en Estudio)'}
                      </span>
                      <input
                        type="text"
                        value={periodoPago}
                        onChange={(e) => setPeriodoPago(e.target.value)}
                        placeholder="MM/yyyy"
                        aria-label="Período de pago MM/yyyy"
                        className="w-24 px-2.5 py-1 rounded-xl border border-sky-300 bg-white text-xs font-mono font-bold text-petroleo text-center"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Fecha</label>
                    <input
                      type="date"
                      value={fecha}
                      onChange={(e) => {
                        marcarCampoEditado('fecha');
                        setFecha(e.target.value);
                        setConfirmadoDistinto(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-petroleo"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Importe ($)</label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-black text-petroleo text-sm">$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={importeStr}
                        onChange={(e) => {
                          marcarCampoEditado('importe');
                          setImporteStr(formatearImporteInputAR(e.target.value));
                          setConfirmadoDistinto(false);
                        }}
                        placeholder="45.800"
                        className="w-full pl-7 pr-3 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-black text-petroleo tabular-nums focus:outline-none focus:border-petroleo"
                      />
                    </div>
                  </div>
                </div>

                {/* ¿Ya lo pagaste? */}
                <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5">
                  <label className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-petroleo" />
                    ¿Ya lo pagaste?
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { value: 'Pagado', label: 'Sí, ya pagué' },
                      { value: 'Pendiente de Pago', label: 'Todavía no' },
                      { value: 'Pago Parcial', label: 'Una parte' }
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setEstadoPago(opt.value);
                          if (opt.value !== 'Pago Parcial') setMontoParcialStr('');
                          if (errorForm) setErrorForm('');
                        }}
                        className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold border-2 transition leading-tight ${
                          estadoPago === opt.value
                            ? opt.value === 'Pagado'
                              ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                              : opt.value === 'Pendiente de Pago'
                                ? 'bg-amber-50 border-amber-500 text-amber-900'
                                : 'bg-petroleo-50 border-petroleo text-petroleo'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {estadoPago === 'Pago Parcial' && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-extrabold text-slate-600">
                        Monto ya pagado ($) *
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
                        placeholder={importeNum > 0 ? `Menor a ${formatearImporteInputAR(importeNum)}` : 'Ej: 25.000'}
                        className="w-full px-3 py-2.5 rounded-xl border-2 border-petroleo/30 bg-white text-sm font-black text-petroleo focus:outline-none focus:border-petroleo"
                      />
                      {importeNum > 0 && montoParcialNum > 0 && montoParcialNum <= importeNum && (
                        <p className="text-[11px] font-bold text-slate-600">
                          Quedará en Pendientes A Pagar por:{' '}
                          <strong className="text-ladrillo">
                            {formatARS(Math.max(0, importeNum - montoParcialNum))}
                          </strong>
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Campos manuales opcionales colapsados para acercar el botón de envío */}
                <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setMostrarManualesOpcionales((p) => !p)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-extrabold text-petroleo hover:bg-slate-100/70 transition"
                  >
                    <span className="inline-flex items-center gap-1.5 flex-wrap text-left">
                      <span>Completar datos a mano (opcional)</span>
                      {(proveedor || numeroComprobante || observacion) && (
                        <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                          Con datos
                        </span>
                      )}
                    </span>
                    {mostrarManualesOpcionales ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  {mostrarManualesOpcionales && (
                    <div className="p-3.5 pt-2 border-t border-slate-200/80 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Proveedor / Emisor
                          </label>
                          <input
                            type="text"
                            value={proveedor}
                            onChange={(e) => {
                              marcarCampoEditado('proveedor');
                              setProveedor(e.target.value);
                              setConfirmadoDistinto(false);
                            }}
                            placeholder="Ej: EDESA S.A. o CUIT"
                            className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-sm font-semibold focus:outline-none focus:border-petroleo"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            N° de Comprobante
                          </label>
                          <input
                            type="text"
                            value={numeroComprobante}
                            onChange={(e) => {
                              marcarCampoEditado('numeroComprobante');
                              setNumeroComprobante(e.target.value);
                              setConfirmadoDistinto(false);
                            }}
                            placeholder="Ej: 0012-00458912"
                            className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-sm font-mono font-semibold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Observación (opcional)
                        </label>
                        <input
                          type="text"
                          value={observacion}
                          onChange={(e) => {
                            marcarCampoEditado('observacion');
                            setObservacion(e.target.value);
                          }}
                          placeholder="Ej: Servicio eléctrico estudio, compra de insumos..."
                          className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-sm focus:outline-none focus:border-petroleo"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* BLOQUE DESPLEGABLE DE DETALLES FISCALES DETECTADOS POR IA */}
                <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setMostrarDetallesIA((prev) => !prev)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-extrabold text-petroleo hover:bg-slate-100/70 transition"
                  >
                    <span className="inline-flex items-center gap-1.5 flex-wrap text-left">
                      <Sparkles className="w-3.5 h-3.5 text-ladrillo shrink-0" />
                      <span>Datos fiscales detallados (CUIT, CAE, IVA)</span>
                      {tienePercepcionesORetenciones ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
                          ✨ Percepciones / SIRCREB detectados
                        </span>
                      ) : (datosFiscalesPrecargadosIA || tieneDatosFiscalesIA) ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                          ✨ Datos fiscales precargados
                        </span>
                      ) : null}
                    </span>
                    {mostrarDetallesIA ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                  </button>

                  {mostrarDetallesIA && (
                    <div className="p-3.5 pt-1 border-t border-slate-200/80 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Tipo comprobante</label>
                          <input
                            type="text"
                            value={tipoComprobante}
                            onChange={(e) => {
                              marcarCampoEditado('tipoComprobante');
                              setTipoComprobante(e.target.value);
                            }}
                            placeholder="Ej: Factura A / B / C"
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Tipo operación</label>
                          <input
                            type="text"
                            value={tipoOperacion}
                            onChange={(e) => {
                              marcarCampoEditado('tipoOperacion');
                              setTipoOperacion(e.target.value);
                            }}
                            placeholder="Compra / Gasto"
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">CUIT Emisor</label>
                          <input
                            type="text"
                            value={cuitEmisor}
                            onChange={(e) => {
                              marcarCampoEditado('cuitEmisor');
                              setCuitEmisor(e.target.value);
                              setConfirmadoDistinto(false);
                            }}
                            placeholder="30-XXXXXXXX-X"
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-semibold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">CAE</label>
                          <input
                            type="text"
                            value={cae}
                            onChange={(e) => {
                              marcarCampoEditado('cae');
                              setCae(e.target.value);
                            }}
                            placeholder="14 dígitos"
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-semibold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Neto Gravado</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={netoGravadoStr}
                            onChange={(e) => {
                              marcarCampoEditado('netoGravado');
                              setNetoGravadoStr(e.target.value);
                            }}
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">IVA 21%</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={iva21Str}
                            onChange={(e) => {
                              marcarCampoEditado('iva21');
                              setIva21Str(e.target.value);
                            }}
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">IVA 10,5%</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={iva105Str}
                            onChange={(e) => {
                              marcarCampoEditado('iva105');
                              setIva105Str(e.target.value);
                            }}
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Otros Tributos</label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={otrosTributosStr}
                            onChange={(e) => {
                              marcarCampoEditado('otrosTributos');
                              setOtrosTributosStr(e.target.value);
                            }}
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                          />
                        </div>
                      </div>

                      {/* Percepciones IIBB / IVA editables (3_Ret_Perc_SIRCREB) */}
                      <div className="pt-2 border-t border-slate-200/80 space-y-2">
                        <p className="text-[10px] font-extrabold uppercase tracking-wide text-petroleo">
                          Percepciones y Retenciones (opcional)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 mb-1">
                              Percepción IIBB ($)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={percepcionIIBBStr}
                              onChange={(e) => {
                                marcarCampoEditado('percepcionIIBB');
                                setPercepcionIIBBStr(e.target.value);
                              }}
                              placeholder="0"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-petroleo focus:outline-none focus:border-petroleo"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 mb-1">
                              Jurisdicción IIBB
                            </label>
                            <input
                              type="text"
                              value={jurisdiccionIIBB}
                              onChange={(e) => {
                                marcarCampoEditado('jurisdiccionIIBB');
                                setJurisdiccionIIBB(e.target.value);
                              }}
                              placeholder="917 - Salta"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-500 mb-1">
                              Percepción IVA ($)
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={percepcionIVAStr}
                              onChange={(e) => {
                                marcarCampoEditado('percepcionIVA');
                                setPercepcionIVAStr(e.target.value);
                              }}
                              placeholder="0"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-petroleo focus:outline-none focus:border-petroleo"
                            />
                          </div>
                        </div>

                        {retencionesDetectadas.length > 0 && (
                          <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="text-[11px] font-extrabold text-amber-950">
                                SIRCREB / SIRCUPA / Retenciones detectadas ({retencionesDetectadas.length})
                              </span>
                              <span className="text-[11px] font-black text-petroleo">
                                Suma: {formatARS(totalRetencionesNum)}
                              </span>
                            </div>
                            <div className="space-y-1">
                              {retencionesDetectadas.map((ret, idx) => (
                                <div
                                  key={`${ret.tipo}-${idx}`}
                                  className="flex items-center justify-between gap-2 text-[10px] bg-white rounded-lg px-2 py-1 border border-amber-200/80"
                                >
                                  <span className="truncate font-semibold text-slate-700">
                                    <strong>{ret.tipo}</strong>
                                    {ret.jurisdiccion ? ` · ${ret.jurisdiccion}` : ''}
                                    {ret.fecha ? ` · ${formatFechaAR(ret.fecha)}` : ''}
                                  </span>
                                  <span className="font-black text-petroleo shrink-0">
                                    {formatARS(ret.importe)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {errorForm && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorForm}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={enviando || procesandoArchivo}
            className="w-full py-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
          >
            <UploadCloud className="w-5 h-5" />
            <span>
              {enviando
                ? esModoConciliacion
                  ? 'Procesando extracto...'
                  : 'Enviando al estudio...'
                : esModoConciliacion
                  ? 'Enviar Extracto para Conciliación'
                  : 'Enviar Comprobante al Estudio'}
            </span>
          </button>
          </div>
        </form>
            </>
          );
        })()}
      </section>

      {/* MODAL BLOQUEANTE ANTI-DUPLICADOS AL INTENTAR ENVIAR */}
      {alertaDuplicadoModal && !esModoConciliacion && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setAlertaDuplicadoModal(null)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden border-t-4 border-red-600"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-red-600 text-white px-5 py-4 flex items-center gap-2.5">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <div>
                <h4 className="font-black text-base leading-tight">¡Alto! Comprobante ya enviado</h4>
                <p className="text-[11px] text-red-100">Control anti-duplicados de GR Estudio</p>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs font-bold text-slate-800 leading-relaxed">
                {alertaDuplicadoModal.motivo}
              </p>

              {alertaDuplicadoModal.matchedReceipt && (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5 space-y-1.5 text-xs">
                  <span className="text-[10px] font-black uppercase tracking-wider text-red-700">
                    Comprobante ya registrado en tu historial
                  </span>
                  <p className="font-black text-slate-900">
                    {alertaDuplicadoModal.matchedReceipt.proveedor}
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-700 pt-1">
                    <span>Fecha: <strong>{formatFechaAR(alertaDuplicadoModal.matchedReceipt.fecha)}</strong></span>
                    <span>Importe: <strong>{formatARS(alertaDuplicadoModal.matchedReceipt.importe)}</strong></span>
                    <span>N°: <strong className="font-mono">{alertaDuplicadoModal.matchedReceipt.numeroComprobante || 'S/N'}</strong></span>
                    <span>Estado: <strong>{alertaDuplicadoModal.matchedReceipt.estado}</strong></span>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    limpiarFormulario();
                    onToast('Carga cancelada para evitar duplicados.');
                  }}
                  className="w-full py-3.5 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-sm shadow-sm transition"
                >
                  Cancelar (ya lo envié)
                </button>
                <button
                  type="button"
                  disabled={enviando}
                  onClick={async () => {
                    setAlertaDuplicadoModal(null);
                    setConfirmadoDistinto(true);
                    await ejecutarEnvioReal(true);
                  }}
                  className="w-full py-3.5 px-4 rounded-2xl bg-white hover:bg-slate-50 text-petroleo border-2 border-petroleo font-extrabold text-xs transition"
                >
                  Confirmar: es un comprobante distinto
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
