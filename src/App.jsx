import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Crown,
  Database,
  Fingerprint,
  Home,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  MoreVertical,
  Receipt,
  RefreshCw,
  RotateCcw,
  Share2,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Wrench,
  X
} from 'lucide-react';
import { ESTUDIO_INFO, USE_MOCK_DATA } from './config.js';
import {
  DEMO_RESERVED_CREDENTIALS,
  DEMO_SIMULATED_ACTION_MESSAGE,
  activarSesionDemoSessionStorage,
  analyzeReceipt,
  cerrarCajaDiaria,
  crearUnidadExplotacionCore,
  descargarArchivoDocumentoCore,
  desactivarSesionDemoSessionStorage,
  detectarPlanNoHabilitado,
  eliminarUnidadExplotacionCore,
  esCredencialDemoReservada,
  estaEnModoDemo,
  getAdminDirectory,
  getPortalData,
  guardarAppsScriptUrl,
  guardarPdfFacturaEstilizada,
  limpiarCacheDemoResidual,
  notificarAlertaEstudio,
  obtenerAppsScriptUrl,
  obtenerHistorialArcaFacturas,
  obtenerPendientesCliente,
  registrarConsentimiento,
  registrarMovimientoCuaderno,
  requestConstancia,
  requestInvoice,
  requestVep,
  resetearDatosDemo,
  revocarConsentimiento,
  savePushSubscription,
  solicitarActualizacionDocumento,
  uploadReceipt
} from './services/api.js';
import { leerSesionDemoSessionStorage } from './lib/demoMockData.ts';
import { normalizarConsentimientoBackend } from './utils/consentimiento.js';
import { calcularEstadoMonotributo, cleanCUIT, formatARS, formatCUIT } from './utils/fiscalCalculations.js';
import {
  agregarAjusteEfectivoCuaderno,
  agregarMovimientoCuaderno,
  calcularTableroDia,
  cobrarFiadoCuaderno,
  editarMovimientoCuaderno,
  eliminarMovimientoCuaderno,
  guardarMovimientosCuaderno,
  leerMovimientosCuaderno,
  liberarMovimientoFacturaPedida,
  liberarMovimientosAnulacionPedida,
  marcarMovimientosAnulacionPedida,
  marcarMovimientosAnuladosPorNc,
  marcarMovimientosFacturados,
  marcarMovimientosFacturaPedida,
  reabrirCajaLocal,
  reconciliarMovimientosConVentasArca,
  registrarCierreCajaLocal,
  resetearMovimientosCuadernoDemo
} from './utils/cuadernoVentas.js';
import {
  calcularReglasCruzadasMixtas,
  leerUnidadesCliente
} from './utils/unidadesExplotacion.js';
import {
  deshacerPagoCuotaMes,
  guardarPrestamosCliente,
  leerPrestamosCliente,
  registrarPagoCuotaPrestamo
} from './utils/evaluadorPrestamo.js';
import {
  crearGastoFijo,
  deshacerPagoGastoFijoMes,
  editarGastoFijo,
  eliminarGastoFijo,
  guardarGastosFijosCliente,
  leerGastosFijosCliente,
  marcarGastoFijoPagadoMes
} from './utils/gastosFijos.js';
import { calcularResumenFinancieroInicio } from './utils/resumenFinancieroInicio.js';
import {
  calcularResumen12MesesUnificado,
  fusionarVentasConHistorialArca
} from './utils/historialArca.js';
import { construirContextoAsistenteApp } from './utils/contextoAsistenteApp.js';
import {
  findMinPlanForFeature,
  isFeatureEnabled,
  resolveMoraStatus,
  resolvePlanConfig,
  resolvePlanesComparativa
} from './utils/planFeatures.js';
import {
  guardarSnapshotPortal,
  leerSnapshotPortal,
  limpiarSnapshotPortal,
  limpiarTodosSnapshotsPortal
} from './utils/portalSnapshotCache.js';
import {
  guardarEstadoPushLocal,
  guardarPreferenciaPromosPush,
  leerPreferenciaPromosPush,
  obtenerEstadoPush,
  suscribirDispositivoPush
} from './utils/pushNotifications.js';
import { resolverRutaSeccionApp } from './utils/pushNavigation.js';
import {
  eliminarStorageSeguro,
  guardarJsonSeguro,
  leerJsonSeguro
} from './utils/storage.js';
import {
  aplicarTemaDom,
  guardarTema,
  leerTemaGuardado
} from './utils/themePreference.js';
import BottomNav from './components/BottomNav.jsx';
import AsistenteGRWidget from './components/AsistenteGRWidget.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import ConsentimientoGate from './components/ConsentimientoGate.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import GastosTab from './components/GastosTab.jsx';
import InicioTab from './components/InicioTab.jsx';
import LegalPrivacidadCard from './components/LegalPrivacidadCard.jsx';
import LoadingOverlay from './components/LoadingOverlay.jsx';
import LoginScreen from './components/LoginScreen.jsx';
import MiMonotributoTab from './components/MiMonotributoTab.jsx';
import ImportarHistorialArcaModal from './components/ImportarHistorialArcaModal.jsx';
import UpgradePlanModal from './components/UpgradePlanModal.jsx';
import VentasTab from './components/VentasTab.jsx';
import { normalizarTelefonoWhatsAppAR } from './utils/agendaClientes.js';
import { hayArchivoCompartidoPendiente } from './utils/shareTargetStore.js';
import PrivacyPolicyModal, {
  PRIVACY_CONSENT_STORAGE_KEY,
  PRIVACY_POLICY_VERSION
} from './components/PrivacyPolicyModal.jsx';
import {
  autenticarConBiometria,
  eliminarPerfilBiometrico,
  obtenerPerfilBiometrico,
  registrarBiometriaDispositivo,
  verificarDisponibilidadBiometria
} from './utils/biometricAuth.js';

const SESSION_KEY = 'gr_portal_session_v2';
let verificacionInicialPromesa = null;

function tieneCredencialesValidas(creds) {
  if (!creds || typeof creds !== 'object') return false;
  const cuitLimpio = cleanCUIT(creds.cuit);
  const pinLimpio = String(creds.pin || '').trim();
  return /^\d{11}$/.test(cuitLimpio) && pinLimpio.length > 0;
}

function esRutaOcultaAdmin() {
  try {
    const pathname = String(window.location.pathname || '')
      .replace(/\/+$/, '')
      .toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const modo = String(params.get('modo') || '').trim().toLowerCase();
    return pathname === '/admin' || modo === 'admin';
  } catch {
    return false;
  }
}

function limpiarParametroDemoUrl() {
  try {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('demo')) return;
    url.searchParams.delete('demo');
    const query = url.searchParams.toString();
    const limpia = `${url.pathname}${query ? `?${query}` : ''}${url.hash || ''}`;
    window.history.replaceState({}, '', limpia);
  } catch {
    // Ignorar errores de history API en entornos restringidos
  }
}

export default function App() {
  // Ruta oculta exclusiva para el Administrador (/admin o ?modo=admin).
  // Totalmente aislada del portal y de la sesión de clientes.
  if (esRutaOcultaAdmin()) {
    return <AdminPanel />;
  }
  return <ClientPortalApp />;
}

function ClientPortalApp() {
  // Leer parámetros de enlace privado (?cuit=...&chat_id=...&exp=...&sig=...&k=...)
  const parametrosUrl = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const cuitParam = (params.get('cuit') || '').replace(/\D/g, '');
      const chatIdParam = (params.get('chat_id') || params.get('id') || params.get('pin') || '').trim();
      const expParam = (params.get('exp') || '').trim();
      const sigParam = (params.get('sig') || '').trim();
      const seccionParam = (params.get('seccion') || '').trim().toLowerCase();
      const sharedParam = (params.get('shared') || '').trim().toLowerCase();
      const mpParam = (params.get('mp') || '').trim().toLowerCase();
      const mpReasonParam = (params.get('mp_reason') || '').trim();
      const demoParam = (params.get('demo') || '').trim() === '1';
      const kParam = params.get('k') || '';
      let scriptDecodificado = '';
      if (kParam) {
        try {
          scriptDecodificado = atob(kParam);
          if (scriptDecodificado.startsWith('https://script.google.com/')) {
            guardarAppsScriptUrl(scriptDecodificado);
          }
        } catch {
          // Ignorar parámetro malformado
        }
      }
      return {
        cuitParam,
        chatIdParam,
        expParam,
        sigParam,
        seccionParam,
        sharedParam,
        mpParam,
        mpReasonParam,
        demoParam,
        scriptDecodificado
      };
    } catch {
      return {
        cuitParam: '',
        chatIdParam: '',
        expParam: '',
        sigParam: '',
        seccionParam: '',
        sharedParam: '',
        mpParam: '',
        mpReasonParam: '',
        demoParam: false,
        scriptDecodificado: ''
      };
    }
  }, []);

  const modoDemo = estaEnModoDemo();

  const debeVerificarLinkFirmado = Boolean(
    parametrosUrl.sigParam &&
      parametrosUrl.expParam &&
      /^\d{11}$/.test(parametrosUrl.cuitParam) &&
      String(parametrosUrl.chatIdParam || '').trim()
  );

  const [sesion, setSesion] = useState(() => {
    const demoGuardada = leerSesionDemoSessionStorage();
    if (demoGuardada?.isDemo) return demoGuardada;
    const guardada = leerJsonSeguro(SESSION_KEY, null);
    if (tieneCredencialesValidas(guardada)) return guardada;
    if (guardada) eliminarStorageSeguro(SESSION_KEY);
    return null;
  });
  const [portalData, setPortalData] = useState(null);
  const [verificandoSesionInicial, setVerificandoSesionInicial] = useState(() => {
    if (debeVerificarLinkFirmado) return true;
    if (parametrosUrl.demoParam) return true;
    const demoGuardada = leerSesionDemoSessionStorage();
    if (demoGuardada?.isDemo) return true;
    const tieneBiometriaActiva = Boolean(obtenerPerfilBiometrico());
    const guardada = leerJsonSeguro(SESSION_KEY, null);
    return !tieneBiometriaActiva && tieneCredencialesValidas(guardada);
  });
  const rutaInicialUrl = useMemo(
    () =>
      resolverRutaSeccionApp(
        parametrosUrl.sharedParam === '1' ? 'cargar' : parametrosUrl.seccionParam
      ),
    [parametrosUrl.sharedParam, parametrosUrl.seccionParam]
  );
  const [tabActiva, setTabActiva] = useState(() => rutaInicialUrl.tab);
  const [ventasSubTabExterna, setVentasSubTabExterna] = useState(
    () => rutaInicialUrl.ventasSubTab
  );
  const [ventasSubTabNonce, setVentasSubTabNonce] = useState(0);
  const [gastosSubTabExterna, setGastosSubTabExterna] = useState(
    () => rutaInicialUrl.gastosSubTab
  );
  const [gastosSubTabNonce, setGastosSubTabNonce] = useState(0);
  const [monotributoSubTabExterna, setMonotributoSubTabExterna] = useState(
    () => rutaInicialUrl.monotributoSubTab
  );
  const [monotributoSubTabNonce, setMonotributoSubTabNonce] = useState(0);
  const planesUrlConsumidoRef = useRef(false);
  const [unidades, setUnidades] = useState([]);
  const [unidadActivaId, setUnidadActivaId] = useState('');
  const [movimientosCuaderno, setMovimientosCuaderno] = useState([]);
  const [prestamosActivos, setPrestamosActivos] = useState([]);
  const [gastosFijos, setGastosFijos] = useState([]);
  const [gastoFijoPrecargado, setGastoFijoPrecargado] = useState(null);
  const [clasificacionGastoInicial, setClasificacionGastoInicial] = useState(null);
  const [modalInicioExterno, setModalInicioExterno] = useState(null);
  const [modalHijoAbierto, setModalHijoAbierto] = useState(false);
  const alertaRadarEnviadaRef = useRef('');
  const [cantidadPendientes, setCantidadPendientes] = useState(0);
  const [totalACobrarBackend, setTotalACobrarBackend] = useState(null);
  const [historialArcaImportado, setHistorialArcaImportado] = useState([]);
  const [modalImportarArcaAbierto, setModalImportarArcaAbierto] = useState(false);
  const [menuCabeceraAbierto, setMenuCabeceraAbierto] = useState(false);
  const [tema, setTema] = useState(() => leerTemaGuardado());

  useEffect(() => {
    if (!menuCabeceraAbierto) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuCabeceraAbierto(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuCabeceraAbierto]);

  useEffect(() => {
    aplicarTemaDom(tema);
  }, [tema]);

  const handleToggleTema = () => {
    setTema((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      guardarTema(next);
      return next;
    });
  };
  const [sharedFileNonce, setSharedFileNonce] = useState(() =>
    parametrosUrl.sharedParam === '1' ? 1 : 0
  );
  const [cargando, setCargando] = useState(false);
  const [sincronizandoFondo, setSincronizandoFondo] = useState(false);
  const [accionGlobalMsg, setAccionGlobalMsg] = useState('');
  const [errorLogin, setErrorLogin] = useState('');
  const [suspensionInfo, setSuspensionInfo] = useState(null);
  const [planBloqueadoInfo, setPlanBloqueadoInfo] = useState(null);
  const [notificacion, setNotificacion] = useState(null);
  const [ultimoEnvioTelemetria, setUltimoEnvioTelemetria] = useState('');
  const peticionPortalEnCursoRef = useRef(null);
  const peticionCuitEnCursoRef = useRef('');
  const sesionEpochRef = useRef(0);

  // Modal Modo Estudio (compatibilidad con contador)
  const [modalEstudio, setModalEstudio] = useState(false);
  const [urlScriptInput, setUrlScriptInput] = useState(() => obtenerAppsScriptUrl());
  const [claveEstudioInput, setClaveEstudioInput] = useState('');
  const [directorioEstudio, setDirectorioEstudio] = useState([]);
  const [cargandoEstudio, setCargandoEstudio] = useState(false);

  // Política de Privacidad y Términos (Ley 25.326) y Modal Legal / Perfil
  const [modalPrivacidad, setModalPrivacidad] = useState(false);
  const [modalLegalPerfil, setModalLegalPerfil] = useState(false);
  const [modalAvisosPush, setModalAvisosPush] = useState(false);
  const [estadoPushApp, setEstadoPushApp] = useState(() => obtenerEstadoPush(sesion?.cuit || ''));
  const [aceptaPromosPush, setAceptaPromosPush] = useState(() =>
    leerPreferenciaPromosPush(sesion?.cuit || '')
  );
  const [activandoPushApp, setActivandoPushApp] = useState(false);
  const [guardandoPrefPromos, setGuardandoPrefPromos] = useState(false);

  useEffect(() => {
    setEstadoPushApp(obtenerEstadoPush(sesion?.cuit || ''));
    setAceptaPromosPush(leerPreferenciaPromosPush(sesion?.cuit || ''));
  }, [sesion?.cuit]);

  useEffect(() => {
    if (!modalLegalPerfil && !modalEstudio && !modalAvisosPush) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (modalLegalPerfil) setModalLegalPerfil(false);
        if (modalEstudio) setModalEstudio(false);
        if (modalAvisosPush) setModalAvisosPush(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalLegalPerfil, modalEstudio, modalAvisosPush]);
  const [upgradeModal, setUpgradeModal] = useState({
    abierto: false,
    motivo: '',
    recursoBloqueado: ''
  });
  const abrirUpgradePlan = ({ motivo = '', recursoBloqueado = '' } = {}) => {
    setUpgradeModal({
      abierto: true,
      motivo,
      recursoBloqueado
    });
  };

  // Navegación desde notificaciones Push (cuando la PWA ya está abierta en Android)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker?.addEventListener) {
      return undefined;
    }
    const handleSwMessage = (event) => {
      const msg = event?.data;
      if (!msg || msg.type !== 'GR_PUSH_NAVIGATE') return;
      const ruta = resolverRutaSeccionApp(msg.seccion || msg.tab || 'inicio');
      if (ruta.abrirPlanes) {
        abrirUpgradePlan({
          motivo: 'Conocé los planes y beneficios disponibles para tu cuenta.',
          recursoBloqueado: ''
        });
        return;
      }
      setTabActiva(ruta.tab);
      if (ruta.ventasSubTab) {
        setVentasSubTabExterna(ruta.ventasSubTab);
        setVentasSubTabNonce((n) => n + 1);
      }
      if (ruta.gastosSubTab) {
        setGastosSubTabExterna(ruta.gastosSubTab);
        setGastosSubTabNonce((n) => n + 1);
      }
      if (ruta.monotributoSubTab) {
        setMonotributoSubTabExterna(ruta.monotributoSubTab);
        setMonotributoSubTabNonce((n) => n + 1);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  // Apertura inicial directa si se abrió la PWA desde una notificación apuntando a ?seccion=planes
  useEffect(() => {
    if (!rutaInicialUrl.abrirPlanes || planesUrlConsumidoRef.current) return;
    if (!portalData?.cliente) return;
    planesUrlConsumidoRef.current = true;
    abrirUpgradePlan({
      motivo: 'Conocé los planes y beneficios disponibles para tu cuenta.',
      recursoBloqueado: ''
    });
  }, [rutaInicialUrl.abrirPlanes, portalData?.cliente]);

  const handleActivarAvisosPushApp = async () => {
    const cuitObj = sesion?.cuit || portalData?.cliente?.CUIT || '';
    if (!cuitObj) return;
    setActivandoPushApp(true);
    try {
      const subData = await suscribirDispositivoPush({
        cuit: cuitObj,
        aceptaPromos: aceptaPromosPush
      });
      await savePushSubscription({
        cuit: cuitObj,
        pin: sesion?.pin || '',
        payload: subData
      });
      guardarEstadoPushLocal({ cuit: cuitObj, endpoint: subData.endpoint });
      setEstadoPushApp(obtenerEstadoPush(cuitObj));
      mostrarToast('¡Avisos activados en este celular!');
    } catch (err) {
      setEstadoPushApp(obtenerEstadoPush(cuitObj));
      mostrarToast(
        err?.message || 'No se pudieron activar los avisos en este dispositivo.',
        'error'
      );
    } finally {
      setActivandoPushApp(false);
    }
  };

  const handleTogglePromosPush = async () => {
    const cuitObj = sesion?.cuit || portalData?.cliente?.CUIT || '';
    if (!cuitObj || guardandoPrefPromos) return;
    const siguiente = !aceptaPromosPush;
    setAceptaPromosPush(siguiente);
    guardarPreferenciaPromosPush(cuitObj, siguiente);
    setGuardandoPrefPromos(true);
    try {
      if (estadoPushApp.suscriptoEnEsteCelular || estadoPushApp.endpointGuardado) {
        await savePushSubscription({
          cuit: cuitObj,
          pin: sesion?.pin || '',
          payload: {
            cuit: cuitObj,
            endpoint: estadoPushApp.endpointGuardado || '',
            soloPreferencia: true,
            aceptaPromos: siguiente
          }
        });
      }
      mostrarToast(
        siguiente
          ? 'Vas a recibir promociones y novedades del estudio.'
          : 'Promociones desactivadas. Seguís recibiendo VEP y facturas.'
      );
    } catch {
      mostrarToast('Preferencia guardada en este celular.');
    } finally {
      setGuardandoPrefPromos(false);
    }
  };
  const [privacidadAceptada, setPrivacidadAceptada] = useState(() => {
    const saved = leerJsonSeguro(PRIVACY_CONSENT_STORAGE_KEY, null);
    return Boolean(saved?.accepted && saved?.version === PRIVACY_POLICY_VERSION);
  });

  // Biometría / PIN del celular (WebAuthn)
  const [biometriaDisponible, setBiometriaDisponible] = useState(false);
  const [motivoSinBiometria, setMotivoSinBiometria] = useState('');
  const [perfilBiometrico, setPerfilBiometrico] = useState(() => obtenerPerfilBiometrico());
  const [activandoBiometria, setActivandoBiometria] = useState(false);
  const [bannerBiometriaOculto, setBannerBiometriaOculto] = useState(false);

  useEffect(() => {
    verificarDisponibilidadBiometria().then(({ disponible, motivo }) => {
      setBiometriaDisponible(disponible);
      setMotivoSinBiometria(motivo || '');
    });
  }, []);

  const mpCallbackConsumidoRef = useRef(false);
  useEffect(() => {
    if (mpCallbackConsumidoRef.current) return;
    if (!parametrosUrl.mpParam) return;
    mpCallbackConsumidoRef.current = true;
    setTabActiva('ventas');
    setVentasSubTabExterna('caja');
    setVentasSubTabNonce((n) => n + 1);
    if (parametrosUrl.mpParam === 'connected') {
      mostrarToast('Mercado Pago conectado. Ya podés traer tus cobros para revisar.', 'exito');
    } else if (parametrosUrl.mpParam === 'error') {
      mostrarToast(
        parametrosUrl.mpReasonParam
          ? `No se pudo conectar Mercado Pago (${parametrosUrl.mpReasonParam}).`
          : 'No se pudo completar la conexión con Mercado Pago.',
        'error'
      );
    }
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('mp');
      cleanUrl.searchParams.delete('mp_reason');
      cleanUrl.searchParams.delete('mp_sandbox');
      window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
    } catch {
      // ignorar si history no está disponible
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parametrosUrl.mpParam, parametrosUrl.mpReasonParam]);

  const registrarConsentimientoPrivacidad = (aceptado) => {
    setPrivacidadAceptada(aceptado);
    if (aceptado) {
      guardarJsonSeguro(PRIVACY_CONSENT_STORAGE_KEY, {
        accepted: true,
        version: PRIVACY_POLICY_VERSION,
        timestamp: new Date().toISOString()
      });
    } else {
      eliminarStorageSeguro(PRIVACY_CONSENT_STORAGE_KEY);
    }
  };

  const mostrarToast = (mensaje, tipo = 'exito', accion = null, duracionCustomMs = null) => {
    setNotificacion({ mensaje, tipo, accion });
    const duracion = Number(duracionCustomMs) > 0 ? Number(duracionCustomMs) : accion ? 9000 : 4000;
    setTimeout(() => {
      setNotificacion((actual) => (actual?.mensaje === mensaje ? null : actual));
    }, duracion);
  };

  const expulsarPorSuspension = (infoSusp, cuitIntentado = '') => {
    sesionEpochRef.current += 1;
    peticionPortalEnCursoRef.current = null;
    peticionCuitEnCursoRef.current = '';
    verificacionInicialPromesa = null;
    limpiarParametroDemoUrl();
    desactivarSesionDemoSessionStorage();
    limpiarCacheDemoResidual();
    limpiarSnapshotPortal(cuitIntentado || sesion?.cuit);
    eliminarStorageSeguro(SESSION_KEY);
    setSesion(null);
    setPortalData(null);
    setCargando(false);
    setSincronizandoFondo(false);
    setVerificandoSesionInicial(false);
    setTabActiva('inicio');
    setErrorLogin('');
    setPlanBloqueadoInfo(null);
    setSuspensionInfo({
      suspendido: true,
      estado: infoSusp?.estado || 'Suspendido',
      titulo:
        infoSusp?.titulo ||
        'Suspensión temporal. Comunicate con GR Estudio Impositivo Digital para regularizar tu situación.',
      motivo: String(infoSusp?.motivo || '').trim(),
      cuit: cleanCUIT(cuitIntentado || sesion?.cuit || '')
    });
  };

  const expulsarPorSinPlan = (infoPlan, cuitIntentado = '') => {
    sesionEpochRef.current += 1;
    peticionPortalEnCursoRef.current = null;
    peticionCuitEnCursoRef.current = '';
    verificacionInicialPromesa = null;
    limpiarParametroDemoUrl();
    desactivarSesionDemoSessionStorage();
    limpiarCacheDemoResidual();
    limpiarSnapshotPortal(cuitIntentado || sesion?.cuit);
    eliminarStorageSeguro(SESSION_KEY);
    setSesion(null);
    setPortalData(null);
    setCargando(false);
    setSincronizandoFondo(false);
    setVerificandoSesionInicial(false);
    setTabActiva('inicio');
    setErrorLogin('');
    setSuspensionInfo(null);
    setPlanBloqueadoInfo({
      sinPlanHabilitado: true,
      estadoPlan: infoPlan?.estadoPlan || 'SIN_PLAN',
      planRaw: infoPlan?.planRaw || 'SIN_PLAN',
      clienteNombre: String(infoPlan?.clienteNombre || '').trim(),
      cuit: cleanCUIT(infoPlan?.cuit || cuitIntentado || sesion?.cuit || ''),
      titulo: infoPlan?.titulo || 'Portal de Autogestión pendiente de activación',
      mensaje:
        infoPlan?.mensaje ||
        'Tu cuenta está registrada, pero aún no tenés un plan del Portal de Autogestión habilitado. Escribinos por WhatsApp para activar tu Plan Esencial, Plus o Integral.'
    });
  };

  const cargarDatosCliente = async (
    credenciales,
    { silencioso = false, esVerificacionInicial = false, refrescoFondo = false } = {}
  ) => {
    const esLinkFirmado = Boolean(
      credenciales?.urlParams?.sigParam &&
        credenciales?.urlParams?.expParam &&
        /^\d{11}$/.test(cleanCUIT(credenciales?.urlParams?.cuitParam || credenciales?.cuit)) &&
        String(credenciales?.urlParams?.chatIdParam || credenciales?.pin || '').trim()
    );

    if (!esLinkFirmado && !tieneCredencialesValidas(credenciales)) {
      const msgValidacion =
        'Ingresá un CUIT válido de exactamente 11 dígitos numéricos y un PIN de acceso no vacío.';
      setErrorLogin(msgValidacion);
      if (!silencioso && !esVerificacionInicial) mostrarToast(msgValidacion, 'error');
      return false;
    }

    const cuitNormalizado = cleanCUIT(
      esLinkFirmado ? credenciales.urlParams.cuitParam || credenciales.cuit : credenciales.cuit
    );
    const pinNormalizado = String(
      esLinkFirmado ? credenciales.urlParams.chatIdParam || credenciales.pin : credenciales.pin
    ).trim();

    const intentoEsDemo = Boolean(
      credenciales?.isDemo || esCredencialDemoReservada(cuitNormalizado, pinNormalizado)
    );
    if (!intentoEsDemo && !USE_MOCK_DATA) {
      desactivarSesionDemoSessionStorage();
      limpiarCacheDemoResidual();
    }

    // Solo reutilizar una promesa en curso si corresponde exactamente al MISMO CUIT
    if (
      peticionPortalEnCursoRef.current &&
      peticionCuitEnCursoRef.current === cuitNormalizado
    ) {
      return peticionPortalEnCursoRef.current;
    }

    // Si cambia el CUIT respecto al cliente cargado en memoria, purgar todo estado previo de inmediato
    const cuitEnMemoria = cleanCUIT(portalData?.cliente?.CUIT || sesion?.cuit || '');
    if (cuitEnMemoria && cuitEnMemoria !== cuitNormalizado) {
      sesionEpochRef.current += 1;
      peticionPortalEnCursoRef.current = null;
      peticionCuitEnCursoRef.current = '';
      verificacionInicialPromesa = null;
      limpiarCacheDemoResidual();
      limpiarSnapshotPortal(cuitEnMemoria);
      setPortalData(null);
      setSesion(null);
      eliminarStorageSeguro(SESSION_KEY);
      setTabActiva('inicio');
      setBannerBiometriaOculto(false);
    }

    const epochPeticion = sesionEpochRef.current;

    if (refrescoFondo) {
      setSincronizandoFondo(true);
    } else if (!silencioso) {
      setCargando(true);
      setSuspensionInfo(null);
      setPlanBloqueadoInfo(null);
    }
    if (!refrescoFondo) {
      setErrorLogin('');
    }
    const ejecutarCarga = (async () => {
    try {
      const data = await getPortalData({
        ...credenciales,
        cuit: cuitNormalizado,
        pin: pinNormalizado
      });

      // Descartar respuesta obsoleta si la sesión se cerró o cambió de CUIT mientras viajaba
      if (epochPeticion !== sesionEpochRef.current) {
        return false;
      }

      // Bloqueo y expulsión inmediata si el cliente está Suspendido o dado de Baja
      if (data && data.suspendido === true) {
        expulsarPorSuspension(data, cuitNormalizado);
        return 'suspendido';
      }

      // Bloqueo inmediato en modo real si no tiene plan del Portal habilitado (vacío, null, SIN_PLAN o INACTIVO)
      if (data && data.sinPlanHabilitado === true) {
        expulsarPorSinPlan(data, cuitNormalizado);
        return 'sin_plan';
      }

      const cuitRespuesta = cleanCUIT(data?.cliente?.CUIT);
      const pinRespuesta = String(
        pinNormalizado || data?.cliente?.PIN || data?.cliente?.Chat_ID || ''
      ).trim();
      if (!/^\d{11}$/.test(cuitRespuesta) || cuitRespuesta !== cuitNormalizado || !pinRespuesta) {
        throw new Error('No se pudieron validar las credenciales del contribuyente.');
      }

      const esDemoSesion = Boolean(
        credenciales?.isDemo ||
          data?.isDemo ||
          esCredencialDemoReservada(cuitRespuesta, pinRespuesta) ||
          USE_MOCK_DATA
      );

      // Doble verificación de seguridad en modo real (isDemo === false)
      if (!esDemoSesion) {
        const bloqueoPlan = detectarPlanNoHabilitado(data, data?.cliente || null);
        if (bloqueoPlan) {
          expulsarPorSinPlan(bloqueoPlan, cuitRespuesta);
          return 'sin_plan';
        }
      }

      setSuspensionInfo(null);
      setPlanBloqueadoInfo(null);
      setPortalData(data);
      const nuevaSesion = {
        cuit: cuitRespuesta,
        pin: pinRespuesta,
        ...(esDemoSesion ? { isDemo: true } : {})
      };
      setSesion(nuevaSesion);
      if (esDemoSesion) {
        activarSesionDemoSessionStorage();
        eliminarStorageSeguro(SESSION_KEY);
      } else {
        limpiarParametroDemoUrl();
        guardarJsonSeguro(SESSION_KEY, { cuit: cuitRespuesta, pin: pinRespuesta });
        guardarSnapshotPortal(cuitRespuesta, data);
      }
      return true;
    } catch (err) {
      if (epochPeticion !== sesionEpochRef.current) {
        return false;
      }
      if (err?.suspension?.suspendido === true) {
        expulsarPorSuspension(err.suspension, credenciales?.cuit);
        return 'suspendido';
      }
      const msg = err?.message || 'No se pudo iniciar sesión. Revisá tus datos.';
      if (!refrescoFondo) {
        setErrorLogin(msg);
      }
      if (!silencioso && !refrescoFondo && !esVerificacionInicial) mostrarToast(msg, 'error');
      return false;
    } finally {
      const esPeticionActiva =
        peticionPortalEnCursoRef.current === ejecutarCarga ||
        peticionPortalEnCursoRef.current === null;
      if (peticionPortalEnCursoRef.current === ejecutarCarga) {
        peticionPortalEnCursoRef.current = null;
        peticionCuitEnCursoRef.current = '';
      }
      if (esPeticionActiva) {
        if (refrescoFondo) setSincronizandoFondo(false);
        if (!silencioso) setCargando(false);
      }
    }
    })();

    peticionPortalEnCursoRef.current = ejecutarCarga;
    peticionCuitEnCursoRef.current = cuitNormalizado;
    return ejecutarCarga;
  };

  const handleActivarBiometria = async () => {
    if (!sesion || !clienteActual) return;
    setActivandoBiometria(true);
    try {
      const perfil = await registrarBiometriaDispositivo({
        cuit: sesion.cuit,
        pin: sesion.pin,
        nombre: clienteActual.Cliente
      });
      if (!perfil?.credentialId) {
        throw new Error('No se pudo validar la credencial biométrica.');
      }
      setPerfilBiometrico(perfil);
      setBannerBiometriaOculto(true);
      mostrarToast('¡Listo! Activaste el ingreso con huella / rostro o PIN del celular.');
    } catch (err) {
      // Nunca marcar la biometría como activa si falla o se cancela
      setPerfilBiometrico(obtenerPerfilBiometrico());
      mostrarToast(
        err?.message || 'No se pudo activar el ingreso biométrico en este dispositivo.',
        'error'
      );
    } finally {
      setActivandoBiometria(false);
    }
  };

  const handleLoginBiometrico = async () => {
    // Bloqueo estricto: solo inicia sesión si WebAuthn resuelve con verified === true
    const res = await autenticarConBiometria();
    if (!res || res.ok !== true || res.verified !== true) {
      throw new Error(
        'No se pudo validar la huella o el PIN del celular. Intentá nuevamente o ingresá con tu CUIT y PIN del estudio.'
      );
    }

    const cuitLimpio = cleanCUIT(res.cuit);
    const pinLimpio = String(res.pin || '').trim();
    if (!esCredencialDemoReservada(cuitLimpio, pinLimpio) && !USE_MOCK_DATA) {
      limpiarParametroDemoUrl();
      desactivarSesionDemoSessionStorage();
      limpiarCacheDemoResidual();
    }
    const snapshot = leerSnapshotPortal(cuitLimpio);

    // Patrón stale-while-revalidate: ingreso instantáneo (< 300ms) con snapshot sanitizado en caché
    if (snapshot && pinLimpio && !detectarPlanNoHabilitado(snapshot, snapshot?.cliente || null)) {
      setSuspensionInfo(null);
      setPlanBloqueadoInfo(null);
      setErrorLogin('');
      setPortalData(snapshot);
      setSesion({ cuit: cuitLimpio, pin: pinLimpio });
      guardarJsonSeguro(SESSION_KEY, { cuit: cuitLimpio, pin: pinLimpio });
      setTabActiva('inicio');
      setCargando(false);
      setVerificandoSesionInicial(false);
      setSincronizandoFondo(true);

      void Promise.allSettled([
        cargarDatosCliente(
          { cuit: cuitLimpio, pin: pinLimpio },
          { silencioso: true, refrescoFondo: true }
        ),
        obtenerPendientesCliente({ cuit: cuitLimpio, pin: pinLimpio }).then((pendRes) => {
          if (Array.isArray(pendRes?.pendientes)) {
            setCantidadPendientes(pendRes.pendientes.length);
          }
          if (pendRes?.totalACobrar !== undefined && pendRes?.totalACobrar !== null) {
            setTotalACobrarBackend(Number(pendRes.totalACobrar) || 0);
          }
        })
      ]);
      return;
    }

    const estadoLogin = await cargarDatosCliente({ cuit: res.cuit, pin: res.pin });
    if (estadoLogin === 'suspendido' || estadoLogin === 'sin_plan') {
      return;
    }
    if (estadoLogin !== true) {
      throw new Error('No se pudo validar tu acceso con el estudio. Ingresá con tu CUIT y PIN.');
    }
  };

  const handleEliminarBiometria = () => {
    eliminarPerfilBiometrico();
    setPerfilBiometrico(null);
    mostrarToast('Se quitó el acceso rápido biométrico de este dispositivo.');
  };

  // Verificación de sesión al abrir la app (sin destello de LoginScreen):
  // - Si existe una sesión válida guardada en localStorage (y no hay bloqueo biométrico),
  //   se valida contra el servidor mostrando LoadingOverlay ("Verificando sesión...").
  // - Si la validación falla o no hay sesión válida, se limpia localStorage y recién ahí se muestra LoginScreen.
  useEffect(() => {
    let cancelado = false;

    const verificarSesionAlInicio = async () => {
      if (verificacionInicialPromesa) {
        await verificacionInicialPromesa;
        if (!cancelado) setVerificandoSesionInicial(false);
        return;
      }

      if (debeVerificarLinkFirmado) {
        verificacionInicialPromesa = cargarDatosCliente(
          {
            cuit: parametrosUrl.cuitParam,
            pin: parametrosUrl.chatIdParam,
            urlParams: parametrosUrl
          },
          { esVerificacionInicial: true }
        );
        await verificacionInicialPromesa;
        verificacionInicialPromesa = null;
        if (!cancelado) setVerificandoSesionInicial(false);
        return;
      }

      if (parametrosUrl.demoParam) {
        verificacionInicialPromesa = cargarDatosCliente(
          {
            cuit: DEMO_RESERVED_CREDENTIALS.cuit,
            pin: DEMO_RESERVED_CREDENTIALS.pin,
            isDemo: true
          },
          { esVerificacionInicial: true }
        );
        await verificacionInicialPromesa;
        verificacionInicialPromesa = null;
        if (!cancelado) setVerificandoSesionInicial(false);
        return;
      }

      const tieneBiometriaActiva = Boolean(obtenerPerfilBiometrico());
      if (tieneBiometriaActiva && sesion?.isDemo && !portalData && !USE_MOCK_DATA) {
        desactivarSesionDemoSessionStorage();
        limpiarCacheDemoResidual();
        if (!cancelado) setSesion(null);
      }
      if (!tieneBiometriaActiva && tieneCredencialesValidas(sesion) && !portalData) {
        verificacionInicialPromesa = cargarDatosCliente(sesion, { esVerificacionInicial: true });
        const estadoLogin = await verificacionInicialPromesa;
        verificacionInicialPromesa = null;
        if (estadoLogin !== true) {
          eliminarStorageSeguro(SESSION_KEY);
          if (!cancelado) setSesion(null);
        }
        if (!cancelado) setVerificandoSesionInicial(false);
        return;
      }

      if (!cancelado) setVerificandoSesionInicial(false);
    };

    verificarSesionAlInicio();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-refresco silencioso en modo producción cada 5 minutos
  useEffect(() => {
    if (!sesion || !portalData || modoDemo) return undefined;
    const id = setInterval(() => {
      cargarDatosCliente(sesion, { silencioso: true });
    }, ESTUDIO_INFO.intervaloSincronizacionMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesion, Boolean(portalData), modoDemo]);

  const clienteActual = portalData?.cliente || null;
  const esSesionDemo = Boolean(sesion?.isDemo || portalData?.isDemo || modoDemo);
  const planCfgActual = useMemo(
    () =>
      resolvePlanConfig({
        ...(portalData || {}),
        cliente: clienteActual,
        planInfo: clienteActual?.planInfo || portalData?.planInfo || null
      }),
    [portalData, clienteActual]
  );
  const permiteWhatsappContador = isFeatureEnabled(planCfgActual, 'habilitaWhatsappContador', {
    esSesionDemo
  });
  const permiteAsistenteGr = isFeatureEnabled(planCfgActual, 'habilitaAsistenteGrIa', {
    esSesionDemo
  });
  const permiteSemaforoTopes = isFeatureEnabled(planCfgActual, 'habilitaSemaforoTopes', {
    esSesionDemo
  });
  const moraStatus = useMemo(
    () => resolveMoraStatus(portalData || clienteActual, { esSesionDemo }),
    [portalData, clienteActual, esSesionDemo]
  );
  const soloLecturaMora = moraStatus.soloLecturaMora;
  const ultimoRefreshVisibleRef = useRef(0);

  const verificarBloqueoMoraUi = (accionTexto = 'realizar esta acción') => {
    if (!esSesionDemo && soloLecturaMora) {
      mostrarToast(
        `Tu cuenta está en modo solo lectura (día 20). Regularizá tus honorarios en Mi Monotributo para ${accionTexto}.`,
        'error'
      );
      return true;
    }
    return false;
  };

  const handleIngresarModoDemo = async () => {
    await cargarDatosCliente({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      isDemo: true
    });
  };
  const urlConsultarEstudio = useMemo(() => {
    if (!clienteActual) return '';
    const telEstudio = normalizarTelefonoWhatsAppAR(
      clienteActual?.whatsappEstudio ||
        clienteActual?.telefonoEstudio ||
        ESTUDIO_INFO.whatsappContacto ||
        ''
    );
    const texto = encodeURIComponent(
      `Hola ${ESTUDIO_INFO.nombreCompleto}, soy ${clienteActual.Cliente} (CUIT ${formatCUIT(clienteActual.CUIT)}). Quería hacer una consulta sobre mi Monotributo.`
    );
    return telEstudio
      ? `https://wa.me/${telEstudio}?text=${texto}`
      : `https://wa.me/?text=${texto}`;
  }, [clienteActual]);
  const consentimientoActual = useMemo(
    () =>
      normalizarConsentimientoBackend(
        portalData?.consentimiento || portalData?.cliente?.consentimiento || null
      ),
    [portalData]
  );

  // Actualizar badge de Pendientes en segundo plano cuando ingresa el cliente
  useEffect(() => {
    const cuitCli = cleanCUIT(clienteActual?.CUIT || '');
    if (!cuitCli || consentimientoActual.requerido) {
      setCantidadPendientes(0);
      setTotalACobrarBackend(null);
      return undefined;
    }
    let cancelado = false;
    obtenerPendientesCliente({ cuit: cuitCli, pin: sesion?.pin || '' })
      .then((res) => {
        if (!cancelado) {
          if (Array.isArray(res?.pendientes)) {
            setCantidadPendientes(res.pendientes.length);
          }
          if (res?.totalACobrar !== undefined && res?.totalACobrar !== null) {
            setTotalACobrarBackend(Number(res.totalACobrar) || 0);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [clienteActual?.CUIT, sesion?.pin, consentimientoActual.requerido]);

  // Detectar archivo compartido por WhatsApp / Android (Web Share Target API)
  useEffect(() => {
    if (!clienteActual || consentimientoActual.requerido) return undefined;

    const verificarArchivoCompartido = async () => {
      const pendiente = await hayArchivoCompartidoPendiente();
      if (pendiente) {
        setGastosSubTabExterna('cargar');
        setGastosSubTabNonce((n) => n + 1);
        setTabActiva('gastos');
        setSharedFileNonce((n) => n + 1);
      }
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('shared') || url.pathname === '/share-target') {
          url.searchParams.delete('shared');
          if (url.pathname === '/share-target') url.pathname = '/';
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
      } catch {
        // Ignorar si history.replaceState no está disponible
      }
    };

    verificarArchivoCompartido();
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        verificarArchivoCompartido();
        // Refresh silencioso al volver a la pestaña (throttle 30 s) para reflejar cambios de plan o mora al instante
        if (!esSesionDemo && sesion && portalData) {
          const ahoraMs = Date.now();
          if (ahoraMs - ultimoRefreshVisibleRef.current > 30000) {
            ultimoRefreshVisibleRef.current = ahoraMs;
            void cargarDatosCliente(sesion, { silencioso: true, refrescoFondo: true });
          }
        }
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [clienteActual?.CUIT, consentimientoActual.requerido, esSesionDemo, sesion, Boolean(portalData)]);

  const handleRegistrarConsentimiento = async (datosAceptacion) => {
    if (!sesion || !clienteActual) return;
    const res = await registrarConsentimiento({
      cuit: sesion.cuit || clienteActual.CUIT,
      pin: sesion.pin,
      nombre: datosAceptacion?.nombre || clienteActual.Cliente,
      canal: datosAceptacion?.canal,
      userAgent: datosAceptacion?.userAgent,
      aceptoTerminos: true,
      aceptoPrivacidad: true,
      aceptoAutorizacion: true
    });

    const nuevoConsentimiento = normalizarConsentimientoBackend(res?.consentimiento || null);
    if (nuevoConsentimiento.requerido) {
      throw new Error(
        res?.error || 'El servidor no confirmó la vigencia del consentimiento v2.1.'
      );
    }

    setPortalData((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        consentimiento: nuevoConsentimiento,
        cliente: prev.cliente
          ? { ...prev.cliente, consentimiento: nuevoConsentimiento }
          : prev.cliente
      };
      if (!esSesionDemo) {
        guardarSnapshotPortal(sesion.cuit || clienteActual.CUIT, next);
      }
      return next;
    });
    registrarConsentimientoPrivacidad(true);
    mostrarToast(
      '¡Consentimiento v2.1 registrado correctamente! Ya podés operar en tu portal.',
      'exito',
      nuevoConsentimiento.pdfUrl
        ? {
            label: 'Descargar copia PDF',
            url: nuevoConsentimiento.pdfUrl
          }
        : {
            label: 'Ver mi copia PDF',
            onClick: () => setModalLegalPerfil(true)
          }
    );
  };

  const handleRevocarConsentimiento = async (datosRevocacion) => {
    if (!sesion || !clienteActual) return;
    setAccionGlobalMsg('Registrando revocación de consentimiento...');
    try {
      const res = await revocarConsentimiento({
        cuit: sesion.cuit || clienteActual.CUIT,
        pin: sesion.pin,
        canal: datosRevocacion?.canal,
        userAgent: datosRevocacion?.userAgent,
        motivo: datosRevocacion?.motivo
      });
      const revocado = normalizarConsentimientoBackend(
        res?.consentimiento || { estado: 'REVOCADO' }
      );
      setModalLegalPerfil(false);
      setPortalData((prev) =>
        prev
          ? {
              ...prev,
              consentimiento: revocado,
              cliente: prev.cliente ? { ...prev.cliente, consentimiento: revocado } : prev.cliente
            }
          : prev
      );
      mostrarToast(
        'Consentimiento revocado. Se notificó a GR Estudio Impositivo Digital.',
        'exito'
      );
    } finally {
      setAccionGlobalMsg('');
    }
  };

  // Sincronizar unidades de explotación, movimientos del Cuaderno y préstamos del cliente
  useEffect(() => {
    if (!clienteActual) {
      setUnidades([]);
      setUnidadActivaId('');
      setMovimientosCuaderno([]);
      setPrestamosActivos([]);
      setGastosFijos([]);
      setGastoFijoPrecargado(null);
      setHistorialArcaImportado([]);
      return;
    }
    const listaU =
      !esSesionDemo && Array.isArray(portalData?.unidadesCore) && portalData.unidadesCore.length > 0
        ? portalData.unidadesCore
        : leerUnidadesCliente(clienteActual, { isDemo: esSesionDemo });
    setUnidades(listaU);
    setUnidadActivaId((prev) =>
      listaU.some((u) => u.id === prev)
        ? prev
        : listaU.find((u) => u.esPrincipal)?.id || listaU[0]?.id || 'U-1'
    );
    if (!esSesionDemo && Array.isArray(portalData?.cajaCoreMovimientos)) {
      setMovimientosCuaderno(portalData.cajaCoreMovimientos);
    } else {
      setMovimientosCuaderno(
        leerMovimientosCuaderno(clienteActual.CUIT, { isDemo: esSesionDemo })
      );
    }
    setPrestamosActivos(
      leerPrestamosCliente(clienteActual.CUIT, { isDemo: esSesionDemo })
    );
    setGastosFijos(
      leerGastosFijosCliente(clienteActual.CUIT, { isDemo: esSesionDemo })
    );
  }, [clienteActual, esSesionDemo, portalData?.cajaCoreMovimientos, portalData?.unidadesCore]);

  const unidadActiva = useMemo(
    () => unidades.find((u) => u.id === unidadActivaId) || unidades[0] || null,
    [unidades, unidadActivaId]
  );

  const cargarHistorialArca = async (cuitOverride = '', pinOverride = '', demoOverride = null) => {
    const cuitObj = cleanCUIT(cuitOverride || sesion?.cuit || clienteActual?.CUIT || '');
    if (!cuitObj) {
      setHistorialArcaImportado([]);
      return;
    }
    const isDemoEff = demoOverride === null ? esSesionDemo : Boolean(demoOverride);
    const res = await obtenerHistorialArcaFacturas({
      cuit: cuitObj,
      pin: pinOverride || sesion?.pin || '',
      isDemo: isDemoEff
    });
    if (res?.ok) {
      setHistorialArcaImportado(Array.isArray(res.comprobantes) ? res.comprobantes : []);
    }
  };

  useEffect(() => {
    if (!clienteActual?.CUIT) {
      setHistorialArcaImportado([]);
      return undefined;
    }
    let cancelado = false;
    obtenerHistorialArcaFacturas({
      cuit: clienteActual.CUIT,
      pin: sesion?.pin || '',
      isDemo: esSesionDemo
    })
      .then((res) => {
        if (!cancelado && res?.ok) {
          setHistorialArcaImportado(Array.isArray(res.comprobantes) ? res.comprobantes : []);
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [clienteActual?.CUIT, sesion?.pin, esSesionDemo]);

  const ventasUnificadas = useMemo(
    () =>
      fusionarVentasConHistorialArca(
        portalData?.ventas || [],
        historialArcaImportado,
        clienteActual?.CUIT || ''
      ),
    [portalData?.ventas, historialArcaImportado, clienteActual?.CUIT]
  );

  const clienteConHistorial12m = useMemo(() => {
    if (!clienteActual) return null;
    const tieneListaUnificada =
      (Array.isArray(historialArcaImportado) && historialArcaImportado.length > 0) ||
      (Array.isArray(ventasUnificadas) && ventasUnificadas.length > 0);
    if (!tieneListaUnificada) {
      return clienteActual;
    }
    // Usar el total neto real recalculado de los últimos 12 meses (sin Math.max que ocultaría bajas por NC C)
    const resumen12m = calcularResumen12MesesUnificado(ventasUnificadas);
    return {
      ...clienteActual,
      Total_Ventas_Facturadas: resumen12m.total12Meses
    };
  }, [clienteActual, historialArcaImportado, ventasUnificadas]);

  // Cálculos 100% REALES (nunca reciben ni mezclan montos del Simulador)
  const calculosReales = useMemo(() => {
    return calcularEstadoMonotributo(clienteConHistorial12m, 0, 0);
  }, [clienteConHistorial12m]);

  const reglasMixtas = useMemo(() => {
    if (!clienteConHistorial12m) return null;
    return calcularReglasCruzadasMixtas({
      cliente: clienteConHistorial12m,
      unidades,
      ventas: ventasUnificadas,
      comprasGastos: portalData?.comprasGastos || [],
      movimientosCuaderno
    });
  }, [clienteConHistorial12m, unidades, ventasUnificadas, portalData?.comprasGastos, movimientosCuaderno]);

  const tableroDiaGlobal = useMemo(
    () => calcularTableroDia(movimientosCuaderno),
    [movimientosCuaderno]
  );

  const resumenFinancieroActual = useMemo(() => {
    if (!clienteConHistorial12m) return null;
    return calcularResumenFinancieroInicio({
      cliente: clienteConHistorial12m,
      ventas: ventasUnificadas,
      comprasGastos: portalData?.comprasGastos || [],
      movimientosCuaderno,
      prestamosActivos,
      gastosFijos,
      pendientesACobrarBackend: totalACobrarBackend,
      hasComercio: unidades.some((u) => u.tipo === 'COMERCIO')
    });
  }, [
    clienteConHistorial12m,
    ventasUnificadas,
    portalData?.comprasGastos,
    movimientosCuaderno,
    prestamosActivos,
    gastosFijos,
    totalACobrarBackend,
    unidades
  ]);

  const subTabActualAsistente =
    tabActiva === 'ventas'
      ? ventasSubTabExterna
      : tabActiva === 'gastos'
        ? gastosSubTabExterna
        : tabActiva === 'monotributo'
          ? monotributoSubTabExterna
          : '';

  const contextoAsistenteApp = useMemo(() => {
    if (!clienteActual) return null;
    return construirContextoAsistenteApp({
      cliente: clienteActual,
      planInfo: clienteActual?.planInfo || null,
      calculos: calculosReales,
      reglasMixtas,
      unidades,
      resumenFinanciero: resumenFinancieroActual,
      alertasArca: portalData?.alertasArca || [],
      solicitudesDocumentos: portalData?.solicitudesTramites || [],
      activeTab: tabActiva,
      subTab: subTabActualAsistente,
      esSesionDemo
    });
  }, [
    clienteActual,
    calculosReales,
    reglasMixtas,
    unidades,
    resumenFinancieroActual,
    portalData?.alertasArca,
    portalData?.solicitudesTramites,
    tabActiva,
    subTabActualAsistente,
    esSesionDemo
  ]);

  useEffect(() => {
    if (tabActiva !== 'inicio') {
      setModalHijoAbierto(false);
    }
  }, [tabActiva]);

  const alertasNoLeidas = useMemo(
    () => (portalData?.alertasArca || []).filter((a) => !a.leida).length,
    [portalData]
  );

  const alertasAccionables = useMemo(() => {
    const lista = [];
    if (tableroDiaGlobal.sinFacturarDigitalesCount > 0) {
      const n = tableroDiaGlobal.sinFacturarDigitalesCount;
      lista.push({
        id: 'digitales',
        tipo: 'digitales',
        severidad: 'media',
        titulo: `${n} ${n === 1 ? 'cobro digital sin facturar' : 'cobros digitales sin facturar'}`,
        subtitulo: 'Conviene emitir Factura C desde Caja',
        tab: 'ventas',
        subTab: 'caja'
      });
    }
    if (tableroDiaGlobal.fiadosPendientesCount > 0) {
      const n = tableroDiaGlobal.fiadosPendientesCount;
      lista.push({
        id: 'fiados',
        tipo: 'fiados',
        severidad: 'media',
        titulo: `${n} ${n === 1 ? 'fiado por cobrar' : 'fiados por cobrar'} (${formatARS(tableroDiaGlobal.fiadosTotalMonto)})`,
        subtitulo: 'Registrá el cobro apenas te paguen',
        tab: 'ventas',
        subTab: 'fiados'
      });
    }
    if (reglasMixtas?.radar?.alertaActividadSecundariaSupera) {
      lista.push({
        id: 'radar-secundaria',
        tipo: 'radar',
        severidad: 'alta',
        titulo: 'Tu actividad secundaria está superando a la principal',
        subtitulo: `Comercio ${reglasMixtas.radar.porcentajeComercio}% vs Servicios ${reglasMixtas.radar.porcentajeServicios}%`,
        tab: 'monotributo',
        subTab: 'cuanto'
      });
    }
    if (reglasMixtas?.art20?.alertaExclusion) {
      lista.push({
        id: 'art20-excl',
        tipo: 'critica',
        severidad: 'alta',
        titulo: `Tus gastos superan el tope permitido`,
        subtitulo: 'Revisá urgente tu situación con GR Estudio',
        tab: 'monotributo',
        subTab: 'cuanto'
      });
    } else if (reglasMixtas?.art20?.alertaPreventiva) {
      lista.push({
        id: 'art20-prev',
        tipo: 'preventiva',
        severidad: 'media',
        titulo: `Gastos al ${reglasMixtas.art20.porcentajeConsumido.toFixed(0)}% del límite anual`,
        subtitulo: 'Acercándote al tope permitido de compras',
        tab: 'monotributo',
        subTab: 'cuanto'
      });
    }
    if (reglasMixtas?.parametrosFisicos?.alertaParametrosFisicos) {
      lista.push({
        id: 'fisicos',
        tipo: 'critica',
        severidad: 'alta',
        titulo: `Parámetros físicos superan Cat. ${reglasMixtas.categoriaActual}`,
        subtitulo: `Requiere al menos ${reglasMixtas.parametrosFisicos.categoriaMinimaFisicos}`,
        tab: 'monotributo',
        subTab: 'actividad'
      });
    }
    if (alertasNoLeidas > 0) {
      lista.push({
        id: 'arca-buzon',
        tipo: 'arca',
        severidad: 'media',
        titulo: `${alertasNoLeidas} ${alertasNoLeidas === 1 ? 'aviso nuevo' : 'avisos nuevos'} de ARCA / Estudio`,
        subtitulo: 'Revisá tu buzón en Mi Monotributo',
        tab: 'monotributo',
        subTab: 'cuota'
      });
    }
    return lista;
  }, [tableroDiaGlobal, reglasMixtas, alertasNoLeidas]);

  // Notificar al estudio cuando la actividad secundaria supera a la principal
  useEffect(() => {
    if (!clienteActual || esSesionDemo) return;
    if (!reglasMixtas?.radar?.alertaActividadSecundariaSupera) return;
    const clave = `${cleanCUIT(clienteActual.CUIT)}-${reglasMixtas.radar.actividadDominanteReal}`;
    if (alertaRadarEnviadaRef.current === clave) return;
    alertaRadarEnviadaRef.current = clave;
    void notificarAlertaEstudio({
      cuit: sesion?.cuit || clienteActual.CUIT,
      pin: sesion?.pin || '',
      payload: {
        tipoAlerta: 'ACTIVIDAD_SECUNDARIA_SUPERA_PRINCIPAL',
        unidadExplotacion: unidadActiva?.nombreComercial || '',
        tipoUnidad: reglasMixtas.radar.actividadDominanteReal,
        porcentajeComercio: reglasMixtas.radar.porcentajeComercio,
        porcentajeServicios: reglasMixtas.radar.porcentajeServicios,
        detalle: reglasMixtas.radar.mensajeAlertaRadar
      }
    }).catch(() => {});
  }, [clienteActual, esSesionDemo, reglasMixtas, sesion?.cuit, sesion?.pin, unidadActiva?.nombreComercial]);

  const handleCerrarSesion = () => {
    sesionEpochRef.current += 1;
    peticionPortalEnCursoRef.current = null;
    peticionCuitEnCursoRef.current = '';
    verificacionInicialPromesa = null;
    limpiarParametroDemoUrl();
    desactivarSesionDemoSessionStorage();
    limpiarCacheDemoResidual();
    limpiarSnapshotPortal(sesion?.cuit || clienteActual?.CUIT);
    limpiarTodosSnapshotsPortal();
    eliminarStorageSeguro(SESSION_KEY);
    setSesion(null);
    setPortalData(null);
    setHistorialArcaImportado([]);
    setModalImportarArcaAbierto(false);
    setSuspensionInfo(null);
    setPlanBloqueadoInfo(null);
    setCargando(false);
    setSincronizandoFondo(false);
    setTabActiva('inicio');
    setBannerBiometriaOculto(false);
    setErrorLogin('');
    mostrarToast('Sesión cerrada correctamente.');
  };

  const handleRefrescar = async () => {
    if (!sesion) return;
    setAccionGlobalMsg('Actualizando datos...');
    try {
      const estadoLogin = await cargarDatosCliente(sesion);
      if (estadoLogin === true) mostrarToast('Datos actualizados.');
    } finally {
      setAccionGlobalMsg('');
    }
  };

  const handleAgregarMovimientoCuaderno = async (data) => {
    if (!clienteActual) return null;
    if (verificarBloqueoMoraUi('anotar movimientos en caja')) return null;

    if (!esSesionDemo) {
      const resCore = await registrarMovimientoCuaderno({
        cuit: sesion?.cuit || clienteActual.CUIT,
        pin: sesion?.pin || '',
        payload: data,
        isDemo: false,
        usarCoreCaja: true
      });
      if (!resCore?.ok && (resCore?.status === 403 || resCore?.status === 401 || resCore?.status === 400)) {
        const errMsg = resCore?.error || 'No se pudo registrar el movimiento en Caja Rápida.';
        mostrarToast(errMsg, 'error');
        throw new Error(errMsg);
      }
      const coreUuid = String(resCore?.movimiento?.id || '').trim();
      const { nuevo, movimientos } = agregarMovimientoCuaderno(
        clienteActual.CUIT,
        coreUuid ? { ...data, id: coreUuid, coreId: coreUuid, coreCajaId: coreUuid } : data,
        { isDemo: false }
      );
      const nuevoConCore = coreUuid
        ? { ...nuevo, id: coreUuid, coreId: coreUuid, coreCajaId: coreUuid }
        : nuevo;
      const movimientosConCore = coreUuid
        ? movimientos.map((m) =>
            m.id === nuevo.id ? { ...m, id: coreUuid, coreId: coreUuid, coreCajaId: coreUuid } : m
          )
        : movimientos;
      setMovimientosCuaderno(movimientosConCore);
      mostrarToast(
        nuevoConCore.estadoFiscal === 'FIADO_PENDIENTE'
          ? `Fiado anotado (${formatARS(nuevoConCore.importe)}) en Pendientes.`
          : `Venta anotada: ${formatARS(nuevoConCore.importe)} (${nuevoConCore.medioCobro}).`
      );
      return nuevoConCore;
    }

    const { nuevo, movimientos } = agregarMovimientoCuaderno(clienteActual.CUIT, data, {
      isDemo: true
    });
    setMovimientosCuaderno(movimientos);
    mostrarToast(
      nuevo.estadoFiscal === 'FIADO_PENDIENTE'
        ? `Fiado anotado (${formatARS(nuevo.importe)}) en Pendientes.`
        : `Venta anotada: ${formatARS(nuevo.importe)} (${nuevo.medioCobro}).`
    );
    return nuevo;
  };

  const handleCobrarFiadoCuaderno = async (movId, medioCobroReal) => {
    if (!clienteActual) return null;
    const res = cobrarFiadoCuaderno(clienteActual.CUIT, movId, medioCobroReal, {
      isDemo: esSesionDemo
    });
    setMovimientosCuaderno(res.movimientos);
    mostrarToast(
      `Cobro registrado en Caja de Hoy (${medioCobroReal}).`
    );
    if (res.movimiento) {
      void registrarMovimientoCuaderno({
        cuit: sesion?.cuit || clienteActual.CUIT,
        pin: sesion?.pin || '',
        payload: { ...res.movimiento, accionCuaderno: 'COBRO_FIADO' },
        isDemo: esSesionDemo,
        usarCoreCaja: !esSesionDemo
      }).catch(() => {});
    }
    return res;
  };

  const handleMarcarMovimientosFacturados = (ids = [], facturaInfo = {}) => {
    if (!clienteActual || !Array.isArray(ids) || ids.length === 0) return;
    const actualizados = marcarMovimientosFacturados(clienteActual.CUIT, ids, facturaInfo, {
      isDemo: esSesionDemo
    });
    setMovimientosCuaderno(actualizados);
  };

  const handleMarcarMovimientosFacturaPedida = (ids = [], info = {}) => {
    if (!clienteActual || !Array.isArray(ids) || ids.length === 0) return;
    const actualizados = marcarMovimientosFacturaPedida(clienteActual.CUIT, ids, info, {
      isDemo: esSesionDemo
    });
    setMovimientosCuaderno(actualizados);
  };

  const handleLiberarMovimientoFacturaPedida = (movId) => {
    if (!clienteActual || !movId) return { ok: false };
    const res = liberarMovimientoFacturaPedida(clienteActual.CUIT, movId, {
      isDemo: esSesionDemo
    });
    if (res?.ok) {
      setMovimientosCuaderno(res.movimientos);
      mostrarToast('Venta destrabada: volvió a "sin facturar" para que puedas volver a enviarla.');
    } else if (res?.error) {
      mostrarToast(res.error, 'error');
    }
    return res;
  };

  const handleReconciliarMovimientosCuaderno = (ventasLista = []) => {
    if (!clienteActual || !Array.isArray(ventasLista) || ventasLista.length === 0) return;
    const { movimientos: actualizados, cambios } = reconciliarMovimientosConVentasArca(
      clienteActual.CUIT,
      ventasLista,
      { isDemo: esSesionDemo }
    );
    if (cambios > 0) {
      setMovimientosCuaderno(actualizados);
    }
  };

  const handleMarcarMovimientosAnulacionPedida = (ref = {}) => {
    if (!clienteActual) return;
    const { movimientos: actualizados, cambios } = marcarMovimientosAnulacionPedida(
      clienteActual.CUIT,
      ref,
      { isDemo: esSesionDemo }
    );
    if (cambios > 0) setMovimientosCuaderno(actualizados);
  };

  const handleMarcarMovimientosAnuladosNc = (ref = {}) => {
    if (!clienteActual) return;
    const { movimientos: actualizados, cambios } = marcarMovimientosAnuladosPorNc(
      clienteActual.CUIT,
      ref,
      { isDemo: esSesionDemo }
    );
    if (cambios > 0) setMovimientosCuaderno(actualizados);
  };

  const handleLiberarMovimientosAnulacionPedida = (ref = {}) => {
    if (!clienteActual) return;
    const { movimientos: actualizados, cambios } = liberarMovimientosAnulacionPedida(
      clienteActual.CUIT,
      ref,
      { isDemo: esSesionDemo }
    );
    if (cambios > 0) setMovimientosCuaderno(actualizados);
  };

  const handleCerrarCajaDiaria = async (resumen) => {
    if (!clienteActual) return null;
    if (verificarBloqueoMoraUi('cerrar la caja diaria')) return null;
    let errorRemoto = null;
    try {
      await cerrarCajaDiaria({
        cuit: sesion?.cuit || clienteActual.CUIT,
        pin: sesion?.pin || '',
        payload: resumen,
        isDemo: esSesionDemo
      });
    } catch (err) {
      errorRemoto = err;
    }
    const { cierre, movimientos: actualizados } = registrarCierreCajaLocal(
      clienteActual.CUIT,
      resumen,
      {
        isDemo: esSesionDemo,
        observacion: resumen?.observacion,
        diferenciaArqueo: resumen?.diferenciaArqueo,
        sincronizadoEstudio: !errorRemoto
      }
    );
    setMovimientosCuaderno(actualizados);
    mostrarToast(
      esSesionDemo
        ? `${DEMO_SIMULATED_ACTION_MESSAGE} · Caja cerrada ${cierre.horaCierre}.`
        : errorRemoto
          ? `Caja cerrada localmente (${cierre.horaCierre} · ${formatARS(cierre.totalNetoCaja)}). Pendiente de sincronizar con el estudio.`
          : `Caja cerrada (${cierre.horaCierre} · ${cierre.unidadExplotacion} · ${formatARS(cierre.totalNetoCaja)}).`
    );
    return cierre;
  };

  const handleReabrirCajaDiaria = (fechaISO, unidadId) => {
    if (!clienteActual) return null;
    const { movimientos: actualizados } = reabrirCajaLocal(
      clienteActual.CUIT,
      fechaISO,
      unidadId,
      { isDemo: esSesionDemo }
    );
    setMovimientosCuaderno(actualizados);
    mostrarToast('Caja reabierta. Ya podés seguir cargando ventas del día.');
    return actualizados;
  };

  const handleAgregarAjusteEfectivoCuaderno = async (data) => {
    if (!clienteActual) return null;
    const descripcionAjuste = String(data?.descripcion || data?.detalle || '').trim();
    const { nuevo, movimientos } = agregarAjusteEfectivoCuaderno(
      clienteActual.CUIT,
      {
        ...data,
        descripcion: descripcionAjuste,
        detalle: descripcionAjuste,
        unidadId: data?.unidadId || unidadActiva?.coreUnidadId || unidadActiva?.id || ''
      },
      { isDemo: esSesionDemo }
    );
    setMovimientosCuaderno(movimientos);
    mostrarToast(
      nuevo.subtipoAjuste === 'RETIRO_CAJA'
        ? `Retiro de efectivo anotado: -${formatARS(nuevo.importe)}.`
        : `Ingreso de cambio anotado: +${formatARS(nuevo.importe)}.`
    );
    try {
      const apiRes = await registrarMovimientoCuaderno({
        cuit: sesion?.cuit || clienteActual.CUIT,
        pin: sesion?.pin || '',
        payload: { ...nuevo, accionCuaderno: 'AJUSTE_EFECTIVO' },
        isDemo: esSesionDemo,
        usarCoreCaja: !esSesionDemo
      });
      if (!esSesionDemo && apiRes?.movimiento?.id) {
        const coreId = apiRes.movimiento.id;
        setMovimientosCuaderno((prev) => {
          const updated = prev.map((m) =>
            m.id === nuevo.id ? { ...m, coreId, coreCajaId: coreId } : m
          );
          guardarMovimientosCuaderno(clienteActual.CUIT, updated, { isDemo: false });
          return updated;
        });
      }
    } catch (err) {
      if (!esSesionDemo) {
        mostrarToast(err?.message || 'No se pudo guardar el ajuste en el servidor.', 'error');
      }
    }
    return nuevo;
  };

  const handleEditarMovimientoCuaderno = async (movId, cambios) => {
    if (!clienteActual) return { ok: false };
    const prevMov = movimientosCuaderno.find((m) => m.id === movId || m.coreId === movId);
    const cambiosNorm = {
      ...cambios,
      ...(cambios?.descripcion !== undefined || cambios?.detalle !== undefined
        ? {
            descripcion: String(cambios.descripcion ?? cambios.detalle ?? '').trim(),
            detalle: String(cambios.descripcion ?? cambios.detalle ?? '').trim()
          }
        : {})
    };
    const res = editarMovimientoCuaderno(clienteActual.CUIT, movId, cambiosNorm, {
      isDemo: esSesionDemo
    });
    if (!res.ok) {
      mostrarToast(res.error || 'No se pudo editar el movimiento.', 'error');
      return res;
    }
    setMovimientosCuaderno(res.movimientos);
    mostrarToast('Movimiento de caja actualizado.');
    if (res.movimiento) {
      const coreId =
        res.movimiento.coreId || res.movimiento.coreCajaId || prevMov?.coreId || prevMov?.coreCajaId || movId;
      void registrarMovimientoCuaderno({
        cuit: sesion?.cuit || clienteActual.CUIT,
        pin: sesion?.pin || '',
        payload: { ...res.movimiento, coreId, accionCuaderno: 'EDITAR' },
        isDemo: esSesionDemo,
        usarCoreCaja: !esSesionDemo
      }).catch((err) => {
        if (!esSesionDemo) {
          mostrarToast(err?.message || 'No se pudo sincronizar la edición en Caja.', 'error');
        }
      });
    }
    return res;
  };

  const handleEliminarMovimientoCuaderno = async (movId) => {
    if (!clienteActual) return { ok: false };
    const prevMov = movimientosCuaderno.find((m) => m.id === movId || m.coreId === movId);
    const res = eliminarMovimientoCuaderno(clienteActual.CUIT, movId, {
      isDemo: esSesionDemo
    });
    if (!res.ok) {
      mostrarToast(res.error || 'No se pudo eliminar el movimiento.', 'error');
      return res;
    }
    setMovimientosCuaderno(res.movimientos);
    mostrarToast('Movimiento eliminado de Caja Rápida.');
    const coreId = prevMov?.coreId || prevMov?.coreCajaId || movId;
    void registrarMovimientoCuaderno({
      cuit: sesion?.cuit || clienteActual.CUIT,
      pin: sesion?.pin || '',
      payload: { id: movId, coreId, accionCuaderno: 'ELIMINAR' },
      isDemo: esSesionDemo,
      usarCoreCaja: !esSesionDemo
    }).catch((err) => {
      if (!esSesionDemo) {
        mostrarToast(err?.message || 'No se pudo eliminar el movimiento en el servidor.', 'error');
      }
    });
    return res;
  };

  const handleNotificarAlertaEstudio = async (alertaPayload) => {
    if (!clienteActual) return;
    if (verificarBloqueoMoraUi('enviar avisos al estudio')) return;
    void notificarAlertaEstudio({
      cuit: sesion?.cuit || clienteActual.CUIT,
      pin: sesion?.pin || '',
      payload: alertaPayload,
      isDemo: esSesionDemo
    }).catch(() => {});
  };

  const handleAgregarPrestamo = (nuevoPrestamo) => {
    if (!clienteActual || !nuevoPrestamo) return;
    const actualizados = [nuevoPrestamo, ...prestamosActivos];
    guardarPrestamosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setPrestamosActivos(actualizados);
    mostrarToast(
      nuevoPrestamo.registrarIngresoEnCaja
        ? `Préstamo "${nuevoPrestamo.nombre}" guardado y sumado a ${
            nuevoPrestamo.medioIngreso === 'EFECTIVO' ? 'Efectivo en caja' : 'Banco / Billetera'
          }.`
        : `Préstamo "${nuevoPrestamo.nombre}" guardado en tu seguimiento.`
    );
  };

  const handleRegistrarPagoCuota = (prestamoId, datosPago) => {
    if (!clienteActual) return;
    let errorPago = '';
    const actualizados = prestamosActivos.map((p) => {
      if (p.id !== prestamoId) return p;
      const res = registrarPagoCuotaPrestamo(p, datosPago);
      if (!res.ok) {
        errorPago = res.error || 'No se pudo registrar el pago.';
        return p;
      }
      return res.prestamo;
    });
    if (errorPago) {
      mostrarToast(errorPago, 'error');
      return;
    }
    guardarPrestamosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setPrestamosActivos(actualizados);
    mostrarToast('Cuota registrada y descontada de tu saldo.');
  };

  const handleDeshacerPagoCuota = (prestamoId, mesKey) => {
    if (!clienteActual) return;
    const actualizados = prestamosActivos.map((p) => {
      if (p.id !== prestamoId) return p;
      const res = deshacerPagoCuotaMes(p, mesKey);
      return res.ok ? res.prestamo : p;
    });
    guardarPrestamosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setPrestamosActivos(actualizados);
    mostrarToast('Pago de cuota revertido.');
  };

  const handleEliminarPrestamo = (prestamoId) => {
    if (!clienteActual) return;
    const actualizados = prestamosActivos.filter((p) => p.id !== prestamoId);
    guardarPrestamosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setPrestamosActivos(actualizados);
    mostrarToast('Préstamo eliminado del seguimiento.');
  };

  const handleAgregarGastoFijo = (datosGasto) => {
    if (!clienteActual || !datosGasto) return;
    const nuevo = crearGastoFijo(datosGasto);
    const actualizados = [nuevo, ...gastosFijos];
    guardarGastosFijosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setGastosFijos(actualizados);
    mostrarToast(`Gasto fijo "${nuevo.nombre}" agregado.`);
  };

  const handleEditarGastoFijo = (gastoId, cambios) => {
    if (!clienteActual) return;
    const actualizados = editarGastoFijo(gastosFijos, gastoId, cambios);
    guardarGastosFijosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setGastosFijos(actualizados);
    mostrarToast('Gasto fijo actualizado.');
  };

  const handleEliminarGastoFijo = (gastoId) => {
    if (!clienteActual) return;
    const actualizados = eliminarGastoFijo(gastosFijos, gastoId);
    guardarGastosFijosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setGastosFijos(actualizados);
    mostrarToast('Gasto fijo eliminado.');
  };

  const handleMarcarGastoFijoPagado = (gastoId, datosPago = {}) => {
    if (!clienteActual || !gastoId) return;
    const actualizados = gastosFijos.map((g) =>
      g.id === gastoId ? marcarGastoFijoPagadoMes(g, datosPago) : g
    );
    guardarGastosFijosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setGastosFijos(actualizados);
    mostrarToast(
      datosPago.viaComprobante
        ? 'Gasto fijo marcado como pagado con boleta.'
        : 'Gasto fijo marcado como pagado sin boleta.'
    );
  };

  const handleDeshacerPagoGastoFijo = (gastoId, mesKey) => {
    if (!clienteActual || !gastoId) return;
    const actualizados = gastosFijos.map((g) =>
      g.id === gastoId ? deshacerPagoGastoFijoMes(g, mesKey) : g
    );
    guardarGastosFijosCliente(clienteActual.CUIT, actualizados, { isDemo: esSesionDemo });
    setGastosFijos(actualizados);
    mostrarToast('Pago de gasto fijo revertido a pendiente.');
  };

  const handleIniciarPagoGastoFijoConBoleta = (gasto) => {
    if (!gasto?.id) return;
    setClasificacionGastoInicial(null);
    setGastoFijoPrecargado({
      gastoFijoOrigenId: gasto.id,
      nombre: gasto.nombre,
      monto: gasto.monto,
      clasificacionGasto: gasto.clasificacionGasto,
      nonce: Date.now()
    });
    setGastosSubTabExterna('cargar');
    setGastosSubTabNonce((n) => n + 1);
    setTabActiva('gastos');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleIrASubirExtracto = () => {
    const planCfgActual = resolvePlanConfig(clienteActual);
    if (!isFeatureEnabled(planCfgActual, 'habilitaSubidaExtractos', { esSesionDemo })) {
      const minPlan = findMinPlanForFeature(resolvePlanesComparativa(clienteActual), 'habilitaSubidaExtractos');
      abrirUpgradePlan({
        motivo: `La subida de extractos Banco / MP está ${minPlan.label.toLowerCase()}.`,
        recursoBloqueado: 'Subida de extractos Banco / MP'
      });
      return;
    }
    setGastoFijoPrecargado(null);
    setClasificacionGastoInicial({
      clasificacion: 'Resumen Bancario / Mercado Pago',
      nonce: Date.now()
    });
    setGastosSubTabExterna('cargar');
    setGastosSubTabNonce((n) => n + 1);
    setTabActiva('gastos');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const actualizarPortalDataPreservandoConsentimiento = (nuevoPortalData) => {
    if (!nuevoPortalData) return;
    setPortalData((prev) => {
      const consNuevo =
        nuevoPortalData.consentimiento || nuevoPortalData.cliente?.consentimiento || null;
      const consPrevio = prev?.consentimiento || prev?.cliente?.consentimiento || null;
      const consFinal = consNuevo || consPrevio;
      const actualizado = {
        ...nuevoPortalData,
        ...(consFinal ? { consentimiento: consFinal } : {}),
        cliente: nuevoPortalData.cliente
          ? {
              ...nuevoPortalData.cliente,
              ...(consFinal ? { consentimiento: consFinal } : {})
            }
          : nuevoPortalData.cliente
      };
      if (!esSesionDemo && actualizado?.cliente?.CUIT) {
        guardarSnapshotPortal(actualizado.cliente.CUIT, actualizado);
      }
      return actualizado;
    });
  };

  const handleSolicitarVep = async (payload) => {
    if (verificarBloqueoMoraUi('solicitar VEPs al estudio')) return;
    setAccionGlobalMsg('Enviando solicitud...');
    try {
      const res = await requestVep({ cuit: sesion.cuit, pin: sesion.pin, payload });
      if (res?.portalData) {
        actualizarPortalDataPreservandoConsentimiento(res.portalData);
      } else {
        await cargarDatosCliente(sesion, { silencioso: true });
      }
      const codeCorr = res?.item?.codigoCorrelativo || res?.codigoCorrelativo || '';
      mostrarToast(
        esSesionDemo
          ? DEMO_SIMULATED_ACTION_MESSAGE
          : `Solicitud de VEP (${payload.impuesto})${codeCorr ? ` · ${codeCorr}` : ''} enviada al estudio.`
      );
    } catch (err) {
      if (err?.suspension?.suspendido === true) {
        expulsarPorSuspension(err.suspension, sesion?.cuit);
        return;
      }
      mostrarToast(err.message || 'No se pudo enviar la solicitud de VEP.', 'error');
    } finally {
      setAccionGlobalMsg('');
    }
  };

  const handleSolicitarConstancia = async (payload) => {
    if (verificarBloqueoMoraUi('solicitar constancias')) return;
    setAccionGlobalMsg('Enviando solicitud...');
    try {
      const res = await requestConstancia({ cuit: sesion.cuit, pin: sesion.pin, payload });
      if (res?.portalData) {
        actualizarPortalDataPreservandoConsentimiento(res.portalData);
      } else {
        await cargarDatosCliente(sesion, { silencioso: true });
      }
      const codeConst = res?.item?.codigoCorrelativo || res?.codigoCorrelativo || '';
      mostrarToast(
        esSesionDemo
          ? DEMO_SIMULATED_ACTION_MESSAGE
          : `Pedido de constancia actualizada${codeConst ? ` · ${codeConst}` : ''} enviado al estudio.`
      );
    } catch (err) {
      if (err?.suspension?.suspendido === true) {
        expulsarPorSuspension(err.suspension, sesion?.cuit);
        return;
      }
      mostrarToast(err.message || 'No se pudo solicitar la constancia.', 'error');
    } finally {
      setAccionGlobalMsg('');
    }
  };

  const handleSolicitarDocumento = async ({ tipoDocumento, detalle }) => {
    if (verificarBloqueoMoraUi('solicitar actualizaciones de documentos')) return;
    setAccionGlobalMsg('Enviando solicitud...');
    try {
      const res = await solicitarActualizacionDocumento({
        cuit: sesion.cuit,
        pin: sesion.pin,
        tipoDocumento,
        detalle
      });
      if (res?.portalData) {
        actualizarPortalDataPreservandoConsentimiento(res.portalData);
      } else {
        await cargarDatosCliente(sesion, { silencioso: true });
      }
      const codeDoc = res?.item?.codigoCorrelativo || '';
      const labelDoc = tipoDocumento === 'F184' ? 'Formulario 184' : tipoDocumento === 'F152' ? 'Credencial F. 152 / F. 1520' : 'Constancia';
      mostrarToast(
        esSesionDemo
          ? DEMO_SIMULATED_ACTION_MESSAGE
          : `Solicitud de actualización de ${labelDoc}${codeDoc ? ` · ${codeDoc}` : ''} enviada al estudio.`
      );
    } catch (err) {
      if (err?.suspension?.suspendido === true) {
        expulsarPorSuspension(err.suspension, sesion?.cuit);
        return;
      }
      mostrarToast(err.message || 'No se pudo enviar la solicitud de actualización.', 'error');
    } finally {
      setAccionGlobalMsg('');
    }
  };

  const handleSolicitarFactura = async (payload) => {
    if (verificarBloqueoMoraUi('emitir comprobantes')) {
      throw new Error('MORA_SOLO_LECTURA');
    }
    const arcaModoCliente = String(clienteActual?.arcaModo || '').trim().toUpperCase();
    const esColaGlobal = !arcaModoCliente || arcaModoCliente === 'COLA_ESTUDIO';
    const derivaAEstudioManual = Boolean(payload?.forzarColaManual || payload?.forzarColaEstudio);
    const esClienteAutomatico = Boolean(
      !esColaGlobal &&
        !derivaAEstudioManual &&
        (clienteActual?.facturacionAutomatica ||
          /autom[aá]tico|automatico_ws|direct/i.test(
            String(clienteActual?.Modalidad_ARCA || clienteActual?.Modo_Facturacion || '')
          ))
    );
    if (
      esClienteAutomatico &&
      (payload?.verificacionBiometrica !== true || !payload?.biometricCredentialId)
    ) {
      const msgBloqueo =
        'Emisión bloqueada por seguridad: se requiere validación biométrica (huella dactilar) para emitir en modo AUTOMATICO_WS.';
      mostrarToast(msgBloqueo, 'error');
      throw new Error(msgBloqueo);
    }

    // Sincronizar estado local de perfil biométrico si se registró recién durante la emisión
    const perfilActualizado = obtenerPerfilBiometrico();
    if (perfilActualizado) {
      setPerfilBiometrico(perfilActualizado);
    }

    try {
      const res = await requestInvoice({ cuit: sesion.cuit, pin: sesion.pin, payload });
      if (res?.portalData) {
        actualizarPortalDataPreservandoConsentimiento(res.portalData);
      } else {
        await cargarDatosCliente(sesion, { silencioso: true });
      }
      if (res?.pendientePorWsaa || res?.codigo === 'WSAA_TA_YA_VIGENTE') {
        mostrarToast(
          res?.message ||
            `${payload.tipoComprobante} resguardada como “Pendiente” porque ARCA tiene una sesión previa activa.`,
          'error'
        );
        return res;
      }
      const nroEmitido = res?.nroFormateado || res?.ncFormateada || '';
      const fueEmitida =
        Boolean(res?.cae) || String(res?.estado || '').toUpperCase().includes('EMITIDA');
      if (esSesionDemo) {
        mostrarToast(DEMO_SIMULATED_ACTION_MESSAGE);
      } else if (fueEmitida) {
        mostrarToast(
          `${payload.tipoComprobante}${nroEmitido ? ` N° ${nroEmitido}` : ''} emitida en ARCA${res?.cae ? ` (CAE: ${res.cae})` : ''}.`
        );
      } else {
        mostrarToast(`${payload.tipoComprobante} enviada con estado “Solicitada”.`);
      }
      if (payload?.estadoPago && payload.estadoPago !== 'Cobrada') {
        obtenerPendientesCliente({ cuit: sesion.cuit, pin: sesion.pin })
          .then((p) => Array.isArray(p?.pendientes) && setCantidadPendientes(p.pendientes.length))
          .catch(() => {});
      }
      return res;
    } catch (err) {
      if (err?.suspension?.suspendido === true) {
        expulsarPorSuspension(err.suspension, sesion?.cuit);
        return null;
      }
      mostrarToast(err.message || 'Error al solicitar el comprobante.', 'error');
      throw err;
    }
  };

  const handleSubirComprobante = async (payload) => {
    const tipoOpSub = String(payload?.tipoOperacion || '').toUpperCase();
    const clasifSub = String(payload?.clasificacion || '').toLowerCase();
    const esComprobantePagoRegularizacion =
      tipoOpSub === 'PAGO_VEP' ||
      tipoOpSub === 'PAGO_HONORARIOS' ||
      clasifSub.includes('pago vep') ||
      clasifSub.includes('honorario');
    if (!esComprobantePagoRegularizacion && verificarBloqueoMoraUi('subir gastos o extractos')) {
      throw new Error('MORA_SOLO_LECTURA');
    }
    const { _ocrTelemetria = null, ...payloadLimpio } = payload || {};
    const tUploadInicio = Date.now();
    try {
      const res = await uploadReceipt({
        cuit: sesion.cuit,
        pin: sesion.pin,
        payload: payloadLimpio,
        isDemo: esSesionDemo
      });
      if (res?.portalData) {
        actualizarPortalDataPreservandoConsentimiento(res.portalData);
      } else if (!esSesionDemo) {
        // Confirmación inmediata al usuario sin bloquear con una recarga completa previa
        void cargarDatosCliente(sesion, { silencioso: true }).catch(() => {});
      }
      const filasRetPerc = Number(
        res?.filasRetPercSircreb ??
          res?.retPercRegistradas ??
          res?.retencionesRegistradas ??
          res?.sircrebRegistradas ??
          res?.percepcionesRegistradas ??
          res?.retPercCount ??
          res?.resumenConciliacion?.retencionesRegistradas ??
          0
      );
      const sufijoRetPerc =
        filasRetPerc > 0
          ? ` Se registraron ${filasRetPerc} ${filasRetPerc === 1 ? 'ítem' : 'ítems'} en 3_Ret_Perc_SIRCREB.`
          : res?.hojaRetPerc === '3_Ret_Perc_SIRCREB'
            ? ' Se registraron percepciones/retenciones en 3_Ret_Perc_SIRCREB.'
            : '';

      const ocrSeg =
        _ocrTelemetria?.duracionMs != null
          ? `${(Number(_ocrTelemetria.duracionMs) / 1000).toFixed(1)}s ${_ocrTelemetria.via || 'OCR'}${
              _ocrTelemetria.fallbackReason ? ` (${_ocrTelemetria.fallbackReason})` : ''
            }`
          : 'Manual';
      const uploadMs =
        Number(res?.uploadDuracionMs) > 0
          ? Number(res.uploadDuracionMs)
          : Math.max(0, Date.now() - tUploadInicio);
      const viaGuardado =
        res?.viaGuardado ||
        (res?.fastUpload ? '⚡ Registro rápido' : res?.fallbackAppsScript ? 'Respaldo Apps Script' : 'Portal');
      const motivoFallbackUpload = String(res?.fastUploadFallbackReason || '').trim();
      const guardadoSeg = `${(uploadMs / 1000).toFixed(1)}s ${viaGuardado}${
        motivoFallbackUpload ? ` (${motivoFallbackUpload})` : ''
      }`;
      const resumenTelemetria = `OCR: ${ocrSeg} · Guardado: ${guardadoSeg}`;
      if (!esSesionDemo) {
        setUltimoEnvioTelemetria(resumenTelemetria);
      }

      const sufijoViaRegistro = res?.fastUpload || res?.fallbackAppsScript ? ` · ${resumenTelemetria}` : '';

      if (esSesionDemo) {
        mostrarToast(DEMO_SIMULATED_ACTION_MESSAGE);
        if (!res?.resumenConciliacion) {
          setGastosSubTabExterna('mensual');
          setGastosSubTabNonce((n) => n + 1);
          setTabActiva('gastos');
        }
      } else if (res?.resumenConciliacion || res?.esResumenBancario) {
        const cantMovs = Number(
          res?.cantidadMovimientos ?? res?.resumenConciliacion?.movimientosProcesados ?? 0
        );
        const msgBase =
          res?.fastUpload && res?.esResumenBancario && cantMovs > 0
            ? `⚡ Resumen bancario procesado (${cantMovs} ${cantMovs === 1 ? 'movimiento' : 'movimientos'})`
            : res?.mensaje || 'Extracto procesado y conciliado con éxito.';
        mostrarToast(
          `${msgBase}${sufijoRetPerc}${sufijoViaRegistro}`,
          'exito',
          null,
          7500
        );
      } else {
        mostrarToast(
          `${res?.mensaje || 'Comprobante enviado al estudio. Quedó “En revisión”.'}${sufijoRetPerc}${sufijoViaRegistro}`,
          'exito',
          null,
          7500
        );
        setGastosSubTabExterna('mensual');
        setGastosSubTabNonce((n) => n + 1);
        setTabActiva('gastos');
      }
      if (payloadLimpio?.estadoPago && payloadLimpio.estadoPago !== 'Pagado') {
        obtenerPendientesCliente({ cuit: sesion.cuit, pin: sesion.pin })
          .then((p) => Array.isArray(p?.pendientes) && setCantidadPendientes(p.pendientes.length))
          .catch(() => {});
      }
      return res;
    } catch (err) {
      if (err?.suspension?.suspendido === true) {
        expulsarPorSuspension(err.suspension, sesion?.cuit);
        return null;
      }
      mostrarToast(err.message || 'No se pudo subir el comprobante.', 'error');
      throw err;
    }
  };

  const handleConsultarDirectorioEstudio = async (e) => {
    e.preventDefault();
    setCargandoEstudio(true);
    try {
      const lista = await getAdminDirectory({
        adminKey: claveEstudioInput,
        urlManual: urlScriptInput
      });
      setDirectorioEstudio(lista);
      mostrarToast(`Directorio cargado (${lista.length} clientes).`);
    } catch (err) {
      mostrarToast(err.message || 'No se pudo acceder al Modo Estudio.', 'error');
    } finally {
      setCargandoEstudio(false);
    }
  };

  const copiarLinkPrivado = (cli) => {
    let link = cli.Link_Privado || '';
    if (!link) {
      const params = new URLSearchParams();
      params.set('cuit', cli.CUIT);
      params.set('pin', cli.Chat_ID !== 'S/D' ? cli.Chat_ID : cli.CUIT);
      if (urlScriptInput.startsWith('https://script.google.com/')) {
        try {
          params.set('k', btoa(urlScriptInput.trim()));
        } catch {
          // Ignorar
        }
      }
      link = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    }
    navigator.clipboard?.writeText(link).then(() => {
      mostrarToast(`Enlace de ${cli.Cliente} copiado.`);
    });
  };

  return (
    <>
      {/* TOAST FLOTANTE */}
      {notificacion && (
        <div className="fixed top-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <div
            role="status"
            aria-live="polite"
            className={`max-w-md w-full pointer-events-auto flex items-center justify-between gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-xs font-extrabold backdrop-blur-md transition-colors ${
              notificacion.tipo === 'error'
                ? 'bg-red-700/95 text-white border-red-800 dark:bg-red-900/95 dark:border-red-700'
                : 'bg-petroleo/95 text-white border-petroleo-dark dark:bg-night-elevated/95 dark:text-slate-100 dark:border-white/15'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {notificacion.tipo === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-hueso" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-hueso" />
              )}
              <span className="leading-snug">{notificacion.mensaje}</span>
            </div>
            {notificacion.accion?.url ? (
              <a
                href={notificacion.accion.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-xl bg-[#FBF8CC] text-[#0F4C5C] font-black text-[11px] shrink-0 hover:bg-white transition"
              >
                {notificacion.accion.label}
              </a>
            ) : notificacion.accion?.onClick ? (
              <button
                type="button"
                onClick={notificacion.accion.onClick}
                className="px-2.5 py-1.5 rounded-xl bg-[#FBF8CC] text-[#0F4C5C] font-black text-[11px] shrink-0 hover:bg-white transition"
              >
                {notificacion.accion.label}
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* VERIFICACIÓN INICIAL DE SESIÓN (SIN DESTELLO DEL FORMULARIO DE LOGIN) */}
      {verificandoSesionInicial ? (
        <div className="min-h-screen bg-[#0F4C5C]">
          <LoadingOverlay visible={true} message="Verificando sesión..." />
        </div>
      ) : !clienteActual ? (
        <LoginScreen
          onLogin={(creds) => cargarDatosCliente(creds)}
          onIngresarModoDemo={handleIngresarModoDemo}
          cargando={cargando}
          errorExterno={errorLogin}
          suspensionInfo={suspensionInfo}
          onLimpiarSuspension={() => {
            setSuspensionInfo(null);
            setErrorLogin('');
          }}
          planBloqueadoInfo={planBloqueadoInfo}
          onLimpiarPlanBloqueado={() => {
            setPlanBloqueadoInfo(null);
            setCargando(false);
            setVerificandoSesionInicial(false);
            setErrorLogin('');
          }}
          modoDemo={Boolean(USE_MOCK_DATA && modoDemo)}
          onAbrirModoEstudio={() => setModalEstudio(true)}
          privacidadAceptada={privacidadAceptada}
          onTogglePrivacidad={registrarConsentimientoPrivacidad}
          onAbrirPrivacidad={() => setModalPrivacidad(true)}
          biometriaDisponible={biometriaDisponible}
          motivoSinBiometria={motivoSinBiometria}
          perfilBiometrico={perfilBiometrico}
          onLoginBiometrico={handleLoginBiometrico}
          onEliminarBiometria={handleEliminarBiometria}
        />
      ) : consentimientoActual.requerido ? (
        <ConsentimientoGate
          cliente={clienteActual}
          consentimiento={consentimientoActual}
          onAceptarConsentimiento={handleRegistrarConsentimiento}
          onCerrarSesion={handleCerrarSesion}
        />
      ) : (
        <div className="min-h-screen bg-[#F8FAFC] dark:bg-night-bg dark:text-slate-100 flex flex-col transition-colors overflow-x-clip">
          <LoadingOverlay
            visible={Boolean(accionGlobalMsg) || activandoBiometria}
            message={
              accionGlobalMsg ||
              (activandoBiometria ? 'Activando acceso biométrico...' : 'Procesando...')
            }
          />
          {/* BANNER SUPERIOR FIJO MODO DEMO */}
          {esSesionDemo && (
            <div className="sticky top-0 z-40 bg-[#FBF8CC] dark:bg-[#2A2410] text-[#0F4C5C] dark:text-[#FBF8CC] border-b border-[#EFE9A7] dark:border-[#FBF8CC]/20">
              <div className="max-w-xl lg:max-w-none mx-auto px-4 lg:px-6 py-1.5 flex items-center justify-between gap-2 text-[11px] font-extrabold">
                <span className="truncate tracking-wide">MODO DEMO · Comprobantes de prueba</span>
                <button
                  type="button"
                  onClick={handleCerrarSesion}
                  className="px-2.5 py-0.5 rounded-lg bg-[#0F4C5C] text-white dark:bg-[#FBF8CC] dark:text-[#0B1319] hover:opacity-90 text-[10px] font-extrabold shrink-0 transition"
                >
                  Salir
                </button>
              </div>
            </div>
          )}

          {/* BARRA LATERAL FIJA EN MODO PC (>= 1024px) */}
          {isFeatureEnabled(clienteActual, 'habilitaModoPc', { esSesionDemo }) && (
          <aside
            aria-label="Navegación lateral escritorio"
            className={`hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:left-0 lg:bottom-0 ${
              esSesionDemo ? 'lg:top-[31px]' : 'lg:top-0'
            } z-30 bg-white dark:bg-night-card border-r border-slate-200/90 dark:border-white/10 shadow-sm transition-colors`}
          >
            {/* Marca GR Estudio */}
            <div className="bg-petroleo text-white px-4 py-4 border-b-4 border-ladrillo flex items-center gap-2.5">
              <div
                data-logo-ring="true"
                className="w-10 h-10 rounded-full bg-white p-0.5 flex items-center justify-center shadow-sm ring-2 ring-white/25 shrink-0 overflow-hidden"
              >
                <img
                  src="/logo-gr.png"
                  alt="GR Estudio Digital"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black tracking-tight truncate">
                    {ESTUDIO_INFO.nombreCorto}
                  </span>
                  {esSesionDemo && (
                    <span className="text-[9px] font-black uppercase bg-hueso text-petroleo px-1.5 py-0.5 rounded-md shrink-0">
                      Demo
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-petroleo-100 truncate">Portal de Autogestión</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
              {/* Datos del contribuyente */}
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/90 p-3 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-petroleo bg-petroleo-50 px-2 py-0.5 rounded-full">
                    Cat. {clienteActual.Categoria_Actual || 'A'}
                  </span>
                  <span className="text-[10px] font-bold text-slate-500 truncate">
                    {clienteActual?.planInfo?.nombre || 'Plan Esencial'}
                  </span>
                </div>
                <p className="text-xs font-black text-slate-900 truncate pt-0.5">
                  {clienteActual.Cliente}
                </p>
                <p className="text-[11px] font-mono text-slate-500">
                  CUIT {formatCUIT(clienteActual.CUIT)}
                </p>
              </div>

              {/* Selector de unidad activa (Servicios / Comercio) */}
              {Array.isArray(unidades) && unidades.length > 1 && (
                <div className="space-y-1.5">
                  <span className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                    Unidad activa
                  </span>
                  <div className="space-y-1">
                    {unidades.map((u) => {
                      const activa = u.id === (unidadActiva?.id || '');
                      const esComercio = u.tipo === 'COMERCIO';
                      const Icono = esComercio ? ShoppingBag : Wrench;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setUnidadActivaId(u.id)}
                          className={`w-full px-2.5 py-2 rounded-xl text-left border text-[11px] font-extrabold flex items-center gap-2 transition ${
                            activa
                              ? esComercio
                                ? 'bg-ladrillo text-white border-ladrillo shadow-sm'
                                : 'bg-petroleo text-white border-petroleo shadow-sm'
                              : 'bg-slate-50 hover:bg-hueso/60 text-slate-700 border-slate-200'
                          }`}
                        >
                          <Icono className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate flex-1">{u.nombreComercial}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4 ítems de navegación */}
              <nav aria-label="Menú principal de escritorio" className="space-y-1">
                {[
                  { id: 'inicio', label: 'Inicio', Icon: Home, badge: alertasAccionables.length },
                  {
                    id: 'ventas',
                    label: 'Ventas',
                    Icon: Receipt,
                    badge:
                      tableroDiaGlobal.sinFacturarDigitalesCount +
                      tableroDiaGlobal.fiadosPendientesCount +
                      cantidadPendientes
                  },
                  { id: 'gastos', label: 'Gastos', Icon: ShoppingBag, badge: 0 },
                  { id: 'monotributo', label: 'Mi Monotributo', Icon: ShieldCheck, badge: 0 }
                ].map(({ id, label, Icon, badge }) => {
                  const activa = tabActiva === id;
                  return (
                    <React.Fragment key={id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (id === 'gastos') setClasificacionGastoInicial(null);
                          setTabActiva(id);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`w-full px-3 py-2.5 rounded-2xl text-xs font-extrabold flex items-center justify-between gap-2 transition ${
                          activa
                            ? 'bg-petroleo text-white shadow-sm'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-petroleo'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{label}</span>
                        </span>
                        {badge > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-ladrillo text-white text-[10px] font-black flex items-center justify-center shrink-0">
                            {badge > 99 ? '99+' : badge}
                          </span>
                        )}
                      </button>

                      {id === 'gastos' && (
                        <button
                          type="button"
                          onClick={handleIrASubirExtracto}
                          className="w-full pl-9 pr-3 py-2 rounded-xl text-[11px] font-extrabold text-petroleo bg-hueso/60 hover:bg-hueso border border-hueso-border/80 flex items-center gap-1.5 transition text-left"
                        >
                          <span className="truncate">📄 Subir extracto Banco / MP</span>
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </nav>
            </div>

            {/* Pie de barra lateral PC: Consultar al Estudio (solo si plan habilita WhatsApp) + Actualizar + Cerrar sesión */}
            <div className="p-3 border-t border-slate-200/80 space-y-2 bg-[#F8FAFC]">
              {permiteWhatsappContador && (
                <a
                  href={urlConsultarEstudio}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Consultar al Estudio</span>
                </a>
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleTema}
                  title={tema === 'dark' ? 'Cambiar a Modo Día' : 'Cambiar a Modo Noche'}
                  aria-label={tema === 'dark' ? 'Cambiar a Modo Día' : 'Cambiar a Modo Noche'}
                  className="p-2 rounded-xl bg-white dark:bg-night-elevated hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-petroleo dark:text-hueso transition"
                >
                  {tema === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleRefrescar}
                  disabled={cargando}
                  title="Actualizar datos"
                  className="p-2 rounded-xl bg-white dark:bg-night-elevated hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-petroleo dark:text-slate-100 transition"
                >
                  <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
                </button>
                {esSesionDemo && (
                  <button
                    type="button"
                    onClick={() => {
                      const limpio = resetearDatosDemo();
                      setPortalData(limpio);
                      setMovimientosCuaderno(
                        resetearMovimientosCuadernoDemo(limpio?.cliente?.CUIT || clienteActual.CUIT)
                      );
                      mostrarToast('Datos demo restaurados.');
                    }}
                    title="Restaurar datos demo iniciales"
                    className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-ladrillo transition"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCerrarSesion}
                  className="flex-1 py-2 px-3 rounded-xl bg-white hover:bg-red-50 border border-slate-200 text-slate-700 hover:text-red-700 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          </aside>
          )}

          {/* BARRA SUPERIOR FIJA (SOLO MÓVIL < 1024px) */}
          <header className={`lg:hidden sticky ${esSesionDemo ? 'top-[31px]' : 'top-0'} z-30 bg-petroleo dark:bg-[#0B2A34] text-white border-b-4 border-ladrillo shadow-md transition-colors`}>
            <div className="max-w-xl mx-auto px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div
                  data-logo-ring="true"
                  className="w-9 h-9 rounded-full bg-white p-0.5 flex items-center justify-center shadow-sm ring-2 ring-white/25 shrink-0 overflow-hidden"
                >
                  <img
                    src="/logo-gr.png"
                    alt="GR Estudio Digital"
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-sm font-semibold text-[#F8FAFC] leading-tight line-clamp-2 break-words">
                    {clienteActual.Cliente}
                  </h1>
                  <p className="text-[11px] text-slate-300/90 leading-tight truncate">
                    {ESTUDIO_INFO.nombreCorto} · Cat. {clienteActual.Categoria_Actual || 'A'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {permiteWhatsappContador && (
                  <a
                    href={urlConsultarEstudio}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Consultar al Estudio por WhatsApp"
                    className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-extrabold bg-emerald-500/20 hover:bg-emerald-500/35 text-[#F8FAFC] px-2.5 py-2 rounded-xl border border-emerald-300/35 transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>Estudio</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setMenuCabeceraAbierto((v) => !v)}
                  title="Más opciones"
                  aria-label="Más opciones"
                  aria-expanded={menuCabeceraAbierto}
                  className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-[#F8FAFC] flex items-center justify-center border border-white/15 transition"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            </div>
          </header>

          {/* MENÚ RÁPIDO MÓVIL (⋮) */}
          {menuCabeceraAbierto &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-[2px] flex items-end justify-center lg:hidden"
                onClick={() => setMenuCabeceraAbierto(false)}
              >
                <div
                  role="menu"
                  aria-label="Menú rápido de cuenta"
                  className="w-full max-w-lg bg-white dark:bg-night-card rounded-t-3xl shadow-2xl border-t border-slate-200/80 dark:border-white/10 pb-safe overflow-hidden animate-sheet-up"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="pt-2.5 pb-1 flex justify-center">
                    <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-white/20" />
                  </div>
                  <div className="px-4 pb-3 pt-1 border-b border-slate-100 dark:border-white/10 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-black text-petroleo dark:text-[#F8FAFC] truncate">
                        {clienteActual.Cliente}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        CUIT {formatCUIT(clienteActual.CUIT)} · Cat. {clienteActual.Categoria_Actual || 'A'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMenuCabeceraAbierto(false)}
                      className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0"
                      aria-label="Cerrar menú"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-2 space-y-1 text-[13px] font-bold">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        handleToggleTema();
                        setMenuCabeceraAbierto(false);
                      }}
                      className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3 text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-50 dark:hover:bg-white/5 transition"
                    >
                      <span className="w-8 h-8 rounded-xl bg-petroleo-50 dark:bg-white/10 flex items-center justify-center shrink-0">
                        {tema === 'dark' ? (
                          <Sun className="w-4 h-4 text-hueso" />
                        ) : (
                          <Moon className="w-4 h-4 text-petroleo" />
                        )}
                      </span>
                      <span>
                        {tema === 'dark' ? 'Cambiar a Modo Día' : 'Cambiar a Modo Noche'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={cargando}
                      onClick={() => {
                        setMenuCabeceraAbierto(false);
                        void handleRefrescar();
                      }}
                      className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3 text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50 transition"
                    >
                      <span className="w-8 h-8 rounded-xl bg-petroleo-50 dark:bg-white/10 flex items-center justify-center shrink-0">
                        <RefreshCw className={`w-4 h-4 text-petroleo dark:text-[#5EEAD4] ${cargando ? 'animate-spin' : ''}`} />
                      </span>
                      <span>Sincronizar datos</span>
                    </button>

                    {esSesionDemo && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuCabeceraAbierto(false);
                          const limpio = resetearDatosDemo();
                          setPortalData(limpio);
                          setMovimientosCuaderno(
                            resetearMovimientosCuadernoDemo(limpio?.cliente?.CUIT || clienteActual.CUIT)
                          );
                          mostrarToast('Datos demo restaurados.');
                        }}
                        className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3 text-ladrillo dark:text-[#FDBA74] hover:bg-ladrillo-50 dark:hover:bg-ladrillo/15 transition"
                      >
                        <span className="w-8 h-8 rounded-xl bg-ladrillo-50 dark:bg-ladrillo/20 flex items-center justify-center shrink-0">
                          <RotateCcw className="w-4 h-4" />
                        </span>
                        <span>Reiniciar demo</span>
                      </button>
                    )}

                    <div className="my-1 border-t border-slate-100 dark:border-white/10" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuCabeceraAbierto(false);
                        handleCerrarSesion();
                      }}
                      className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 transition"
                    >
                      <span className="w-8 h-8 rounded-xl bg-red-50 dark:bg-red-500/15 flex items-center justify-center shrink-0">
                        <LogOut className="w-4 h-4" />
                      </span>
                      <span>Cerrar sesión</span>
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )}

          {/* CONTENIDO PRINCIPAL (MOBILE-FIRST CENTRADO; EN PC >= 1024px ANCHO COMPLETO CON SIDEBAR) */}
          <div
            className={`${
              isFeatureEnabled(clienteActual, 'habilitaModoPc', { esSesionDemo }) ? 'lg:pl-64 ' : ''
            }flex-1 flex flex-col min-w-0`}
          >
          <main
            className="flex-1 w-full max-w-xl lg:max-w-6xl mx-auto px-4 lg:px-6 pt-4 lg:py-6 pb-36 lg:pb-12 pb-mobile-nav"
          >
            {/* BANNER DE MORA AUTOMÁTICA (DÍA 15 AVISO / DÍA 20 SOLO LECTURA) */}
            {!esSesionDemo && moraStatus.soloLecturaMora && (
              <div
                role="alert"
                data-testid="banner-mora-solo-lectura"
                className="mb-4 rounded-3xl bg-red-50 border-2 border-red-400 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Shield className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-black uppercase tracking-wide text-red-800">
                      Modo solo lectura activo (honorarios vencidos · día 20)
                    </p>
                    <p className="text-xs font-semibold text-red-950 leading-snug">
                      {moraStatus.motivo}
                    </p>
                    <p className="text-[11px] font-medium text-red-800 leading-snug">
                      Podés consultar, descargar y compartir tu historial y constancias emitidas. Informá tu pago para reactivar emisión y cargas.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMonotributoSubTabExterna('cuota');
                    setMonotributoSubTabNonce((n) => n + 1);
                    setTabActiva('monotributo');
                  }}
                  className="shrink-0 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-sm transition"
                >
                  Subir comprobante de pago
                </button>
              </div>
            )}

            {!esSesionDemo && moraStatus.avisoMora && !moraStatus.soloLecturaMora && (
              <div
                role="status"
                data-testid="banner-mora-aviso-15"
                className="mb-4 rounded-3xl bg-amber-50 border-2 border-amber-300 shadow-sm p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-black text-amber-950">
                    Recordatorio de honorarios del mes (antes del día 20)
                  </p>
                  <p className="text-[11px] font-semibold text-amber-900 leading-snug">
                    {moraStatus.motivo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMonotributoSubTabExterna('cuota');
                    setMonotributoSubTabNonce((n) => n + 1);
                    setTabActiva('monotributo');
                  }}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white text-xs font-extrabold transition"
                >
                  Informar pago
                </button>
              </div>
            )}

            {/* BANNER PARA ACTIVAR HUELLA / ROSTRO / PIN DEL CELULAR TRAS INICIAR SESIÓN */}
            {biometriaDisponible &&
              !bannerBiometriaOculto &&
              perfilBiometrico?.cuit !== clienteActual.CUIT && (
                <div className="mb-4 bg-white rounded-3xl border-2 border-petroleo/20 shadow-sm p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-petroleo-50 text-petroleo flex items-center justify-center shrink-0">
                      <Fingerprint className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-petroleo leading-tight">
                        Ingresá más rápido y seguro
                      </p>
                      <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                        Vinculá tu cuenta con la huella, rostro o PIN de bloqueo de este celular.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={activandoBiometria}
                      onClick={handleActivarBiometria}
                      className="flex-1 sm:flex-none bg-petroleo hover:bg-petroleo-dark disabled:opacity-60 text-white text-xs font-extrabold px-3.5 py-2.5 rounded-xl shadow-sm transition active:scale-95"
                    >
                      {activandoBiometria
                        ? 'Activando...'
                        : 'Activar huella / rostro o PIN del celular'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBannerBiometriaOculto(true)}
                      aria-label="Ocultar aviso de biometría"
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

            {sincronizandoFondo && !cargando && (
              <div
                role="status"
                aria-live="polite"
                className="mb-3 px-3 py-1.5 rounded-full bg-petroleo-50 border border-petroleo/20 text-[11px] font-bold text-petroleo inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3 h-3 animate-spin text-ladrillo shrink-0" />
                <span>Actualizando datos...</span>
              </div>
            )}

            {ultimoEnvioTelemetria && (
              <div className="mb-3 px-3 py-2 rounded-2xl bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 flex items-center justify-between gap-2">
                <span className="truncate">{ultimoEnvioTelemetria}</span>
                <button
                  type="button"
                  onClick={() => setUltimoEnvioTelemetria('')}
                  aria-label="Ocultar detalle de último envío"
                  className="p-0.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <ErrorBoundary resetKey={`${clienteActual.CUIT}-${tabActiva}`}>
            {tabActiva === 'inicio' && (
              <ErrorBoundary
                nombreModulo="Inicio"
                resetKey={`${clienteActual.CUIT}-inicio`}
                onVolverInicio={() => setTabActiva('inicio')}
              >
              <InicioTab
                key={clienteActual.CUIT}
                cliente={clienteActual}
                planInfo={clienteActual?.planInfo || null}
                esSesionDemo={esSesionDemo}
                calculos={calculosReales}
                reglasMixtas={reglasMixtas}
                hasComercio={unidades.some((u) => u.tipo === 'COMERCIO')}
                ventas={portalData?.ventas || []}
                comprasGastos={portalData?.comprasGastos || []}
                movimientosCuaderno={movimientosCuaderno}
                prestamosActivos={prestamosActivos}
                gastosFijos={gastosFijos}
                pendientesACobrarBackend={totalACobrarBackend}
                alertasAccionables={alertasAccionables}
                novedades={portalData?.novedades || []}
                onAgregarPrestamo={handleAgregarPrestamo}
                onRegistrarPagoCuota={handleRegistrarPagoCuota}
                onDeshacerPagoCuota={handleDeshacerPagoCuota}
                onEliminarPrestamo={handleEliminarPrestamo}
                onAgregarGastoFijo={handleAgregarGastoFijo}
                onEditarGastoFijo={handleEditarGastoFijo}
                onEliminarGastoFijo={handleEliminarGastoFijo}
                onMarcarGastoFijoPagado={handleMarcarGastoFijoPagado}
                onDeshacerPagoGastoFijo={handleDeshacerPagoGastoFijo}
                onPagarGastoFijoConBoleta={handleIniciarPagoGastoFijoConBoleta}
                modalExterno={modalInicioExterno}
                onConsumirModalExterno={() => setModalInicioExterno(null)}
                onModalAbiertoChange={setModalHijoAbierto}
                onAbrirUpgradePlan={abrirUpgradePlan}
                onToast={mostrarToast}
                onIrAVentas={() => {
                  setVentasSubTabExterna('');
                  setTabActiva('ventas');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onIrAGastos={() => {
                  setClasificacionGastoInicial(null);
                  setGastosSubTabExterna('cargar');
                  setGastosSubTabNonce((n) => n + 1);
                  setTabActiva('gastos');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onIrASubirExtracto={handleIrASubirExtracto}
                onIrAMisGastos={() => {
                  setClasificacionGastoInicial(null);
                  setGastosSubTabExterna('mis-gastos');
                  setGastosSubTabNonce((n) => n + 1);
                  setTabActiva('gastos');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onIrACobros={() => {
                  const tieneComercioConFiados =
                    unidades.some((u) => u.tipo === 'COMERCIO') &&
                    tableroDiaGlobal.fiadosPendientesCount > 0 &&
                    !(totalACobrarBackend > 0);
                  setVentasSubTabExterna(tieneComercioConFiados ? 'fiados' : 'pendientes');
                  setVentasSubTabNonce((n) => n + 1);
                  setTabActiva('ventas');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onIrAMiMonotributo={() => {
                  setMonotributoSubTabExterna('cuanto');
                  setMonotributoSubTabNonce((n) => n + 1);
                  setTabActiva('monotributo');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onEjecutarAccionAlerta={(alerta) => {
                  if (alerta?.tab === 'ventas') {
                    setVentasSubTabExterna(alerta.subTab || 'caja');
                    setVentasSubTabNonce((n) => n + 1);
                    setTabActiva('ventas');
                  } else {
                    setMonotributoSubTabExterna(alerta?.subTab || 'cuanto');
                    setMonotributoSubTabNonce((n) => n + 1);
                    setTabActiva(alerta?.tab || 'monotributo');
                  }
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
              </ErrorBoundary>
            )}

            {tabActiva === 'ventas' && (
              <ErrorBoundary
                nombreModulo="Ventas"
                resetKey={`${clienteActual.CUIT}-ventas-${ventasSubTabNonce}`}
                onVolverInicio={() => setTabActiva('inicio')}
              >
              <VentasTab
                key={clienteActual.CUIT}
                cliente={clienteActual}
                planInfo={clienteActual?.planInfo || null}
                ventas={ventasUnificadas}
                comprasGastos={portalData?.comprasGastos || []}
                solicitudesDocumentos={portalData?.solicitudesTramites || []}
                sesionPin={sesion?.pin || ''}
                unidades={unidades}
                unidadActiva={unidadActiva}
                onSeleccionarUnidad={(u) => u?.id && setUnidadActivaId(u.id)}
                movimientosCuaderno={movimientosCuaderno}
                subTabExterna={ventasSubTabExterna}
                subTabNonce={ventasSubTabNonce}
                onAgregarMovimientoCuaderno={handleAgregarMovimientoCuaderno}
                onAgregarAjusteEfectivoCuaderno={handleAgregarAjusteEfectivoCuaderno}
                onEditarMovimientoCuaderno={handleEditarMovimientoCuaderno}
                onEliminarMovimientoCuaderno={handleEliminarMovimientoCuaderno}
                onCobrarFiadoCuaderno={handleCobrarFiadoCuaderno}
                onMarcarMovimientosFacturados={handleMarcarMovimientosFacturados}
                onMarcarMovimientosFacturaPedida={handleMarcarMovimientosFacturaPedida}
                onLiberarMovimientoFacturaPedida={handleLiberarMovimientoFacturaPedida}
                onMarcarMovimientosAnulacionPedida={handleMarcarMovimientosAnulacionPedida}
                onMarcarMovimientosAnuladosNc={handleMarcarMovimientosAnuladosNc}
                onLiberarMovimientosAnulacionPedida={handleLiberarMovimientosAnulacionPedida}
                onReconciliarMovimientosCuaderno={handleReconciliarMovimientosCuaderno}
                onCerrarCajaDiaria={handleCerrarCajaDiaria}
                onReabrirCajaDiaria={handleReabrirCajaDiaria}
                isDemo={esSesionDemo}
                soloLecturaMora={soloLecturaMora}
                onNotificarAlertaEstudio={handleNotificarAlertaEstudio}
                onSolicitarFactura={handleSolicitarFactura}
                onGuardarPdfEstilizado={(pdfPayload) =>
                  guardarPdfFacturaEstilizada({
                    cuit: sesion?.cuit || clienteActual.CUIT,
                    pin: sesion?.pin || '',
                    ...pdfPayload
                  })
                }
                onPendientesActualizados={(res) => {
                  if (Array.isArray(res?.pendientes)) {
                    setCantidadPendientes(res.pendientes.length);
                  }
                  if (res?.totalACobrar !== undefined && res?.totalACobrar !== null) {
                    setTotalACobrarBackend(Number(res.totalACobrar) || 0);
                  }
                }}
                onRefrescar={handleRefrescar}
                actualizando={cargando}
                onAbrirUpgradePlan={abrirUpgradePlan}
                onAbrirImportarHistorialArca={() => {
                  if (verificarBloqueoMoraUi('importar historial ARCA')) return;
                  setModalImportarArcaAbierto(true);
                }}
                tema={tema}
                onToggleTema={handleToggleTema}
                onToast={mostrarToast}
              />
              </ErrorBoundary>
            )}

            {tabActiva === 'gastos' && (
              <ErrorBoundary
                nombreModulo="Gastos"
                resetKey={`${clienteActual.CUIT}-gastos-${gastosSubTabNonce}`}
                onVolverInicio={() => setTabActiva('inicio')}
              >
              <GastosTab
                key={clienteActual.CUIT}
                cliente={clienteActual}
                planInfo={clienteActual?.planInfo || null}
                ventas={ventasUnificadas}
                comprasGastos={portalData?.comprasGastos || []}
                solicitudesDocumentos={portalData?.solicitudesTramites || []}
                unidades={unidades}
                unidadActiva={unidadActiva}
                onSeleccionarUnidad={(u) => u?.id && setUnidadActivaId(u.id)}
                modoDemo={esSesionDemo}
                soloLecturaMora={soloLecturaMora}
                sharedFileNonce={sharedFileNonce}
                subTabExterna={gastosSubTabExterna}
                subTabNonce={gastosSubTabNonce}
                gastoFijoPrecargado={gastoFijoPrecargado}
                onConsumirGastoFijoPrecargado={() => setGastoFijoPrecargado(null)}
                clasificacionInicial={clasificacionGastoInicial}
                onConsumirClasificacionInicial={() => setClasificacionGastoInicial(null)}
                onGastoFijoPagadoConBoleta={(gastoId, fechaPago) =>
                  handleMarcarGastoFijoPagado(gastoId, {
                    viaComprobante: true,
                    fecha: fechaPago
                  })
                }
                onAnalizarComprobante={(payload) =>
                  analyzeReceipt({ cuit: sesion?.cuit || clienteActual.CUIT, pin: sesion?.pin || '', payload })
                }
                onSubirComprobante={handleSubirComprobante}
                onIrAMiMonotributoPago={() => {
                  setClasificacionGastoInicial(null);
                  setMonotributoSubTabExterna('cuota');
                  setMonotributoSubTabNonce((n) => n + 1);
                  setTabActiva('monotributo');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onRefrescar={handleRefrescar}
                actualizando={cargando}
                onAbrirUpgradePlan={abrirUpgradePlan}
                onToast={mostrarToast}
              />
              </ErrorBoundary>
            )}

            {tabActiva === 'monotributo' && (
              <ErrorBoundary
                nombreModulo="Mi Monotributo"
                resetKey={`${clienteActual.CUIT}-monotributo-${monotributoSubTabNonce}`}
                onVolverInicio={() => setTabActiva('inicio')}
              >
              <MiMonotributoTab
                key={clienteActual.CUIT}
                cliente={clienteActual}
                planInfo={clienteActual?.planInfo || null}
                calculos={calculosReales}
                reglasMixtas={reglasMixtas}
                unidades={unidades}
                alertasArca={portalData?.alertasArca || []}
                solicitudesDocumentos={portalData?.solicitudesTramites || []}
                ventas={ventasUnificadas}
                comprasGastos={portalData?.comprasGastos || []}
                cantidadDocumentos={(portalData?.solicitudesTramites || []).length}
                subTabExterna={monotributoSubTabExterna}
                subTabNonce={monotributoSubTabNonce}
                actualizando={cargando}
                esSesionDemo={esSesionDemo}
                soloLecturaMora={soloLecturaMora}
                onActualizarInforme={handleRefrescar}
                onNotificarAlertaEstudio={handleNotificarAlertaEstudio}
                onGuardarSuscripcionPush={(subData) =>
                  savePushSubscription({
                    cuit: sesion?.cuit || clienteActual.CUIT,
                    pin: sesion?.pin || '',
                    payload: subData
                  })
                }
                onSolicitarVep={handleSolicitarVep}
                onSolicitarConstancia={handleSolicitarConstancia}
                onSolicitarDocumento={handleSolicitarDocumento}
                onCrearUnidad={async (payloadUnidad) => {
                  if (!sesion || !clienteActual) return;
                  const res = await crearUnidadExplotacionCore({
                    cuit: sesion.cuit || clienteActual.CUIT,
                    pin: sesion.pin || '',
                    payload: payloadUnidad
                  });
                  if (Array.isArray(res?.unidades) && res.unidades.length > 0) {
                    setUnidades(res.unidades);
                    setPortalData((prev) => (prev ? { ...prev, unidadesCore: res.unidades } : prev));
                  }
                  mostrarToast(res?.mensaje || 'Unidad de explotación agregada.');
                }}
                onEliminarUnidad={async (unidadId) => {
                  if (!sesion || !clienteActual || !unidadId) return;
                  const res = await eliminarUnidadExplotacionCore({
                    cuit: sesion.cuit || clienteActual.CUIT,
                    pin: sesion.pin || '',
                    unidadId
                  });
                  if (Array.isArray(res?.unidades) && res.unidades.length > 0) {
                    setUnidades(res.unidades);
                    setPortalData((prev) => (prev ? { ...prev, unidadesCore: res.unidades } : prev));
                  }
                  mostrarToast(res?.mensaje || 'Unidad eliminada.');
                }}
                onDescargarArchivoDocumento={({ docId, download = true, fallbackFilename = '' }) =>
                  descargarArchivoDocumentoCore({
                    docId,
                    cuit: sesion?.cuit || clienteActual.CUIT,
                    pin: sesion?.pin || '',
                    download,
                    fallbackFilename
                  })
                }
                documentosVigentes={portalData?.documentosVigentes || clienteActual?.documentosVigentes || null}
                historialVep={portalData?.historialVep || clienteActual?.historialVep || []}
                ultimaConstanciaPago={portalData?.ultimaConstanciaPago || clienteActual?.ultimaConstanciaPago || null}
                onSubirComprobante={handleSubirComprobante}
                onAbrirUpgradePlan={abrirUpgradePlan}
                onAbrirImportarHistorialArca={() => {
                  if (verificarBloqueoMoraUi('importar historial ARCA')) return;
                  setModalImportarArcaAbierto(true);
                }}
                onToast={mostrarToast}
              />
              </ErrorBoundary>
            )}
            </ErrorBoundary>

            {/* PIE LEGAL, CONSULTA AL ESTUDIO Y ACCESO BIOMÉTRICO EN APP LOGUEADA */}
            <footer className="mt-6 pt-4 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setModalAvisosPush(true)}
                  className={`inline-flex items-center gap-1.5 font-bold hover:underline transition ${
                    estadoPushApp.suscriptoEnEsteCelular
                      ? 'text-emerald-700 hover:text-emerald-900'
                      : 'text-ladrillo hover:text-ladrillo-dark'
                  }`}
                >
                  {estadoPushApp.suscriptoEnEsteCelular ? (
                    <Bell className="w-3.5 h-3.5" />
                  ) : (
                    <BellRing className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {estadoPushApp.suscriptoEnEsteCelular
                      ? 'Avisos activados'
                      : 'Activar avisos en este celular'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalLegalPerfil(true)}
                  className="inline-flex items-center gap-1.5 font-bold text-petroleo hover:text-ladrillo hover:underline transition"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Legal y Privacidad (v2.1)</span>
                </button>

                {permiteWhatsappContador && (
                  <a
                    href={urlConsultarEstudio}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:text-emerald-900 hover:underline transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Consultar al Estudio</span>
                  </a>
                )}

                <span className="font-mono text-[10px] text-slate-400">v2.3-ia</span>
              </div>

              {biometriaDisponible &&
                (perfilBiometrico?.cuit === clienteActual.CUIT ? (
                  <button
                    type="button"
                    onClick={handleEliminarBiometria}
                    className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:text-red-700 transition"
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>Huella / PIN celular activo · Desactivar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={activandoBiometria}
                    onClick={handleActivarBiometria}
                    className="inline-flex items-center gap-1.5 font-bold text-petroleo hover:text-ladrillo transition"
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>Activar huella / rostro o PIN</span>
                  </button>
                ))}
            </footer>
          </main>
          </div>

          {/* BARRA INFERIOR FIJA (4 PESTAÑAS MÓVIL) */}
          <BottomNav
            tabActiva={tabActiva}
            onChangeTab={(nueva) => {
              setTabActiva(nueva);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            badgeAlertas={alertasAccionables.length}
            badgeVentas={
              tableroDiaGlobal.sinFacturarDigitalesCount +
              tableroDiaGlobal.fiadosPendientesCount +
              cantidadPendientes
            }
          />

          {/* ASISTENTE CONTABLE Y DE AYUDA FLOTANTE ("ASISTENTE GR") */}
          {permiteAsistenteGr && !soloLecturaMora && (
          <AsistenteGRWidget
            activeTab={tabActiva}
            subTab={subTabActualAsistente}
            cuit={sesion?.cuit || clienteActual.CUIT}
            pin={sesion?.pin || ''}
            cliente={clienteActual}
            contextoApp={contextoAsistenteApp}
            resumenFinanciero={resumenFinancieroActual}
            calculos={calculosReales}
            esSesionDemo={esSesionDemo}
            permiteWhatsapp={permiteWhatsappContador}
            whatsappEstudio={
              clienteActual?.whatsappEstudio ||
              clienteActual?.telefonoEstudio ||
              ESTUDIO_INFO.whatsappContacto ||
              '5493874071920'
            }
            ocultarBoton={
              modalLegalPerfil ||
              modalEstudio ||
              upgradeModal.abierto ||
              modalPrivacidad ||
              modalHijoAbierto ||
              Boolean(accionGlobalMsg) ||
              activandoBiometria
            }
            onNavigateTab={(tabDestino, subTabDestino = '') => {
              const destino = tabDestino || 'inicio';
              if (destino === 'ventas') {
                setVentasSubTabExterna(subTabDestino);
                setVentasSubTabNonce((n) => n + 1);
              } else if (destino === 'gastos') {
                setClasificacionGastoInicial(null);
                setGastosSubTabExterna(subTabDestino || 'cargar');
                setGastosSubTabNonce((n) => n + 1);
              } else if (destino === 'monotributo') {
                setMonotributoSubTabExterna(subTabDestino || 'cuanto');
                setMonotributoSubTabNonce((n) => n + 1);
              }
              setTabActiva(destino);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAbrirExtracto={handleIrASubirExtracto}
            onAbrirGastosFijos={() => {
              setTabActiva('inicio');
              setModalInicioExterno({ tipo: 'gastosFijos', nonce: Date.now() });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAbrirPrestamos={(solapa) => {
              setTabActiva('inicio');
              setModalInicioExterno({
                tipo: 'prestamos',
                solapa: solapa || (prestamosActivos.length > 0 ? 'mis' : 'evaluar'),
                nonce: Date.now()
              });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
          )}
        </div>
      )}

      {/* MODAL IMPORTAR HISTORIAL ARCA (12 MESES, SIN CLAVE FISCAL) */}
      {modalImportarArcaAbierto && clienteActual && (
        <ImportarHistorialArcaModal
          abierto={modalImportarArcaAbierto}
          cuit={sesion?.cuit || clienteActual.CUIT}
          pin={sesion?.pin || ''}
          puntoVenta={clienteActual?.Punto_Venta || clienteActual?.puntoVentaWs || null}
          ventasApp={portalData?.ventas || []}
          isDemo={esSesionDemo}
          habilitaSemaforoTopes={permiteSemaforoTopes}
          soloLecturaMora={soloLecturaMora}
          onImportComplete={async () => {
            await cargarHistorialArca(
              sesion?.cuit || clienteActual.CUIT,
              sesion?.pin || '',
              esSesionDemo
            );
            mostrarToast(
              permiteSemaforoTopes
                ? 'Historial ARCA actualizado en tus 12 meses.'
                : 'Historial ARCA importado para consulta y duplicado de comprobantes.'
            );
          }}
          onCerrar={() => setModalImportarArcaAbierto(false)}
        />
      )}

      {/* MODAL AVISOS Y PREFERENCIAS PUSH EN ESTE CELULAR */}
      {modalAvisosPush && clienteActual && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalAvisosPush(false)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo">
              <div className="flex items-center gap-2.5">
                <BellRing className="w-5 h-5 text-hueso" />
                <div>
                  <h4 className="font-extrabold text-sm sm:text-base">
                    Avisos en este celular
                  </h4>
                  <p className="text-[11px] text-petroleo-100">
                    Notificaciones de VEP, facturas, novedades y promociones
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalAvisosPush(false)}
                className="p-1.5 rounded-xl hover:bg-white/15"
                aria-label="Cerrar ajustes de avisos"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div
                className={`p-4 rounded-2xl border space-y-2.5 ${
                  estadoPushApp.suscriptoEnEsteCelular
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-orange-50/70 border-ladrillo/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-slate-900 text-sm flex items-center gap-2">
                    {estadoPushApp.suscriptoEnEsteCelular ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <BellRing className="w-4 h-4 text-ladrillo shrink-0" />
                    )}
                    {estadoPushApp.suscriptoEnEsteCelular
                      ? 'Avisos activados'
                      : 'Activar avisos en este celular'}
                  </span>
                </div>
                <p className="text-slate-600 leading-snug">
                  {estadoPushApp.suscriptoEnEsteCelular
                    ? 'Este dispositivo ya recibe notificaciones del estudio aunque la app esté cerrada.'
                    : estadoPushApp.permiso === 'denied'
                      ? 'Tenés las notificaciones bloqueadas en el navegador. Habilitalas desde Configuración del sitio.'
                      : 'Enterate al instante cuando el estudio suba tus VEPs, facturas o avisos importantes.'}
                </p>
                {estadoPushApp.soportado &&
                  !estadoPushApp.suscriptoEnEsteCelular &&
                  estadoPushApp.permiso !== 'denied' && (
                    <button
                      type="button"
                      disabled={activandoPushApp}
                      onClick={handleActivarAvisosPushApp}
                      className="w-full py-3 rounded-xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-xs shadow-sm"
                    >
                      {activandoPushApp
                        ? 'Activando avisos...'
                        : 'Activar avisos en este celular'}
                    </button>
                  )}
                {!estadoPushApp.soportado && (
                  <p className="text-[11px] font-bold text-slate-500">
                    Para recibir avisos nativos, abrí la app instalada desde Chrome (Android) o Pantalla de Inicio (iOS).
                  </p>
                )}
              </div>

              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-extrabold text-slate-900">
                    Recibir promociones y novedades del estudio
                  </p>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Separado de tus avisos de VEP y Facturas, que siguen llegando siempre.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={aceptaPromosPush}
                  aria-label="Recibir promociones y novedades del estudio"
                  disabled={guardandoPrefPromos}
                  onClick={handleTogglePromosPush}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                    aceptaPromosPush ? 'bg-petroleo' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                      aceptaPromosPush ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setModalAvisosPush(false)}
                className="w-full py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL LEGAL Y PRIVACIDAD DEL PERFIL (DESCARGA PDF + REVOCACIÓN) */}
      {modalLegalPerfil && clienteActual && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalLegalPerfil(false)}
        >
          <div
            className="bg-[#F8FAFC] w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-hueso" />
                <h4 className="font-extrabold text-base">Perfil — Legal y Privacidad</h4>
              </div>
              <button
                type="button"
                onClick={() => setModalLegalPerfil(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4">
              <ErrorBoundary
                compacto
                nombreModulo="Legal y Privacidad"
                resetKey={`legal-${modalLegalPerfil}`}
                onReset={() => setModalLegalPerfil(false)}
                onVolverInicio={() => {
                  setModalLegalPerfil(false);
                  setTabActiva('inicio');
                }}
              >
                <LegalPrivacidadCard
                  cliente={clienteActual}
                  consentimiento={consentimientoActual}
                  onRevocarConsentimiento={handleRevocarConsentimiento}
                  onVerPolitica={() => {
                    setModalLegalPerfil(false);
                    setModalPrivacidad(true);
                  }}
                  onToast={mostrarToast}
                  compacto
                />
              </ErrorBoundary>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MODO ESTUDIO (COMPATIBILIDAD CON CONTADOR / URL APPS SCRIPT) */}
      {modalEstudio && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalEstudio(false)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-hueso" />
                <h4 className="font-extrabold text-base">Modo Estudio Contable</h4>
              </div>
              <button
                type="button"
                onClick={() => setModalEstudio(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <form onSubmit={handleConsultarDirectorioEstudio} className="space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-petroleo mb-1">
                    URL Google Apps Script (/exec)
                  </label>
                  <input
                    type="url"
                    required
                    value={urlScriptInput}
                    onChange={(e) => setUrlScriptInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 text-xs font-mono focus:outline-none focus:border-petroleo"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-petroleo mb-1">
                    Clave del Estudio (ADMIN_PORTAL_KEY)
                  </label>
                  <input
                    type="password"
                    required
                    value={claveEstudioInput}
                    onChange={(e) => setClaveEstudioInput(e.target.value)}
                    placeholder="Clave privada del estudio..."
                    className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 text-sm font-bold focus:outline-none focus:border-petroleo"
                  />
                </div>
                <button
                  type="submit"
                  disabled={cargandoEstudio}
                  className="w-full py-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs"
                >
                  {cargandoEstudio ? 'Consultando planilla...' : 'Guardar URL y Abrir Directorio'}
                </button>
              </form>

              {directorioEstudio.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <p className="text-xs font-extrabold text-petroleo">
                    Clientes sincronizados ({directorioEstudio.length})
                  </p>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {directorioEstudio.map((cli, idx) => (
                      <div
                        key={cli.CUIT + idx}
                        className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-black text-slate-900 truncate">{cli.Cliente}</p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {formatCUIT(cli.CUIT)} • Cat. {cli.Categoria_Actual}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copiarLinkPrivado(cli)}
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold bg-ladrillo text-white px-2.5 py-1.5 rounded-lg shrink-0"
                        >
                          <Share2 className="w-3 h-3" />
                          <span>Link</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* MODAL MEJORA DE PLAN (BASICO / PLUS / ELITE) */}
      <ErrorBoundary
        compacto
        nombreModulo="Planes Monotributo"
        resetKey={`upgrade-${upgradeModal.abierto}`}
        onReset={() => setUpgradeModal({ abierto: false, motivo: '', recursoBloqueado: '' })}
        onVolverInicio={() => {
          setUpgradeModal({ abierto: false, motivo: '', recursoBloqueado: '' });
          setTabActiva('inicio');
        }}
      >
        <UpgradePlanModal
          abierto={upgradeModal.abierto}
          motivo={upgradeModal.motivo}
          recursoBloqueado={upgradeModal.recursoBloqueado}
          planActual={clienteActual?.planInfo || null}
          cliente={clienteActual}
          onCerrar={() => setUpgradeModal({ abierto: false, motivo: '', recursoBloqueado: '' })}
        />
      </ErrorBoundary>

      {/* MODAL POLÍTICA DE PRIVACIDAD Y TÉRMINOS DE USO (LEY 25.326) */}
      <ErrorBoundary
        compacto
        nombreModulo="Política de Privacidad"
        resetKey={`priv-${modalPrivacidad}`}
        onReset={() => setModalPrivacidad(false)}
        onVolverInicio={() => setModalPrivacidad(false)}
      >
        <PrivacyPolicyModal
          abierto={modalPrivacidad}
          onCerrar={() => setModalPrivacidad(false)}
          onAceptar={
            !clienteActual
              ? () => {
                  registrarConsentimientoPrivacidad(true);
                  setModalPrivacidad(false);
                }
              : undefined
          }
        />
      </ErrorBoundary>
    </>
  );
}
