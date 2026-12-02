import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  LogOut,
  Mail,
  Shield,
  ShieldAlert
} from 'lucide-react';
import { formatCUIT } from '../utils/fiscalCalculations.js';
import {
  DOCUMENTOS_LEGALES_V21,
  ESTUDIO_LEGAL_META,
  VERSION_TERMINOS_VIGENTE,
  detectarCanalDispositivo
} from '../utils/consentimiento.js';
import LoadingOverlay from './LoadingOverlay.jsx';

export default function ConsentimientoGate({
  cliente,
  consentimiento,
  onAceptarConsentimiento,
  onCerrarSesion
}) {
  const [docActivo, setDocActivo] = useState(DOCUMENTOS_LEGALES_V21[0].id);
  const [acordeonAbierto, setAcordeonAbierto] = useState(DOCUMENTOS_LEGALES_V21[0].id);
  const [aceptoTerminos, setAceptoTerminos] = useState(false);
  const [aceptoPrivacidad, setAceptoPrivacidad] = useState(false);
  const [aceptoAutorizacion, setAceptoAutorizacion] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const todasMarcadas = aceptoTerminos && aceptoPrivacidad && aceptoAutorizacion;
  const esActualizacionVersion =
    consentimiento?.estado === 'DESACTUALIZADO' ||
    (Boolean(consentimiento?.versionAceptada) &&
      consentimiento?.versionAceptada !== VERSION_TERMINOS_VIGENTE);
  const esRevocado = consentimiento?.estado === 'REVOCADO';

  const docSeleccionado =
    DOCUMENTOS_LEGALES_V21.find((d) => d.id === docActivo) || DOCUMENTOS_LEGALES_V21[0];

  const handleConfirmar = async () => {
    setErrorMsg('');
    if (!todasMarcadas) {
      setErrorMsg(
        'Para continuar debés marcar las 3 casillas confirmando Términos, Política de Privacidad (incl. Art. 12 Ley 25.326) y Autorización Automatizada v2.1.'
      );
      return;
    }

    setEnviando(true);
    try {
      const { canal, userAgent } = detectarCanalDispositivo();
      await onAceptarConsentimiento({
        nombre: cliente?.Cliente || 'Cliente',
        canal,
        userAgent,
        aceptoTerminos: true,
        aceptoPrivacidad: true,
        aceptoAutorizacion: true,
        confirmado: true
      });
    } catch (err) {
      console.error('[ConsentimientoGate] Error al registrar consentimiento v2.1:', err);
      setErrorMsg(
        err?.message ||
          'No se pudo registrar tu aceptación en este momento. Intentá nuevamente en unos segundos.'
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <LoadingOverlay
        visible={enviando}
        message="Registrando acuerdo legal v2.1, generando PDF y huella SHA-256..."
      />

      {/* Cabecera Corporativa GR */}
      <header className="bg-[#0F4C5C] text-white border-b-4 border-[#E36414] px-4 py-5 shadow-md">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full bg-white p-1 flex items-center justify-center shadow ring-2 ring-[#FBF8CC]/40 shrink-0">
              <img
                src="/logo-gr.png"
                alt="GR Estudio Impositivo Digital"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/15 text-[#FBF8CC]">
                Versión {VERSION_TERMINOS_VIGENTE} Obligatoria
              </span>
              <h1 className="text-sm sm:text-base font-black leading-tight mt-0.5 truncate">
                Aceptación Legal y Privacidad
              </h1>
              <p className="text-[11px] text-petroleo-100 truncate">
                {cliente?.Cliente || 'Contribuyente'} • CUIT {formatCUIT(cliente?.CUIT || '')}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={enviando}
            onClick={onCerrarSesion}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold bg-white/15 hover:bg-white/25 text-white px-3 py-2 rounded-xl border border-white/25 shrink-0 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Salir</span>
          </button>
        </div>
      </header>

      {/* Cuerpo principal bloqueante */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-5 space-y-4">
        {/* Aviso contextual */}
        <section className="bg-[#FBF8CC] border-2 border-[#E36414] rounded-3xl p-4 space-y-2 shadow-sm">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#E36414] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-slate-800 leading-relaxed">
              <p className="font-black text-[#0F4C5C] text-sm leading-snug">
                {esRevocado
                  ? 'Tu consentimiento anterior figura revocado'
                  : esActualizacionVersion
                    ? `Actualizamos el acuerdo legal a la Versión ${VERSION_TERMINOS_VIGENTE}`
                    : `Antes de operar en el Portal / App Android, necesitamos tu aceptación (Versión ${VERSION_TERMINOS_VIGENTE})`}
              </p>
              <p>
                {esRevocado
                  ? 'Para volver a utilizar la App Android y el Portal de Autogestión debés aceptar nuevamente los 3 documentos legales vigentes. Si preferís continuar por canales tradicionales, podés cerrar sesión.'
                  : esActualizacionVersion
                    ? `Tenías registrada la versión ${consentimiento.versionAceptada}. Revisá y aceptá los 3 documentos actualizados para la App Android y Portal PWA.`
                    : 'Leé los 3 documentos legales del estudio y confirmá tu consentimiento. Al aceptar generaremos automáticamente tu copia firmada en PDF con huella criptográfica SHA-256.'}
              </p>
            </div>
          </div>
        </section>

        {/* Visor de los 3 documentos (Pestañas en escritorio / Acordeones táctiles en móvil) */}
        <section className="bg-white rounded-3xl shadow-sm border border-slate-200/90 overflow-hidden">
          {/* Pestañas (sm+) */}
          <div className="hidden sm:grid grid-cols-3 gap-1.5 p-2 bg-slate-100 border-b border-slate-200">
            {DOCUMENTOS_LEGALES_V21.map((doc) => {
              const activo = docActivo === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setDocActivo(doc.id)}
                  className={`py-2.5 px-3 rounded-2xl text-xs font-extrabold transition text-center ${
                    activo
                      ? 'bg-[#0F4C5C] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#0F4C5C] hover:bg-white/70'
                  }`}
                >
                  <span className="block text-[10px] opacity-80">Doc. {doc.numero}</span>
                  <span>{doc.tituloCorto}</span>
                </button>
              );
            })}
          </div>

          {/* Contenido de pestaña activa (sm+) */}
          <div className="hidden sm:block p-5 max-h-[340px] overflow-y-auto space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <h2 className="text-sm font-black text-[#0F4C5C] border-b border-slate-200 pb-2">
              {docSeleccionado.tituloCompleto}
            </h2>
            {docSeleccionado.secciones.map((sec, idx) => (
              <div key={idx} className="space-y-1">
                <h3 className="font-extrabold text-[#0F4C5C] text-xs">{sec.subtitulo}</h3>
                {sec.parrafos.map((p, pIdx) => (
                  <p key={pIdx} className="whitespace-pre-line">
                    {p}
                  </p>
                ))}
              </div>
            ))}
          </div>

          {/* Acordeones móviles (< sm) */}
          <div className="sm:hidden divide-y divide-slate-200">
            {DOCUMENTOS_LEGALES_V21.map((doc) => {
              const abierto = acordeonAbierto === doc.id;
              return (
                <div key={doc.id}>
                  <button
                    type="button"
                    onClick={() => setAcordeonAbierto(abierto ? '' : doc.id)}
                    className={`w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left transition ${
                      abierto ? 'bg-[#0F4C5C] text-white' : 'bg-white text-[#0F4C5C]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span
                        className={`block text-[10px] font-black uppercase tracking-wider ${
                          abierto ? 'text-[#FBF8CC]' : 'text-[#E36414]'
                        }`}
                      >
                        Documento {doc.numero} • v{doc.version}
                      </span>
                      <span className="text-xs font-extrabold leading-snug block">
                        {doc.tituloCompleto}
                      </span>
                    </div>
                    {abierto ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  {abierto && (
                    <div className="p-4 max-h-72 overflow-y-auto bg-[#F8FAFC] space-y-3 text-xs text-slate-700 leading-relaxed">
                      {doc.secciones.map((sec, idx) => (
                        <div key={idx} className="space-y-1">
                          <h3 className="font-extrabold text-[#0F4C5C] text-xs">{sec.subtitulo}</h3>
                          {sec.parrafos.map((p, pIdx) => (
                            <p key={pIdx} className="whitespace-pre-line">
                              {p}
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pie identificatorio del Estudio */}
          <div className="bg-slate-50 border-t border-slate-200 px-4 py-2.5 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-1.5">
            <span>
              <strong>{ESTUDIO_LEGAL_META.responsable}</strong> • CUIT {ESTUDIO_LEGAL_META.cuit}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#0F4C5C]">
              <Mail className="w-3 h-3 text-[#E36414]" />
              {ESTUDIO_LEGAL_META.correo}
            </span>
          </div>
        </section>

        {/* 3 Casillas obligatorias + Acciones */}
        <section className="bg-white rounded-3xl shadow-sm border border-slate-200/90 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0F4C5C]" />
            <h3 className="text-xs sm:text-sm font-black text-[#0F4C5C]">
              Confirmación obligatoria (Versión {VERSION_TERMINOS_VIGENTE})
            </h3>
          </div>

          <div className="space-y-3">
            <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] cursor-pointer hover:border-[#0F4C5C]/40 transition">
              <input
                type="checkbox"
                checked={aceptoTerminos}
                onChange={(e) => {
                  setAceptoTerminos(e.target.checked);
                  if (errorMsg) setErrorMsg('');
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[#0F4C5C] shrink-0 cursor-pointer"
              />
              <span className="text-xs text-slate-700 leading-snug">
                Leí y acepto el <strong>Documento 01 – Términos y Condiciones de Uso</strong> de la
                App Android y Portal de Autogestión (Versión {VERSION_TERMINOS_VIGENTE}), incluyendo
                su carácter voluntario y la custodia de mi PIN personal.
              </span>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] cursor-pointer hover:border-[#0F4C5C]/40 transition">
              <input
                type="checkbox"
                checked={aceptoPrivacidad}
                onChange={(e) => {
                  setAceptoPrivacidad(e.target.checked);
                  if (errorMsg) setErrorMsg('');
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[#0F4C5C] shrink-0 cursor-pointer"
              />
              <span className="text-xs text-slate-700 leading-snug">
                Leí y acepto el{' '}
                <strong>Documento 02 – Política de Privacidad (Ley 25.326, v{VERSION_TERMINOS_VIGENTE})</strong>{' '}
                y presto <strong>consentimiento expreso para la transferencia internacional</strong>{' '}
                de datos (Art. 12, Ley 25.326) hacia Google Workspace/Gemini, Vercel y Telegram
                (notificaciones internas del estudio).
              </span>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] cursor-pointer hover:border-[#0F4C5C]/40 transition">
              <input
                type="checkbox"
                checked={aceptoAutorizacion}
                onChange={(e) => {
                  setAceptoAutorizacion(e.target.checked);
                  if (errorMsg) setErrorMsg('');
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[#0F4C5C] shrink-0 cursor-pointer"
              />
              <span className="text-xs text-slate-700 leading-snug">
                Otorgo el{' '}
                <strong>
                  Documento 03 – Autorización Específica para Gestiones y Operaciones Automatizadas
                  (v{VERSION_TERMINOS_VIGENTE})
                </strong>{' '}
                (procesamiento de comprobantes, seguimiento Monotributo y solicitudes ante ARCA /
                DGR Salta bajo control profesional).
              </span>
            </label>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={!todasMarcadas || enviando}
              onClick={handleConfirmar}
              className="w-full py-4 px-4 rounded-2xl bg-[#E36414] hover:bg-[#c8530c] disabled:opacity-50 text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
            >
              {todasMarcadas ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <FileCheck2 className="w-4 h-4 shrink-0" />
              )}
              <span>{enviando ? 'Registrando aceptación...' : 'Acepto y deseo continuar'}</span>
            </button>

            <button
              type="button"
              disabled={enviando}
              onClick={onCerrarSesion}
              className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs transition"
            >
              No acepto — Cerrar sesión (seguir por correo o atención presencial)
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
