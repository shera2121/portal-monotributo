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
  ShieldCheck
} from 'lucide-react';
import { formatCUIT } from '../utils/fiscalCalculations.js';
import {
  DOCUMENTOS_LEGALES_V21,
  ESTUDIO_LEGAL_META,
  VERSION_TERMINOS_VIGENTE,
  construirPayloadConsentimientoUnificado,
  detectarCanalDispositivo
} from '../utils/consentimiento.js';
import LoadingOverlay from './LoadingOverlay.jsx';

const TITULOS_LIMPIOS = {
  terminos: {
    tab: 'Términos de Uso',
    titulo: 'Términos y Condiciones de Uso'
  },
  privacidad: {
    tab: 'Privacidad',
    titulo: 'Política de Privacidad y Datos (Ley 25.326)'
  },
  autorizacion: {
    tab: 'Gestiones ARCA / DGR',
    titulo: 'Autorización para gestiones ante ARCA / DGR Salta'
  }
};

export default function ConsentimientoGate({
  cliente,
  consentimiento,
  onAceptarConsentimiento,
  onCerrarSesion
}) {
  const [docActivo, setDocActivo] = useState(DOCUMENTOS_LEGALES_V21[0].id);
  const [acordeonAbierto, setAcordeonAbierto] = useState('');
  const [aceptoTodo, setAceptoTodo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const esActualizacionVersion =
    consentimiento?.estado === 'DESACTUALIZADO' ||
    (Boolean(consentimiento?.versionAceptada) &&
      consentimiento?.versionAceptada !== VERSION_TERMINOS_VIGENTE);
  const esRevocado = consentimiento?.estado === 'REVOCADO';

  const docSeleccionado =
    DOCUMENTOS_LEGALES_V21.find((d) => d.id === docActivo) || DOCUMENTOS_LEGALES_V21[0];

  const handleConfirmar = async () => {
    setErrorMsg('');
    const { canal, userAgent } = detectarCanalDispositivo();
    const resPayload = construirPayloadConsentimientoUnificado({
      aceptoTodo,
      cliente,
      canal,
      userAgent
    });

    if (!resPayload.ok) {
      setErrorMsg(resPayload.error);
      return;
    }

    setEnviando(true);
    try {
      await onAceptarConsentimiento(resPayload.payload);
    } catch (err) {
      console.error('[ConsentimientoGate] Error al registrar consentimiento:', err);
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
        message="Guardando tu aceptación y respaldo en PDF..."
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
                Versión {VERSION_TERMINOS_VIGENTE}
              </span>
              <h1 className="text-sm sm:text-base font-black leading-tight mt-0.5 truncate">
                Condiciones del Servicio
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

      {/* Cuerpo principal bloqueante con margen cómodo para Android */}
      <main
        className="flex-1 w-full max-w-2xl mx-auto px-4 pt-5 pb-12 space-y-4"
        style={{ paddingBottom: 'calc(3rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* Encabezado calmo en Azul Petróleo */}
        <section className="bg-petroleo-50 border border-[#0F4C5C]/25 rounded-3xl p-4 space-y-1.5 shadow-sm">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0F4C5C] text-white flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4 text-[#FBF8CC]" />
            </div>
            <div className="space-y-1 text-xs text-slate-700 leading-relaxed">
              <p className="font-black text-[#0F4C5C] text-sm leading-snug">
                {esRevocado
                  ? 'Tu autorización anterior fue revocada'
                  : esActualizacionVersion
                    ? 'Actualizamos las condiciones del servicio'
                    : 'Antes de empezar'}
              </p>
              <p>
                {esRevocado
                  ? 'Para volver a usar la app, revisá y aceptá nuevamente las condiciones del servicio.'
                  : 'Revisá las condiciones del servicio para empezar. Al aceptar, te guardamos automáticamente una copia en PDF de respaldo.'}
              </p>
            </div>
          </div>
        </section>

        {/* Visor de los 3 documentos (sin prefijos Documento 01/02/03 ni repeticiones de versión) */}
        <section className="bg-white rounded-3xl shadow-sm border border-slate-200/90 overflow-hidden">
          <div className="px-4 pt-3 pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
            <span className="text-xs font-black text-[#0F4C5C]">Documentos incluidos</span>
            <span className="text-[11px] font-semibold text-slate-500">
              Tocá cualquiera para leer
            </span>
          </div>

          {/* Pestañas (sm+) */}
          <div className="hidden sm:grid grid-cols-3 gap-1.5 p-2 bg-slate-100 border-b border-slate-200">
            {DOCUMENTOS_LEGALES_V21.map((doc) => {
              const activo = docActivo === doc.id;
              const titulos = TITULOS_LIMPIOS[doc.id] || {
                tab: doc.tituloCorto,
                titulo: doc.tituloCompleto
              };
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
                  <span>{titulos.tab}</span>
                </button>
              );
            })}
          </div>

          {/* Contenido de pestaña activa (sm+) */}
          <div className="hidden sm:block p-5 max-h-[320px] overflow-y-auto space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <h2 className="text-sm font-black text-[#0F4C5C] border-b border-slate-200 pb-2">
              {(TITULOS_LIMPIOS[docSeleccionado.id] || {}).titulo || docSeleccionado.tituloCompleto}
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
              const titulos = TITULOS_LIMPIOS[doc.id] || {
                tab: doc.tituloCorto,
                titulo: doc.tituloCompleto
              };
              return (
                <div key={doc.id}>
                  <button
                    type="button"
                    onClick={() => setAcordeonAbierto(abierto ? '' : doc.id)}
                    className={`w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left transition ${
                      abierto ? 'bg-[#0F4C5C] text-white' : 'bg-white text-[#0F4C5C]'
                    }`}
                  >
                    <span className="text-xs font-extrabold leading-snug">
                      {titulos.titulo}
                    </span>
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

        {/* Casilla única unificada + Acciones */}
        <section className="bg-white rounded-3xl shadow-sm border border-slate-200/90 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0F4C5C]" />
            <h3 className="text-xs sm:text-sm font-black text-[#0F4C5C]">
              Confirmación para ingresar
            </h3>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl border-2 border-slate-200 bg-[#F8FAFC] cursor-pointer hover:border-[#0F4C5C]/50 transition">
            <input
              type="checkbox"
              checked={aceptoTodo}
              onChange={(e) => {
                setAceptoTodo(e.target.checked);
                if (errorMsg) setErrorMsg('');
              }}
              className="mt-0.5 w-4 h-4 rounded accent-[#0F4C5C] shrink-0 cursor-pointer"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              Leí y acepto los <strong>Términos y Condiciones de Uso</strong>, la{' '}
              <strong>Política de Privacidad</strong> con consentimiento expreso para transferencia
              internacional de datos (Art. 12, Ley 25.326) y la{' '}
              <strong>Autorización para gestiones ante ARCA / DGR Salta</strong>.
            </span>
          </label>

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={!aceptoTodo || enviando}
              onClick={handleConfirmar}
              className="w-full py-4 px-4 rounded-2xl bg-[#E36414] hover:bg-[#c8530c] disabled:opacity-50 text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
            >
              {aceptoTodo ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <FileCheck2 className="w-4 h-4 shrink-0" />
              )}
              <span>{enviando ? 'Guardando...' : 'Aceptar y entrar a la app'}</span>
            </button>

            <button
              type="button"
              disabled={enviando}
              onClick={onCerrarSesion}
              className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs transition"
            >
              No acepto — Cerrar sesión
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
