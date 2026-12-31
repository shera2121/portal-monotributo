import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  MessageCircle,
  MessageSquareText,
  Send,
  Trash2,
  X
} from 'lucide-react';
import { consultarAsistenteGR } from '../services/api.js';
import {
  BURBUJA_AUTO_HIDE_MOBILE_MS,
  STORAGE_BURBUJA_ASISTENTE_KEY,
  construirUrlWhatsappAsistente,
  debeMostrarBurbujaAsistente,
  normalizarAccionAsistente,
  obtenerSugerenciasContextuales,
  obtenerTextoBurbujaAsistente,
  resolverConsultaAsistenteConRespaldo
} from '../utils/asistenteContableGR.js';

const ASISTENTE_TIMEOUT_MS = 20000;

const MENSAJE_BIENVENIDA = {
  id: 'bienvenida',
  rol: 'asistente',
  esBienvenida: true,
  texto:
    'Hola, soy el Asistente GR. Preguntame sobre tu plan, cupos, honorarios, cuota, escalas vigentes o cómo usar cualquier parte de la app.'
};

function leerBurbujaCerradaSession() {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(STORAGE_BURBUJA_ASISTENTE_KEY) === '1';
    }
  } catch {
    // Ignorar en entornos sin sessionStorage
  }
  return false;
}

function guardarBurbujaCerradaSession() {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(STORAGE_BURBUJA_ASISTENTE_KEY, '1');
    }
  } catch {
    // Ignorar
  }
}

export default function AsistenteGRWidget({
  activeTab = 'inicio',
  subTab = '',
  cuit = '',
  pin = '',
  cliente = null,
  contextoApp = null,
  resumenFinanciero = null,
  calculos = null,
  esSesionDemo = false,
  permiteWhatsapp = true,
  whatsappEstudio = '',
  ocultarBoton = false,
  onNavigateTab,
  onAbrirExtracto,
  onAbrirGastosFijos,
  onAbrirPrestamos
}) {
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState([MENSAJE_BIENVENIDA]);
  const [consulta, setConsulta] = useState('');
  const [consultandoIa, setConsultandoIa] = useState(false);
  const [burbujaCerrada, setBurbujaCerrada] = useState(() => leerBurbujaCerradaSession());
  const [burbujaAutoOculta, setBurbujaAutoOculta] = useState(false);
  const mensajesFinRef = useRef(null);
  const inputRef = useRef(null);
  const requestEpochRef = useRef(0);

  const sugerencias = useMemo(
    () => obtenerSugerenciasContextuales(activeTab, subTab),
    [activeTab, subTab]
  );

  const textoBurbuja = useMemo(
    () => obtenerTextoBurbujaAsistente(activeTab),
    [activeTab]
  );

  const mostrarBurbuja = debeMostrarBurbujaAsistente({
    abierto,
    ocultarBoton,
    burbujaCerrada,
    burbujaAutoOculta
  });

  useEffect(() => {
    if (!mostrarBurbuja || typeof window === 'undefined') return undefined;
    const esMovil = typeof window.innerWidth === 'number' && window.innerWidth < 1024;
    if (!esMovil) return undefined;
    const timer = setTimeout(() => {
      setBurbujaAutoOculta(true);
    }, BURBUJA_AUTO_HIDE_MOBILE_MS);
    return () => clearTimeout(timer);
  }, [mostrarBurbuja]);

  const urlWhatsappDirecto = useMemo(
    () => construirUrlWhatsappAsistente({ cliente, whatsappEstudio }),
    [cliente, whatsappEstudio]
  );

  useEffect(() => {
    if (ocultarBoton && abierto) {
      setAbierto(false);
    }
  }, [ocultarBoton, abierto]);

  useEffect(() => {
    if (!abierto) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAbierto(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return undefined;
    const id = setTimeout(() => {
      mensajesFinRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 30);
    return () => clearTimeout(id);
  }, [mensajes, consultandoIa, abierto]);

  if (ocultarBoton) return null;

  const cerrarSoloBurbuja = (e) => {
    e.stopPropagation();
    setBurbujaCerrada(true);
    guardarBurbujaCerradaSession();
  };

  const enviarConsulta = async (textoBruto) => {
    const limpio = String(textoBruto || '').trim();
    if (!limpio || consultandoIa) return;

    const historialPrevio = mensajes
      .filter((m) => m.id !== 'bienvenida' && !m.cargando)
      .slice(-4)
      .map((m) => ({ rol: m.rol, texto: m.texto }));

    const ahora = Date.now();
    const idUsr = `usr-${ahora}`;
    const idAst = `ast-${ahora + 1}`;
    const epochActual = requestEpochRef.current + 1;
    requestEpochRef.current = epochActual;

    setConsulta('');

    if (esSesionDemo) {
      const respuestaDemo = await resolverConsultaAsistenteConRespaldo({
        pregunta: limpio,
        historial: historialPrevio,
        contextoApp,
        cliente,
        resumenFinanciero,
        calculos,
        whatsappEstudio,
        esSesionDemo: true,
        consultarRemoto: null
      });
      if (epochActual !== requestEpochRef.current) return;
      setMensajes((prev) => [
        ...prev,
        { id: idUsr, rol: 'usuario', texto: limpio },
        {
          id: idAst,
          rol: 'asistente',
          titulo: respuestaDemo.titulo,
          texto: respuestaDemo.texto,
          origen: respuestaDemo.origen || 'local',
          kbCargada: true,
          accion: normalizarAccionAsistente(respuestaDemo.accion),
          derivarEstudio: Boolean(respuestaDemo.derivarEstudio),
          recomendarWhatsApp: Boolean(respuestaDemo.recomendarWhatsApp),
          urlWhatsapp: respuestaDemo.urlWhatsapp || urlWhatsappDirecto
        }
      ]);
      return;
    }

    // Modo Real -> TODA pregunta va directo a Bot1 (sin interceptación previa del motor local)
    setConsultandoIa(true);
    setMensajes((prev) => [
      ...prev,
      { id: idUsr, rol: 'usuario', texto: limpio },
      {
        id: idAst,
        rol: 'asistente',
        cargando: true,
        texto: 'Pensando...'
      }
    ]);

    const respuestaFinal = await resolverConsultaAsistenteConRespaldo({
      cuit: cuit || cliente?.CUIT || cliente?.cuit || '',
      pin,
      pregunta: limpio,
      historial: historialPrevio,
      contextoApp,
      cliente,
      resumenFinanciero,
      calculos,
      whatsappEstudio,
      esSesionDemo: false,
      consultarRemoto: consultarAsistenteGR,
      timeoutMs: ASISTENTE_TIMEOUT_MS,
      onFallbackWarn: (motivo) => {
        console.warn('[AsistenteGR] Respaldo local activado:', motivo);
      }
    });

    if (epochActual !== requestEpochRef.current) return;

    setConsultandoIa(false);
    setMensajes((prev) =>
      prev.map((m) =>
        m.id === idAst
          ? {
              id: idAst,
              rol: 'asistente',
              cargando: false,
              titulo: respuestaFinal.titulo,
              texto: respuestaFinal.texto,
              origen: respuestaFinal.origen || 'local',
              kbCargada: respuestaFinal.kbCargada,
              kbError: respuestaFinal.kbError || null,
              accion: normalizarAccionAsistente(respuestaFinal.accion),
              derivarEstudio: Boolean(
                respuestaFinal.derivarEstudio ?? respuestaFinal.recomendarWhatsApp
              ),
              recomendarWhatsApp: Boolean(
                respuestaFinal.recomendarWhatsApp ?? respuestaFinal.derivarEstudio
              ),
              urlWhatsapp: respuestaFinal.urlWhatsapp || urlWhatsappDirecto
            }
          : m
      )
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    void enviarConsulta(consulta);
  };

  const handleLimpiar = () => {
    requestEpochRef.current += 1;
    setConsultandoIa(false);
    setMensajes([MENSAJE_BIENVENIDA]);
    setConsulta('');
    inputRef.current?.focus();
  };

  const ejecutarAccionRespuesta = (accionRaw) => {
    const accion = normalizarAccionAsistente(accionRaw);
    if (!accion) return;
    setAbierto(false);

    if (accion.tipo === 'extracto') {
      onAbrirExtracto?.();
      return;
    }
    if (accion.tipo === 'gastosFijos') {
      onAbrirGastosFijos?.();
      return;
    }
    if (accion.tipo === 'prestamos') {
      onAbrirPrestamos?.(accion.payload?.solapa);
      return;
    }
    if (accion.tipo === 'nav') {
      onNavigateTab?.(accion.payload?.tab || 'inicio', accion.payload?.subTab || '');
    }
  };

  return (
    <>
      {abierto && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Asistente GR"
          className="fixed inset-x-3 bottom-24 max-h-[72vh] lg:inset-x-auto lg:w-[390px] lg:h-[560px] lg:max-h-[calc(100vh-6rem)] lg:bottom-20 lg:right-6 z-40 rounded-2xl shadow-2xl border border-slate-200 bg-white flex flex-col overflow-hidden"
        >
          {/* ENCABEZADO */}
          <header className="bg-petroleo text-white px-4 py-3 border-b-2 border-ladrillo flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <MessageSquareText className="w-4 h-4 text-hueso" />
                <span className="w-2 h-2 rounded-full bg-ladrillo ring-2 ring-petroleo absolute -top-0.5 -right-0.5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black leading-tight truncate">Asistente GR</h3>
                <p className="text-[11px] text-petroleo-100 leading-tight truncate">
                  Guía rápida de la app y Monotributo
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleLimpiar}
                title="Limpiar conversación"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold text-white/85 hover:text-white hover:bg-white/15 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar Asistente GR"
                className="p-1.5 rounded-lg hover:bg-white/15 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* CONVERSACIÓN Y CHIPS CONTEXTUALES */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F8FAFC]">
            {mensajes.map((m) =>
              m.rol === 'usuario' ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-petroleo text-white px-3.5 py-2.5 text-xs font-semibold leading-relaxed shadow-sm">
                    {m.texto}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="flex justify-start">
                  <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 space-y-2 shadow-sm">
                    {m.cargando ? (
                      <div className="inline-flex items-center gap-2 text-petroleo font-bold">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Pensando...</span>
                      </div>
                    ) : (
                      <>
                        {m.titulo && (
                          <p className="text-[11px] font-black text-petroleo uppercase tracking-wide">
                            {m.titulo}
                          </p>
                        )}
                        <p className="leading-relaxed font-medium whitespace-pre-line">{m.texto}</p>

                        {m.accion && (
                          <button
                            type="button"
                            onClick={() => ejecutarAccionRespuesta(m.accion)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-hueso hover:bg-hueso-border/60 border border-hueso-border text-petroleo font-extrabold text-[11px] transition"
                          >
                            <span>{m.accion.label}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-ladrillo" />
                          </button>
                        )}

                        {permiteWhatsapp && (m.derivarEstudio || m.recomendarWhatsApp) && m.urlWhatsapp && (
                          <a
                            href={m.urlWhatsapp}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5 shadow-sm transition"
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Consultar esto con GR Estudio por WhatsApp</span>
                          </a>
                        )}

                        {!m.esBienvenida && m.origen && (
                          <div className="pt-0.5 flex items-center justify-between gap-2 text-[10px] font-bold text-slate-400">
                            {m.origen === 'ia' ? (
                              <span
                                title={
                                  m.kbCargada === false
                                    ? m.kbError || 'Base teórica Drive no disponible en esta respuesta'
                                    : 'Respondido con IA + datos de tu app'
                                }
                                className="inline-flex items-center gap-1 text-petroleo/75"
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                <span>Asistente GR · IA</span>
                                {m.kbCargada === false && (
                                  <span className="text-amber-700 font-semibold">
                                    · Sin base Drive
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-ladrillo/70 shrink-0" />
                                <span>Guía rápida</span>
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )
            )}

            {/* CHIPS CONTEXTUALES SEGÚN PESTAÑA ACTIVA */}
            <div className="pt-1 space-y-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block px-0.5">
                Preguntas frecuentes acá
              </span>
              <div className="flex flex-wrap gap-1.5">
                {sugerencias.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    disabled={consultandoIa}
                    onClick={() => void enviarConsulta(sug)}
                    className="text-left text-[11px] font-bold text-petroleo bg-white hover:bg-hueso/70 disabled:opacity-50 border border-slate-200 hover:border-ladrillo/50 px-2.5 py-1.5 rounded-xl transition leading-snug"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            <div ref={mensajesFinRef} />
          </div>

          {/* INPUT + PIE DISCRETO */}
          <div className="border-t border-slate-200 bg-white p-3 space-y-2 shrink-0">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={consulta}
                onChange={(e) => setConsulta(e.target.value)}
                disabled={consultandoIa}
                placeholder="Escribí tu duda (ej: extracto, seña, tope)..."
                aria-label="Escribí tu duda para Asistente GR"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-petroleo disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!consulta.trim() || consultandoIa}
                aria-label="Enviar consulta"
                className="p-2.5 rounded-xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-45 text-white shrink-0 transition"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>

            <div className="flex flex-col gap-1 text-[10px]">
              {permiteWhatsapp && (
                <a
                  href={urlWhatsappDirecto}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-extrabold text-petroleo hover:text-ladrillo transition w-fit"
                >
                  <span>¿Duda puntual con tu cuenta? Hablá con el Contador →</span>
                </a>
              )}
              <p className="text-slate-400 font-medium leading-tight">
                Guía orientativa de la app · Asesoramiento formal a cargo de GR Estudio.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* BOTÓN FLOTANTE + BURBUJA DE DIÁLOGO CONTEXTUAL (se oculta X en móvil cuando el chat está abierto) */}
      <div
        className={`fixed bottom-24 right-4 lg:bottom-6 lg:right-6 z-40 items-center gap-2.5 ${
          abierto ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {mostrarBurbuja && (
          <div className="relative flex items-center bg-hueso/95 sm:bg-white border border-petroleo/25 shadow-lg rounded-2xl pl-2.5 pr-1 py-1 sm:pl-3 sm:pr-1.5 sm:py-1.5 transition-all duration-300 motion-reduce:transition-none">
            <button
              type="button"
              onClick={() => setAbierto(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] sm:text-sm font-semibold text-petroleo pr-1 sm:pr-1.5 focus:outline-none"
            >
              <span className="w-2 h-2 rounded-full bg-ladrillo shrink-0" />
              <span className="sm:hidden">¿Tenés dudas?</span>
              <span className="hidden sm:inline">{textoBurbuja}</span>
            </button>
            <button
              type="button"
              onClick={cerrarSoloBurbuja}
              aria-label="Ocultar aviso de ayuda"
              className="w-5 h-5 rounded-full text-slate-400 hover:text-petroleo hover:bg-slate-100 flex items-center justify-center text-xs font-bold transition"
            >
              ×
            </button>
            {/* Colita apuntando hacia el botón circular */}
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 bg-hueso/95 sm:bg-white border-r border-t border-petroleo/25 rotate-45 absolute -right-1.5 top-1/2 -translate-y-1/2"
            />
          </div>
        )}

        <button
          type="button"
          onClick={() => setAbierto((prev) => !prev)}
          aria-label={abierto ? 'Cerrar Ayuda GR' : 'Abrir Asistente GR'}
          aria-expanded={abierto}
          className="w-12 h-12 rounded-full bg-petroleo hover:bg-petroleo-dark text-white shadow-xl border border-white/15 flex items-center justify-center transition active:scale-95 shrink-0"
        >
          <span className="relative flex items-center justify-center">
            {abierto ? (
              <X className="w-5 h-5 text-hueso" />
            ) : (
              <MessageSquareText className="w-5 h-5 text-hueso" />
            )}
            {!abierto && (
              <span className="w-2.5 h-2.5 rounded-full bg-ladrillo ring-2 ring-petroleo absolute -top-1 -right-1" />
            )}
          </span>
        </button>
      </div>
    </>
  );
}
