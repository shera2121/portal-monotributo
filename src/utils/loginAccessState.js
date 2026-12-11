/**
 * ============================================================================
 * CONTROLADOR DE ESTADO DE ACCESO / LOGIN (PORTAL MONOTRIBUTO)
 * ============================================================================
 * Garantiza que ante cualquier resultado de getPortalData (éxito, SIN_PLAN,
 * INACTIVO, CUENTA_INACTIVA, suspensión o error), el estado de carga
 * (`cargando` / `verificandoAcceso`) siempre finalice en `false` y el usuario
 * pueda volver al inicio sin overlays bloqueantes ni bucles de verificación.
 */

export function crearEstadoAccesoInicial() {
  return {
    cargando: false,
    verificandoSesionInicial: false,
    sesion: null,
    portalData: null,
    suspensionInfo: null,
    planBloqueadoInfo: null,
    errorLogin: ''
  };
}

export function debeMostrarOverlayVerificacion({
  cargando = false,
  verificandoBio = false,
  estaSuspendido = false,
  sinPlanHabilitado = false
} = {}) {
  return Boolean((cargando || verificandoBio) && !estaSuspendido && !sinPlanHabilitado);
}

/**
 * Ejecuta el flujo de validación de acceso con apagado garantizado de `cargando`
 * en bloque `finally` incluso cuando se expulsa por SIN_PLAN / INACTIVO / suspensión.
 */
export async function ejecutarFlujoLoginConEstado({
  credenciales,
  fetcher,
  estadoInicial = crearEstadoAccesoInicial(),
  onLimpiarSesion = null
}) {
  const estado = {
    ...crearEstadoAccesoInicial(),
    ...estadoInicial,
    cargando: true,
    errorLogin: '',
    suspensionInfo: null,
    planBloqueadoInfo: null
  };

  let resultado = false;

  try {
    const data = await fetcher(credenciales);

    if (data && data.suspendido === true) {
      onLimpiarSesion?.();
      estado.sesion = null;
      estado.portalData = null;
      estado.suspensionInfo = data;
      estado.planBloqueadoInfo = null;
      estado.verificandoSesionInicial = false;
      resultado = 'suspendido';
      return { resultado, estado };
    }

    if (data && data.sinPlanHabilitado === true) {
      onLimpiarSesion?.();
      estado.sesion = null;
      estado.portalData = null;
      estado.suspensionInfo = null;
      estado.planBloqueadoInfo = data;
      estado.verificandoSesionInicial = false;
      resultado = 'sin_plan';
      return { resultado, estado };
    }

    estado.portalData = data;
    estado.sesion = {
      cuit: data?.cliente?.CUIT || credenciales?.cuit || '',
      pin: credenciales?.pin || '',
      ...(data?.isDemo ? { isDemo: true } : {})
    };
    resultado = true;
    return { resultado, estado };
  } catch (err) {
    estado.errorLogin = err?.message || 'No se pudo iniciar sesión.';
    resultado = false;
    return { resultado, estado };
  } finally {
    estado.cargando = false;
    estado.verificandoSesionInicial = false;
  }
}

export function aplicarVolverAlInicio(estadoActual = {}) {
  return {
    ...estadoActual,
    cargando: false,
    verificandoSesionInicial: false,
    suspensionInfo: null,
    planBloqueadoInfo: null,
    errorLogin: ''
  };
}
