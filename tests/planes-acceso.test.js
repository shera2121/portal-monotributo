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
    assert.equal(resBasico.cliente.planInfo.features.presupuestosMarca, false);
    assert.equal(resBasico.cliente.planInfo.limites.maxFacturasMes, 10);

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
    assert.equal(resPlus.cliente.planInfo.features.presupuestosMarca, false);
    assert.equal(resPlus.cliente.planInfo.limites.maxFacturasMes, 40);

    // 3. ELITE
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => crearRespuestaBackendReal({ plan: 'Plan Elite' })
    });
    const resElite = await getPortalData({ cuit: '27301112223', pin: '7788' });
    assert.equal(resElite.sinPlanHabilitado, undefined);
    assert.equal(resElite.cliente.planInfo.codigo, 'ELITE');
    assert.equal(resElite.cliente.planInfo.features.presupuestosMarca, true);
    assert.equal(resElite.cliente.planInfo.limites.maxFacturasMes, null);
    assert.equal(resElite.cliente.planInfo.limites.maxGastosMes, null);
    assert.equal(resElite.cliente.planInfo.limites.maxClientesAgenda, null);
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
