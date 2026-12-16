/**
 * ============================================================================
 * CONTROLADOR DE DICTADO CONTINUO PUSH-TO-TALK (es-AR)
 * ============================================================================
 * Acumula múltiples tramos de Web Speech API sin enviar prematuramente cuando
 * Android/Chrome dispara onend en una pausa, soporta mantener apretado + soltar
 * (con gracia de ~300 ms) y fallback de toque rápido (< 400 ms sin voz).
 */

export const VOICE_MAX_DURATION_MS = 45000;
export const VOICE_STOP_GRACE_MS = 300;
export const VOICE_QUICK_TAP_THRESHOLD_MS = 400;

function mapearErrorVoz(errCode = '') {
  if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
    return 'Permiso de micrófono bloqueado o entorno HTTP sin HTTPS. En Vercel (HTTPS) funcionará directo; también podés usar el dictado del teclado.';
  }
  if (errCode === 'network') {
    return 'El reconocimiento de voz necesita conexión a internet. También podés usar el micrófono del teclado.';
  }
  if (errCode === 'no-speech') {
    return 'No escuchamos voz. Mantené apretado el botón y hablá cerca del celular.';
  }
  return 'No se pudo iniciar el micrófono en este dispositivo. Podés usar el dictado del teclado del celular.';
}

export function crearControladorDictadoVoz({
  SpeechRecognitionCtor = null,
  lang = 'es-AR',
  maxDurationMs = VOICE_MAX_DURATION_MS,
  stopGraceMs = VOICE_STOP_GRACE_MS,
  quickTapMs = VOICE_QUICK_TAP_THRESHOLD_MS,
  now = () => Date.now(),
  onStateChange,
  onTranscriptChange,
  onFinalResult,
  onError
} = {}) {
  let estado = 'idle'; // 'idle' | 'holding' | 'tap_open' | 'finalizing'
  let debeContinuar = false;
  let cancelado = false;
  let iniciadoEnMs = 0;
  let segmentosConfirmados = [];
  let parcialSesionActual = '';
  let recognitionActual = null;
  let maxTimer = null;
  let graceTimer = null;

  const setEstado = (nuevo) => {
    if (estado === nuevo) return;
    estado = nuevo;
    onStateChange?.(nuevo);
  };

  const limpiarTimers = () => {
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
    if (graceTimer) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
  };

  const obtenerTextoAcumulado = () =>
    [...segmentosConfirmados, parcialSesionActual]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

  const consolidarParcial = () => {
    const limpio = String(parcialSesionActual || '').trim();
    if (limpio) {
      segmentosConfirmados.push(limpio);
    }
    parcialSesionActual = '';
  };

  const iniciarSesionReconocimiento = () => {
    if (!SpeechRecognitionCtor || !debeContinuar || cancelado) return false;
    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        if (cancelado || recognitionActual !== recognition) return;
        let finalStr = '';
        let interimStr = '';
        const results = event?.results || [];
        for (let i = 0; i < results.length; i += 1) {
          const transcript = results[i]?.[0]?.transcript || '';
          if (results[i]?.isFinal) {
            finalStr += `${transcript} `;
          } else {
            interimStr += transcript;
          }
        }
        parcialSesionActual = `${finalStr}${interimStr}`.replace(/\s+/g, ' ').trim();
        onTranscriptChange?.(obtenerTextoAcumulado());
      };

      recognition.onerror = (event) => {
        if (cancelado || recognitionActual !== recognition) return;
        const err = String(event?.error || '');
        if ((err === 'no-speech' || err === 'aborted') && debeContinuar) {
          // Ignorar silencios o abortos transitorios mientras el usuario sigue dictando
          return;
        }
        if (err === 'aborted') return;
        debeContinuar = false;
        limpiarTimers();
        recognitionActual = null;
        setEstado('idle');
        onError?.(mapearErrorVoz(err), err);
      };

      recognition.onend = () => {
        if (recognitionActual !== recognition) return;
        recognitionActual = null;
        consolidarParcial();
        if (!cancelado) {
          onTranscriptChange?.(obtenerTextoAcumulado());
        }

        if (debeContinuar && !cancelado) {
          const transcurrido = now() - iniciadoEnMs;
          if (transcurrido >= maxDurationMs) {
            finalizarYEnviar();
            return;
          }
          // Android/Chrome suele cortar tras pausas: reiniciar acumulando en el mismo buffer
          iniciarSesionReconocimiento();
        }
      };

      recognitionActual = recognition;
      recognition.start();
      return true;
    } catch {
      debeContinuar = false;
      limpiarTimers();
      recognitionActual = null;
      setEstado('idle');
      onError?.(
        'No se pudo activar el micrófono (requiere HTTPS en producción). Podés usar el dictado del teclado de tu celular.',
        'start-failed'
      );
      return false;
    }
  };

  function finalizarYEnviar() {
    if (estado === 'idle' || estado === 'finalizing' || cancelado) return;
    debeContinuar = false;
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
    setEstado('finalizing');

    try {
      recognitionActual?.stop?.();
    } catch {
      // Ignorar si ya cerró
    }

    if (graceTimer) clearTimeout(graceTimer);
    graceTimer = setTimeout(() => {
      graceTimer = null;
      consolidarParcial();
      const textoFinal = obtenerTextoAcumulado();
      recognitionActual = null;
      setEstado('idle');
      if (!cancelado && textoFinal) {
        onFinalResult?.(textoFinal);
      }
    }, stopGraceMs);
  }

  function iniciarPresionando() {
    if (!SpeechRecognitionCtor) {
      onError?.(
        'Tu navegador no soporta dictado integrado. Podés usar Chrome/Edge o el ícono de micrófono del teclado de tu celular.',
        'unsupported'
      );
      return false;
    }
    if (estado === 'holding' || estado === 'tap_open' || estado === 'finalizing') {
      return false;
    }

    limpiarTimers();
    cancelado = false;
    debeContinuar = true;
    segmentosConfirmados = [];
    parcialSesionActual = '';
    iniciadoEnMs = now();

    setEstado('holding');
    onTranscriptChange?.('');

    maxTimer = setTimeout(() => {
      finalizarYEnviar();
    }, maxDurationMs);

    return iniciarSesionReconocimiento();
  }

  function soltarPresion() {
    if (estado !== 'holding') return;
    const elapsed = Math.max(0, now() - iniciadoEnMs);
    const textoActual = obtenerTextoAcumulado();
    if (elapsed < quickTapMs && !textoActual) {
      setEstado('tap_open');
      return;
    }
    finalizarYEnviar();
  }

  function cancelar() {
    cancelado = true;
    debeContinuar = false;
    limpiarTimers();
    const rec = recognitionActual;
    recognitionActual = null;
    try {
      if (rec?.abort) rec.abort();
      else rec?.stop?.();
    } catch {
      // Ignorar
    }
    segmentosConfirmados = [];
    parcialSesionActual = '';
    setEstado('idle');
    onTranscriptChange?.('');
  }

  function destruir() {
    cancelado = true;
    debeContinuar = false;
    limpiarTimers();
    const rec = recognitionActual;
    recognitionActual = null;
    try {
      if (rec?.abort) rec.abort();
      else rec?.stop?.();
    } catch {
      // Ignorar
    }
  }

  return {
    iniciarPresionando,
    soltarPresion,
    finalizarYEnviar,
    cancelar,
    destruir,
    obtenerTextoAcumulado,
    obtenerEstado: () => estado
  };
}
