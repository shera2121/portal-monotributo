import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_RESERVED_CREDENTIALS,
  desactivarSesionDemoSessionStorage
} from '../src/lib/demoMockData.ts';
import {
  detectarPlanNoHabilitado,
  getPortalData
} from '../src/services/api.js';
import { normalizarPlanInfo } from '../src/utils/fiscalCalculations.js';
import {
  aplicarVolverAlInicio,
  debeMostrarOverlayVerificacion,
  ejecutarFlujoLoginConEstado
} from '../src/utils/loginAccessState.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

function crearRespuestaBackendReal(extraCliente = {}, extraRoot = {}) {
  return {
    ok: true,
    ...extraRoot,
    cliente: {
      Cliente: 'GÓMEZ LAURA INÉS',
      CUIT: '27301112223',
      Chat_ID: '7788',
      Categoria_Actual: 'B',
      Actividad: 'Servicios',
      Estado: 'Activo',
      ...extraCliente
    },
    ventas: [],
    comprasGastos: [],
    alertasArca: [],
    solicitudesTramites: []
  };
}

test('getPortalData (modo real) bloquea acceso si plan / planPortal es vacío, null, SIN_PLAN o INACTIVO', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;

  globalThis.window = {
    sessionStorage: createMemoryStorage(),
    localStorage: createMemoryStorage()
  };

  const casosBloqueados = [
    { label: 'vacío', cliente: { planPortal: '' } },
    { label: 'nulo', cliente: { plan: null, planPortal: null } },
    { label: 'SIN_PLAN', cliente: { planPortal: 'SIN_PLAN' } },
    { label: 'INACTIVO', cliente: { plan: 'INACTIVO' } },
    { label: 'estadoPlan INACTIVO', cliente: { planPortal: 'PLUS', estadoPlan: 'INACTIVO' } }
  ];

  try {
    desactivarSesionDemoSessionStorage();
    for (const caso of casosBloqueados) {
      globalThis.fetch = async () => ({
        ok: true,
        json: async () => crearRespuestaBackendReal(caso.cliente)
      });

      const res = await getPortalData({
        cuit: '27301112223',
        pin: '7788'
      });

      assert.equal(
        res?.sinPlanHabilitado,
        true,
        `Debe bloquear el acceso cuando el plan es ${caso.label}`
      );
      assert.match(res.mensaje, /no tenés un plan del Portal de Autogestión habilitado/i);
      assert.equal(res.cliente, undefined, 'No debe exponer cliente operativo cuando está bloqueado');
    }
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('getPortalData (modo real) habilita acceso y aplica restricciones BASICO vs PLUS vs ELITE', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;

  globalThis.window = {
    sessionStorage: createMemoryStorage(),
    localStorage: createMemoryStorage()
  };

  try {
    desactivarSesionDemoSessionStorage();

    // 1. BASICO
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => crearRespuestaBackendReal({ planPortal: 'BASICO' })
    });
    const resBasico = await getPortalData({ cuit: '27301112223', pin: '7788' });
    assert.equal(resBasico.sinPlanHabilitado, undefined);
    assert.equal(resBasico.cliente.planInfo.codigo, 'BASICO');
    assert.equal(resBasico.cliente.planInfo.features.lecturaIaGastos, false);
    assert.equal(resBasico.cliente.planInfo.features.dictadoVoz, false);
    assert.equal(resBasico.cliente.planInfo.features.simulador, false);
    assert.equal(resBasico.cliente.planInfo.features.reclamoWhatsapp, false);
    assert.equal(resBasico.cliente.planInfo.features.presupuestosMarca, true);
    assert.equal(resBasico.cliente.planInfo.features.disenoFactura, false);
    assert.equal(resBasico.cliente.planInfo.features.mercadoPago, false);
    assert.equal(resBasico.cliente.planInfo.limites.maxFacturasMes, 30);
    assert.equal(resBasico.cliente.planInfo.limites.maxGastosMes, 0);
    assert.equal(resBasico.cliente.planInfo.limites.maxExtractosMes, 0);

    // 2. PLUS (recibido en root planPortal)
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => crearRespuestaBackendReal({}, { planPortal: 'PLUS' })
    });
    const resPlus = await getPortalData({ cuit: '27301112223', pin: '7788' });
    assert.equal(resPlus.sinPlanHabilitado, undefined);
    assert.equal(resPlus.cliente.planInfo.codigo, 'PLUS');
    assert.equal(resPlus.cliente.planInfo.features.lecturaIaGastos, true);
    assert.equal(resPlus.cliente.planInfo.features.dictadoVoz, true);
    assert.equal(resPlus.cliente.planInfo.features.simulador, true);
    assert.equal(resPlus.cliente.planInfo.features.reclamoWhatsapp, true);
    assert.equal(resPlus.cliente.planInfo.features.presupuestosMarca, true);
    assert.equal(resPlus.cliente.planInfo.features.disenoFactura, true);
    assert.equal(resPlus.cliente.planInfo.features.mercadoPago, true);
    assert.equal(resPlus.cliente.planInfo.limites.maxFacturasMes, null);
    assert.equal(resPlus.cliente.planInfo.limites.maxGastosMes, 60);

    // 3. ELITE (incluye alias Plan Integral)
    for (const rawAlias of ['Plan Elite', 'Plan Integral', 'Plan Integral Estudio']) {
      globalThis.fetch = async () => ({
        ok: true,
        json: async () => crearRespuestaBackendReal({ plan: rawAlias })
      });
      const resElite = await getPortalData({ cuit: '27301112223', pin: '7788' });
      assert.equal(resElite.sinPlanHabilitado, undefined);
      assert.equal(resElite.cliente.planInfo.codigo, 'ELITE');
      assert.equal(resElite.cliente.planInfo.features.presupuestosMarca, true);
      assert.equal(resElite.cliente.planInfo.features.mercadoPago, true);
      assert.equal(resElite.cliente.planInfo.limites.maxFacturasMes, null);
      assert.equal(resElite.cliente.planInfo.limites.maxGastosMes, null);
      assert.equal(resElite.cliente.planInfo.limites.maxClientesAgenda, null);
    }

    // 4. Alias históricos de BASICO y PLUS
    for (const rawBasico of ['Plan Esencial', 'Solo App']) {
      globalThis.fetch = async () => ({
        ok: true,
        json: async () => crearRespuestaBackendReal({ planPortal: rawBasico })
      });
      const res = await getPortalData({ cuit: '27301112223', pin: '7788' });
      assert.equal(res.cliente.planInfo.codigo, 'BASICO');
      assert.equal(res.cliente.planInfo.features.mercadoPago, false);
    }
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => crearRespuestaBackendReal({ planPortal: 'App Full + Consultas' })
    });
    const resAliasPlus = await getPortalData({ cuit: '27301112223', pin: '7788' });
    assert.equal(resAliasPlus.cliente.planInfo.codigo, 'PLUS');
    assert.equal(resAliasPlus.cliente.planInfo.features.mercadoPago, true);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('Modo Demo (20-00000000-0 / 0000) funciona sin restricciones de plan ni límites', async () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    sessionStorage: createMemoryStorage(),
    localStorage: createMemoryStorage()
  };

  try {
    desactivarSesionDemoSessionStorage();
    const demo = await getPortalData({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin
    });

    assert.equal(demo.isDemo, true);
    assert.equal(demo.sinPlanHabilitado, undefined);
    assert.equal(detectarPlanNoHabilitado(demo, demo.cliente), null);

    const p = demo.cliente.planInfo;
    assert.equal(p.codigo, 'ELITE');
    assert.equal(p.planHabilitado, true);
    assert.equal(p.limites.maxFacturasMes, null);
    assert.equal(p.limites.maxGastosMes, null);
    assert.equal(p.limites.maxClientesAgenda, null);
    assert.equal(p.features.dictadoVoz, true);
    assert.equal(p.features.presupuestosMarca, true);
    assert.equal(p.features.simulador, true);
    assert.equal(p.features.reclamoWhatsapp, true);
    assert.equal(p.features.lecturaIaGastos, true);

    const sinPlanNorm = normalizarPlanInfo(null, { planPortal: 'SIN_PLAN' });
    assert.equal(sinPlanNorm.planHabilitado, false);
    assert.equal(sinPlanNorm.codigo, 'SIN_PLAN');
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
  }
});

test('Ante SIN_PLAN o CUENTA_INACTIVA, el estado de carga finaliza en false, sin overlay bloqueante, y el usuario puede volver al inicio', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;

  globalThis.window = {
    sessionStorage: createMemoryStorage(),
    localStorage: createMemoryStorage()
  };

  try {
    desactivarSesionDemoSessionStorage();

    // Casos de plan no habilitado (SIN_PLAN / plan vacío / plan CUENTA_INACTIVA)
    for (const payloadServidor of [
      crearRespuestaBackendReal({ planPortal: 'SIN_PLAN' }),
      crearRespuestaBackendReal({ planPortal: '' }),
      crearRespuestaBackendReal({ plan: 'CUENTA_INACTIVA' })
    ]) {
      globalThis.fetch = async () => ({
        ok: true,
        json: async () => payloadServidor
      });

      let sesionesLimpiadas = 0;
      const { resultado, estado } = await ejecutarFlujoLoginConEstado({
        credenciales: { cuit: '27301112223', pin: '7788' },
        fetcher: (creds) => getPortalData(creds),
        onLimpiarSesion: () => {
          sesionesLimpiadas += 1;
        }
      });

      assert.equal(resultado, 'sin_plan');
      assert.equal(estado.cargando, false, 'cargando debe quedar en false tras detectar SIN_PLAN');
      assert.equal(estado.verificandoSesionInicial, false);
      assert.equal(estado.sesion, null);
      assert.equal(estado.portalData, null);
      assert.equal(sesionesLimpiadas, 1);
      assert.equal(estado.planBloqueadoInfo?.sinPlanHabilitado, true);

      assert.equal(
        debeMostrarOverlayVerificacion({
          cargando: estado.cargando,
          verificandoBio: false,
          estaSuspendido: false,
          sinPlanHabilitado: Boolean(estado.planBloqueadoInfo?.sinPlanHabilitado)
        }),
        false
      );
      assert.equal(
        debeMostrarOverlayVerificacion({
          cargando: true,
          verificandoBio: false,
          estaSuspendido: false,
          sinPlanHabilitado: true
        }),
        false
      );

      const estadoInicio = aplicarVolverAlInicio(estado);
      assert.equal(estadoInicio.cargando, false);
      assert.equal(estadoInicio.planBloqueadoInfo, null);
      assert.equal(estadoInicio.errorLogin, '');
    }

    // Caso de cuenta inactiva / suspendida devuelta por errorCode CUENTA_INACTIVA
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        ok: false,
        errorCode: 'CUENTA_INACTIVA',
        error: 'Cuenta inactiva',
        cuit: '27301112223'
      })
    });
    let sesionesLimpiadasInactiva = 0;
    const resInactiva = await ejecutarFlujoLoginConEstado({
      credenciales: { cuit: '27301112223', pin: '7788' },
      fetcher: (creds) => getPortalData(creds),
      onLimpiarSesion: () => {
        sesionesLimpiadasInactiva += 1;
      }
    });
    assert.equal(resInactiva.resultado, 'suspendido');
    assert.equal(resInactiva.estado.cargando, false);
    assert.equal(resInactiva.estado.verificandoSesionInicial, false);
    assert.equal(sesionesLimpiadasInactiva, 1);
    assert.equal(
      debeMostrarOverlayVerificacion({
        cargando: resInactiva.estado.cargando,
        verificandoBio: false,
        estaSuspendido: Boolean(resInactiva.estado.suspensionInfo?.suspendido),
        sinPlanHabilitado: false
      }),
      false
    );
    const vuelto = aplicarVolverAlInicio(resInactiva.estado);
    assert.equal(vuelto.cargando, false);
    assert.equal(vuelto.suspensionInfo, null);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});
