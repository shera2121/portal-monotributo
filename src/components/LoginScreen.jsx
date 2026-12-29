import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Crown,
  Fingerprint,
  KeyRound,
  Lock,
  MessageCircle,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck
} from 'lucide-react';
import { ESTUDIO_INFO } from '../config.js';
import { DEMO_RESERVED_CREDENTIALS } from '../lib/demoMockData.ts';
import { cleanCUIT, formatCUIT } from '../utils/fiscalCalculations.js';
import { debeMostrarOverlayVerificacion } from '../utils/loginAccessState.js';
import InstallPwaBanner from './InstallPwaBanner.jsx';
import LoadingOverlay from './LoadingOverlay.jsx';

const TITULO_SUSPENSION_DEFAULT =
  'Suspensión temporal. Comunicate con GR Estudio Impositivo Digital para regularizar tu situación.';

export default function LoginScreen({
  onLogin,
  onIngresarModoDemo,
  cargando,
  errorExterno,
  suspensionInfo = null,
  onLimpiarSuspension,
  planBloqueadoInfo = null,
  onLimpiarPlanBloqueado,
  modoDemo,
  onAbrirModoEstudio,
  privacidadAceptada,
  onTogglePrivacidad,
  onAbrirPrivacidad,
  biometriaDisponible,
  motivoSinBiometria,
  perfilBiometrico,
  onLoginBiometrico,
  onEliminarBiometria
}) {
  const [cuitVisual, setCuitVisual] = useState('');
  const [pin, setPin] = useState('');
  const [errorLocal, setErrorLocal] = useState('');
  const [errorBiometria, setErrorBiometria] = useState('');
  const [verificandoBio, setVerificandoBio] = useState(false);

  const handleCuitChange = (e) => {
    setCuitVisual(formatCUIT(e.target.value));
    if (errorLocal) setErrorLocal('');
    if (errorBiometria) setErrorBiometria('');
  };

  const validarConsentimiento = () => {
    if (!privacidadAceptada) {
      setErrorLocal(
        'Debés aceptar la Política de Privacidad y Términos de Uso antes de ingresar.'
      );
      return false;
    }
    return true;
  };

  const cuitLimpioActual = cleanCUIT(cuitVisual);
  const pinLimpioActual = pin.trim();
  const cuitEsValido = /^\d{11}$/.test(cuitLimpioActual);
  const pinEsValido = pinLimpioActual.length > 0;
  const estaProcesandoLogin = Boolean(cargando || verificandoBio);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (estaProcesandoLogin) return;
    setErrorLocal('');
    if (!validarConsentimiento()) return;

    const cuitLimpio = cleanCUIT(cuitVisual);
    const pinLimpio = pin.trim();

    if (!/^\d{11}$/.test(cuitLimpio)) {
      setErrorLocal('Ingresá un CUIT válido de exactamente 11 dígitos numéricos (ej: 20-34567890-4).');
      return;
    }
    if (!pinLimpio) {
      setErrorLocal('Ingresá tu PIN DE ACCESO entregado por el estudio. No puede estar vacío.');
      return;
    }

    await onLogin({ cuit: cuitLimpio, pin: pinLimpio });
  };

  const handleIngresarDemo = async () => {
    if (estaProcesandoLogin) return;
    setErrorLocal('');
    setErrorBiometria('');
    if (onIngresarModoDemo) {
      await onIngresarModoDemo();
      return;
    }
    if (!validarConsentimiento()) return;
    setCuitVisual(DEMO_RESERVED_CREDENTIALS.cuitFormateado);
    setPin(DEMO_RESERVED_CREDENTIALS.pin);
    await onLogin({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      isDemo: true
    });
  };

  const handleClickBiometria = async () => {
    if (estaProcesandoLogin) return;
    setErrorLocal('');
    setErrorBiometria('');
    if (!validarConsentimiento()) return;
    setVerificandoBio(true);
    try {
      await onLoginBiometrico();
    } catch (err) {
      // Bloqueo estricto: nunca inicia sesión ante fallo o cancelación
      setErrorBiometria(
        err?.message ||
          'No se pudo validar la huella o el PIN del celular. Intentá nuevamente o ingresá con tu CUIT y PIN del estudio.'
      );
    } finally {
      setVerificandoBio(false);
    }
  };

  const errorMostrar = errorLocal || errorExterno;
  const estaSuspendido = Boolean(suspensionInfo && suspensionInfo.suspendido === true);
  const sinPlanHabilitado =
    !estaSuspendido && Boolean(planBloqueadoInfo && planBloqueadoInfo.sinPlanHabilitado === true);
  const mostrarOverlayAcceso = debeMostrarOverlayVerificacion({
    cargando,
    verificandoBio,
    estaSuspendido,
    sinPlanHabilitado
  });
  const cuitSuspendidoFormateado = formatCUIT(
    suspensionInfo?.cuit || cuitVisual || perfilBiometrico?.cuit || ''
  );
  const cuitSinPlanFormateado = formatCUIT(
    planBloqueadoInfo?.cuit || cuitVisual || perfilBiometrico?.cuit || ''
  );
  const mensajeWhatsappSuspension = `Hola GR Estudio Impositivo Digital, me figura un aviso de ${
    suspensionInfo?.estado || 'Suspensión temporal'
  } en el Portal de Autogestión${
    cuitSuspendidoFormateado ? ` (CUIT ${cuitSuspendidoFormateado})` : ''
  }. Quisiera regularizar mi situación.`;
  const urlWhatsappSuspension = `https://wa.me/${ESTUDIO_INFO.whatsappContacto || ''}?text=${encodeURIComponent(
    mensajeWhatsappSuspension
  )}`;

  const mensajeWhatsappActivarPlan = `Hola ${ESTUDIO_INFO.nombreCompleto}, mi cuenta ya está registrada${
    planBloqueadoInfo?.clienteNombre ? ` (${planBloqueadoInfo.clienteNombre})` : ''
  }${
    cuitSinPlanFormateado ? ` — CUIT ${cuitSinPlanFormateado}` : ''
  }, y quisiera activar mi Plan Esencial, Plus o Integral en el Portal de Autogestión.`;
  const urlWhatsappActivarPlan = `https://wa.me/${ESTUDIO_INFO.whatsappContacto || ''}?text=${encodeURIComponent(
    mensajeWhatsappActivarPlan
  )}`;

  const handleVolverCambiarCuit = () => {
    setCuitVisual('');
    setPin('');
    setErrorLocal('');
    setErrorBiometria('');
    onLimpiarSuspension?.();
    onLimpiarPlanBloqueado?.();
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between">
      <LoadingOverlay visible={mostrarOverlayAcceso} message="Verificando acceso..." />
      {/* Cabecera Institucional */}
      <div className="bg-petroleo text-white border-b-4 border-ladrillo px-4 pt-8 pb-12">
        <div className="max-w-md mx-auto text-center space-y-3">
          <div className="w-24 h-24 rounded-full bg-white p-1.5 flex items-center justify-center mx-auto shadow-lg ring-4 ring-white/20">
            <img
              src="/logo-gr.png"
              alt="GR Estudio Impositivo Digital — Germán Read Contador Público"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <div>
            <span className="inline-block text-[11px] font-extrabold uppercase tracking-widest px-3 py-0.5 rounded-full bg-white/15 text-hueso">
              {ESTUDIO_INFO.razonSocial}
            </span>
            <h1 className="text-2xl font-black tracking-tight mt-1.5">
              {ESTUDIO_INFO.nombreCompleto}
            </h1>
            <p className="text-xs text-petroleo-100 mt-1">
              Portal de Autogestión Monotributo • Comprobantes, Facturas y Trámites
            </p>
          </div>
        </div>
      </div>

      {/* Tarjeta de Acceso */}
      <main className="flex-1 px-4 -mt-7 pb-8">
        <div className="max-w-md mx-auto">
          <InstallPwaBanner />

          {estaSuspendido ? (
            <section className="bg-[#FBF8CC] rounded-3xl shadow-xl border-2 border-[#E36414] p-6 space-y-5">
              <div className="flex flex-col items-center text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-[#E36414]/15 border border-[#E36414]/40 text-[#E36414] flex items-center justify-center shadow-sm">
                  <AlertTriangle className="w-8 h-8" />
                </div>

                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-[#E36414] text-white">
                  Estado: {suspensionInfo.estado || 'Suspendido'}
                </span>

                <h2 className="text-base sm:text-lg font-black text-[#0F4C5C] leading-snug">
                  {suspensionInfo.titulo || TITULO_SUSPENSION_DEFAULT}
                </h2>

                {cuitSuspendidoFormateado && (
                  <p className="text-xs font-mono font-bold text-[#0F4C5C]/80">
                    CUIT consultado: {cuitSuspendidoFormateado}
                  </p>
                )}
              </div>

              {Boolean(String(suspensionInfo.motivo || '').trim()) && (
                <div className="rounded-2xl bg-white/90 border border-[#E36414]/40 p-4 space-y-1 text-left shadow-sm">
                  <span className="block text-[11px] font-black uppercase tracking-wide text-[#E36414]">
                    Detalle registrado:
                  </span>
                  <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                    {suspensionInfo.motivo}
                  </p>
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <a
                  href={urlWhatsappSuspension}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-4 rounded-2xl bg-[#0F4C5C] hover:bg-[#0B3B47] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <MessageCircle className="w-5 h-5 shrink-0 text-[#FBF8CC]" />
                  <span>Contactar al Estudio por WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={handleVolverCambiarCuit}
                  className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-50 border-2 border-[#0F4C5C]/25 text-[#0F4C5C] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Volver / Cambiar CUIT</span>
                </button>
              </div>
            </section>
          ) : sinPlanHabilitado ? (
            <section className="bg-white rounded-3xl shadow-xl border-2 border-petroleo/25 overflow-hidden">
              <div className="bg-petroleo-50 border-b border-petroleo/15 px-6 py-5 text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-petroleo text-hueso flex items-center justify-center mx-auto shadow-md">
                  <Crown className="w-7 h-7" />
                </div>

                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-ladrillo text-white">
                  {planBloqueadoInfo?.estadoPlan === 'INACTIVO'
                    ? 'Plan del Portal: Inactivo'
                    : 'Plan del Portal: Pendiente de activación'}
                </span>

                <h2 className="text-base sm:text-lg font-black text-petroleo leading-snug">
                  {planBloqueadoInfo?.titulo || 'Activá tu plan del Portal de Autogestión'}
                </h2>

                {(planBloqueadoInfo?.clienteNombre || cuitSinPlanFormateado) && (
                  <p className="text-xs font-bold text-slate-600">
                    {planBloqueadoInfo?.clienteNombre ? `${planBloqueadoInfo.clienteNombre} · ` : ''}
                    {cuitSinPlanFormateado ? `CUIT ${cuitSinPlanFormateado}` : ''}
                  </p>
                )}
              </div>

              <div className="p-6 space-y-5">
                <div className="rounded-2xl bg-hueso/70 border border-hueso-border p-4 text-center space-y-1.5">
                  <p className="text-xs sm:text-sm font-bold text-petroleo leading-relaxed">
                    {planBloqueadoInfo?.mensaje ||
                      'Tu cuenta está registrada, pero aún no tenés un plan del Portal de Autogestión habilitado. Escribinos por WhatsApp para activar tu Plan Esencial, Plus o Integral.'}
                  </p>
                  <p className="text-[11px] text-slate-600 font-medium">
                    {ESTUDIO_INFO.nombreCompleto} ({ESTUDIO_INFO.razonSocial})
                  </p>
                </div>

                <div className="space-y-2.5">
                  <a
                    href={urlWhatsappActivarPlan}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
                  >
                    <MessageCircle className="w-5 h-5 shrink-0" />
                    <span>Escribinos por WhatsApp para activar tu plan</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleVolverCambiarCuit}
                    className="w-full py-3 px-4 rounded-2xl bg-slate-50 hover:bg-slate-100 border-2 border-petroleo/20 text-petroleo font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>Volver al inicio</span>
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section className="bg-white rounded-3xl shadow-xl border border-slate-200/80 p-6 space-y-5">
            {/* CTA principal en primera línea: acceso Demo 1-tap sin scroll */}
            <div className="pb-4 border-b border-slate-100 space-y-2">
              <button
                type="button"
                onClick={handleIngresarDemo}
                disabled={estaProcesandoLogin}
                className="w-full bg-[#E36414] hover:bg-[#c5540e] disabled:opacity-60 text-white font-black text-sm sm:text-base py-3.5 px-4 rounded-2xl shadow-md transition active:scale-[0.99] flex flex-col items-center justify-center gap-0.5 text-center"
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#FBF8CC] shrink-0" />
                  <span>Probar Demo</span>
                </span>
                <span className="text-[11px] font-semibold text-white/95 leading-tight">
                  Explorá la app exclusiva para Monotributistas sin registrarte
                </span>
              </button>
            </div>

            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-11 h-11 rounded-2xl bg-petroleo-50 text-petroleo flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-black text-petroleo leading-tight">
                  Acceso de Clientes
                </h2>
                <p className="text-xs text-slate-500">
                  Ingresá una sola vez: tu sesión queda guardada en el celular.
                </p>
              </div>
            </div>

            {/* INGRESO RÁPIDO CON BIOMETRÍA / PIN DEL CELULAR (SI ESTÁ VINCULADO) */}
            {biometriaDisponible && perfilBiometrico && (
              <div className="bg-petroleo-50/90 border-2 border-petroleo/25 rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-petroleo block">
                      Acceso rápido en este dispositivo
                    </span>
                    <p className="text-sm font-black text-slate-900 truncate mt-0.5">
                      {perfilBiometrico.nombre || 'Contribuyente'}
                    </p>
                    <p className="text-xs font-mono text-slate-600">
                      CUIT: {formatCUIT(perfilBiometrico.cuit)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onEliminarBiometria}
                    title="Quitar acceso biométrico de este dispositivo"
                    className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={cargando || verificandoBio}
                  onClick={handleClickBiometria}
                  className="w-full py-3.5 px-4 rounded-2xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <Fingerprint className="w-5 h-5 text-hueso shrink-0" />
                  <span>
                    {verificandoBio
                      ? 'Verificando identidad del celular...'
                      : 'Ingresar con huella / rostro o PIN del celular'}
                  </span>
                </button>

                {errorBiometria && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorBiometria}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <div className="h-px bg-petroleo/15 flex-1" />
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    o ingresá con CUIT y PIN
                  </span>
                  <div className="h-px bg-petroleo/15 flex-1" />
                </div>
              </div>
            )}

            {/* AVISO EXPLICATIVO SI EL DISPOSITIVO NO SOPORTA WEBAUTHN O NO TIENE BIOMETRÍA */}
            {!biometriaDisponible && motivoSinBiometria && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-600 flex items-start gap-2">
                <Fingerprint className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>{motivoSinBiometria}</span>
              </div>
            )}

            {modoDemo && (
              <div className="bg-hueso border border-hueso-border rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-ladrillo shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-800 space-y-0.5">
                    <p className="font-extrabold text-petroleo">Modo Demostración Activo</p>
                    <p>
                      CUIT: <strong className="font-mono">{DEMO_RESERVED_CREDENTIALS.cuitFormateado}</strong> • PIN:{' '}
                      <strong className="font-mono">{DEMO_RESERVED_CREDENTIALS.pin}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleIngresarDemo}
                  disabled={cargando}
                  className="w-full py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white text-xs font-extrabold transition active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  <UserCheck className="w-4 h-4 text-hueso" />
                  <span>Ingresar rápido con Cuenta Demo</span>
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-cuit" className="block text-xs font-extrabold uppercase tracking-wide text-petroleo mb-1.5">
                  1. CUIT (11 dígitos)
                </label>
                <input
                  id="login-cuit"
                  type="text"
                  inputMode="numeric"
                  autoComplete="username"
                  required
                  value={cuitVisual}
                  onChange={handleCuitChange}
                  placeholder="20-34567890-4"
                  className="w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-base font-bold tracking-wide text-slate-900 focus:outline-none focus:border-petroleo transition"
                />
              </div>

              <div>
                <label htmlFor="login-pin" className="block text-xs font-extrabold uppercase tracking-wide text-petroleo mb-1.5">
                  2. PIN DE ACCESO
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-pin"
                    type="text"
                    inputMode="numeric"
                    autoComplete="current-password"
                    required
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (errorLocal) setErrorLocal('');
                    }}
                    placeholder="Ej: 1450788980"
                    className="w-full pl-10 pr-4 py-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-base font-bold text-slate-900 focus:outline-none focus:border-petroleo transition"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Es el código personal provisto por el estudio (compatible con tu anterior código de Telegram).
                </p>
              </div>

              {/* CASILLA OBLIGATORIA DE POLÍTICA DE PRIVACIDAD Y TÉRMINOS */}
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={privacidadAceptada}
                    onChange={(e) => {
                      onTogglePrivacidad(e.target.checked);
                      if (errorLocal) setErrorLocal('');
                    }}
                    className="mt-0.5 w-4 h-4 rounded accent-[#0F4C5C] shrink-0 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700 leading-snug">
                    Leí y acepto la{' '}
                    <strong>Política de Privacidad (Ley 25.326)</strong> y los{' '}
                    <strong>Términos de Uso</strong> de GR Servicios Contables, incluido el procesamiento asistido por IA de comprobantes.
                  </span>
                </label>
                <button
                  type="button"
                  onClick={onAbrirPrivacidad}
                  className="inline-flex items-center gap-1.5 text-xs font-extrabold text-petroleo hover:text-ladrillo underline ml-6 transition"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Ver Política de Privacidad y Términos</span>
                </button>
              </div>

              {errorMostrar && (
                <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMostrar}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={estaProcesandoLogin || !privacidadAceptada || !cuitEsValido || !pinEsValido}
                className="w-full bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-50 text-white font-extrabold text-sm py-4 rounded-2xl shadow-md transition active:scale-[0.99]"
              >
                {estaProcesandoLogin ? 'Ingresando a tu portal...' : 'Ingresar a mi Portal'}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                Conexión segura vía estudio
              </span>
              <button
                type="button"
                onClick={onAbrirModoEstudio}
                className="font-bold text-petroleo hover:underline shrink-0"
              >
                Modo Estudio
              </button>
            </div>
          </section>
          )}
        </div>
      </main>

      <footer className="text-center text-[11px] text-slate-400 pb-6 px-4 space-y-1">
        <p>GR Estudio Impositivo Digital • GR Servicios Contables</p>
        <button
          type="button"
          onClick={onAbrirPrivacidad}
          className="text-petroleo font-bold hover:underline"
        >
          Política de Privacidad y Términos de Uso
        </button>
      </footer>
    </div>
  );
}
