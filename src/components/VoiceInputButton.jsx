import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Mic, MicOff, Sparkles, X } from 'lucide-react';
import { crearControladorDictadoVoz } from '../utils/voiceDictation.js';

/**
 * Botón reutilizable de dictado continuo por voz en Español Argentina (es-AR)
 * con interacción Push-to-Talk ("Mantené apretado para hablar") y respaldo de
 * toque rápido (< 400 ms) para hablar y confirmar con "Listo · Enviar a la IA".
 */
export default function VoiceInputButton({
  titulo = 'Dictar por voz',
  ejemplo = '',
  compact = false,
  onResultadoFinal,
  className = ''
}) {
  const controladorRef = useRef(null);
  const onResultadoFinalRef = useRef(onResultadoFinal);
  onResultadoFinalRef.current = onResultadoFinal;

  const [estadoVoz, setEstadoVoz] = useState('idle'); // 'idle' | 'holding' | 'tap_open' | 'finalizing'
  const [textoEnVivo, setTextoEnVivo] = useState('');
  const [avisoCompat, setAvisoCompat] = useState('');

  useEffect(() => {
    return () => {
      controladorRef.current?.destruir?.();
      controladorRef.current = null;
    };
  }, []);

  const obtenerSpeechRecognition = () => {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  };

  const asegurarControlador = () => {
    const SpeechRec = obtenerSpeechRecognition();
    if (!SpeechRec) {
      setAvisoCompat(
        'Tu navegador no soporta dictado integrado. Podés usar Chrome/Edge o el ícono de micrófono del teclado de tu celular.'
      );
      return null;
    }

    const esLocal =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !esLocal) {
      setAvisoCompat(
        'El micrófono requiere conexión segura HTTPS (funcionará automáticamente al publicar en Vercel). Mientras tanto podés usar el dictado del teclado de tu celular.'
      );
      return null;
    }

    if (!controladorRef.current) {
      controladorRef.current = crearControladorDictadoVoz({
        SpeechRecognitionCtor: SpeechRec,
        lang: 'es-AR',
        onStateChange: (nuevoEstado) => setEstadoVoz(nuevoEstado),
        onTranscriptChange: (texto) => setTextoEnVivo(texto),
        onFinalResult: (textoFinal) => {
          onResultadoFinalRef.current?.(textoFinal);
        },
        onError: (mensaje) => {
          setAvisoCompat(mensaje);
        }
      });
    }
    return controladorRef.current;
  };

  const handlePointerDown = (e) => {
    if (estadoVoz !== 'idle') return;
    if (e.button !== undefined && e.button !== 0) return;
    setAvisoCompat('');
    const ctrl = asegurarControlador();
    if (!ctrl) return;
    try {
      e.currentTarget?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignorar si no soporta pointer capture
    }
    ctrl.iniciarPresionando();
  };

  const handlePointerUp = () => {
    if (estadoVoz !== 'holding') return;
    controladorRef.current?.soltarPresion();
  };

  const handlePointerCancel = () => {
    if (estadoVoz !== 'holding') return;
    controladorRef.current?.soltarPresion();
  };

  const handleFinalizarTap = () => {
    controladorRef.current?.finalizarYEnviar();
  };

  const handleCancelar = () => {
    controladorRef.current?.cancelar();
  };

  const estaGrabando = estadoVoz === 'holding' || estadoVoz === 'tap_open';
  const estaFinalizando = estadoVoz === 'finalizing';

  if (compact) {
    return (
      <div className={`space-y-1.5 ${className}`}>
        {estadoVoz === 'tap_open' ? (
          <div className="rounded-xl border-2 border-ladrillo bg-ladrillo-50 dark:bg-ladrillo/15 p-2 space-y-2">
            <p className="text-[11px] font-extrabold text-ladrillo-dark dark:text-[#FDBA74] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-ladrillo animate-ping shrink-0" />
              <span>Escuchando... hablá tranquilo</span>
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={handleFinalizarTap}
                className="w-full py-2 px-2.5 rounded-lg bg-ladrillo hover:bg-ladrillo-dark text-white text-[11px] font-black flex items-center justify-center gap-1 transition"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Listo · Enviar a la IA</span>
              </button>
              <button
                type="button"
                onClick={handleCancelar}
                className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-night-elevated hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 text-[11px] font-extrabold flex items-center justify-center gap-1 transition"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Cancelar</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <button
              type="button"
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onContextMenu={(e) => e.preventDefault()}
              disabled={estaFinalizando}
              title="Mantené presionado para hablar y soltá para enviar"
              className={`w-full min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition select-none touch-none ${
                estadoVoz === 'holding'
                  ? 'bg-[#E36414] text-white border-[#E36414] shadow-md animate-pulse'
                  : estaFinalizando
                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-400/40'
                    : 'bg-hueso/80 dark:bg-[#16222C] hover:bg-hueso dark:hover:bg-white/10 text-petroleo dark:text-[#F8FAFC] border-hueso-border dark:border-[#E36414]/50 active:scale-[0.98]'
              }`}
            >
              <Mic
                className={`w-3.5 h-3.5 shrink-0 ${
                  estadoVoz === 'holding' ? 'text-white' : 'text-ladrillo dark:text-[#FB923C]'
                }`}
              />
              <span className="truncate">
                {estadoVoz === 'holding'
                  ? 'Escuchando... soltá para enviar'
                  : estaFinalizando
                    ? 'Procesando audio...'
                    : titulo}
              </span>
            </button>

            {estadoVoz === 'holding' && (
              <button
                type="button"
                onClick={handleCancelar}
                className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-night-elevated hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 text-[11px] font-extrabold flex items-center justify-center gap-1 transition"
              >
                <X className="w-3 h-3" />
                <span>Cancelar</span>
              </button>
            )}
          </div>
        )}

        {textoEnVivo && (
          <p className="text-[11px] font-semibold italic text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            “{textoEnVivo}”
          </p>
        )}

        {avisoCompat && (
          <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-950 flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
            <span>{avisoCompat}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div
        className={`rounded-2xl border-2 p-3 transition ${
          estaGrabando
            ? 'bg-ladrillo-50 border-[#E36414] shadow-md'
            : 'bg-hueso/65 border-hueso-border'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-ladrillo shrink-0" />
              <span className="text-xs font-black text-petroleo leading-tight">{titulo}</span>
            </div>
            {ejemplo && !estaGrabando && !estaFinalizando && (
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{ejemplo}</p>
            )}
            {estadoVoz === 'holding' && (
              <p className="text-[11px] font-bold text-ladrillo-dark mt-0.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#E36414] animate-ping shrink-0" />
                Escuchando... soltá para enviar a la IA.
              </p>
            )}
            {estadoVoz === 'tap_open' && (
              <p className="text-[11px] font-bold text-ladrillo-dark mt-0.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#E36414] animate-ping shrink-0" />
                Escuchando en español (AR)... tocá Listo cuando termines.
              </p>
            )}
            {estaFinalizando && (
              <p className="text-[11px] font-bold text-petroleo mt-0.5">
                Procesando últimas palabras...
              </p>
            )}
          </div>

          {estadoVoz === 'tap_open' ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleFinalizarTap}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-black bg-[#E36414] hover:bg-ladrillo-dark text-white shadow-sm transition"
              >
                <Check className="w-4 h-4" />
                <span>Listo · Enviar a la IA</span>
              </button>
              <button
                type="button"
                onClick={handleCancelar}
                className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl text-xs font-extrabold bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 transition"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                disabled={estaFinalizando}
                className={`relative shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-extrabold shadow-sm transition select-none touch-none ${
                  estadoVoz === 'holding'
                    ? 'bg-[#E36414] text-white animate-pulse'
                    : estaFinalizando
                      ? 'bg-amber-200 text-amber-950'
                      : 'bg-petroleo hover:bg-petroleo-dark text-white active:scale-95'
                }`}
              >
                <Mic className="w-4 h-4 text-hueso shrink-0" />
                <span>
                  {estadoVoz === 'holding'
                    ? 'Escuchando... soltá para enviar'
                    : estaFinalizando
                      ? 'Procesando...'
                      : 'Mantené apretado para hablar'}
                </span>
              </button>

              {estadoVoz === 'holding' && (
                <button
                  type="button"
                  onClick={handleCancelar}
                  className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl text-xs font-extrabold bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 transition"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancelar</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Transcripción en vivo */}
        {textoEnVivo && (
          <div className="mt-2.5 pt-2 border-t border-black/10 text-xs text-slate-800 bg-white/85 rounded-xl px-3 py-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-petroleo block mb-0.5">
              {estaGrabando ? 'Transcribiendo en vivo:' : 'Último dictado escuchado:'}
            </span>
            <p className="font-semibold italic text-slate-800">“{textoEnVivo}”</p>
          </div>
        )}
      </div>

      {avisoCompat && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-950 flex items-start gap-2">
          {avisoCompat.includes('HTTPS') ? (
            <MicOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          )}
          <span>{avisoCompat}</span>
        </div>
      )}
    </div>
  );
}
