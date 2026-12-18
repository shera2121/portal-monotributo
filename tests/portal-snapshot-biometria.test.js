import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSnapshotStorageKey,
  guardarSnapshotPortal,
  leerSnapshotPortal,
  limpiarSnapshotPortal,
  limpiarTodosSnapshotsPortal,
  sanitizarPortalDataParaSnapshot
} from '../src/utils/portalSnapshotCache.js';

function createMockLocalStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    }
  };
}

test('sanitizarPortalDataParaSnapshot elimina secretos y rechaza demo/suspendido/sinPlan', () => {
  const sucio = {
    ok: true,
    token: 'secret-token',
    sig: 'hmac-sig',
    cliente: {
      Cliente: 'PRUEBA SISTEMA SALTA',
      CUIT: '20-12345678-9',
      PIN: '9988',
      Chat_ID: '9988',
      Link_Privado: 'https://privado.test/?sig=123',
      Categoria_Actual: 'C',
      planPortal: 'PLUS'
    },
    ventas: [{ id: 'V-1', importe: 10000 }]
  };

  const limpio = sanitizarPortalDataParaSnapshot(sucio);
  assert.ok(limpio);
  assert.equal(limpio.token, undefined);
  assert.equal(limpio.sig, undefined);
  assert.equal(limpio.cliente.PIN, undefined);
  assert.equal(limpio.cliente.Chat_ID, undefined);
  assert.equal(limpio.cliente.Link_Privado, undefined);
  assert.equal(limpio.cliente.Cliente, 'PRUEBA SISTEMA SALTA');
  assert.equal(limpio.ventas.length, 1);

  assert.equal(sanitizarPortalDataParaSnapshot({ ...sucio, isDemo: true }), null);
  assert.equal(sanitizarPortalDataParaSnapshot({ ...sucio, suspendido: true }), null);
  assert.equal(sanitizarPortalDataParaSnapshot({ ...sucio, sinPlanHabilitado: true }), null);
});

test('guardarSnapshotPortal / leerSnapshotPortal aíslan por CUIT y se limpian al cerrar sesión', () => {
  const prevWindow = globalThis.window;
  const mockLs = createMockLocalStorage();
  globalThis.window = { localStorage: mockLs };

  try {
    const cuitA = '20123456789';
    const cuitB = '27987654321';
    const dataA = {
      ok: true,
      cliente: {
        Cliente: 'Contribuyente A',
        CUIT: '20-12345678-9',
        PIN: '1234',
        Categoria_Actual: 'B',
        planPortal: 'BASICO'
      },
      ventas: [],
      comprasGastos: []
    };

    assert.equal(guardarSnapshotPortal(cuitA, dataA), true);
    const keyA = buildSnapshotStorageKey(cuitA);
    assert.ok(mockLs.getItem(keyA));

    const leidoA = leerSnapshotPortal(cuitA);
    assert.ok(leidoA);
    assert.equal(leidoA.cliente.Cliente, 'Contribuyente A');
    assert.equal(leidoA.cliente.PIN, undefined);

    // No debe cruzar datos entre CUITs distintos
    assert.equal(leerSnapshotPortal(cuitB), null);

    // Limpiar por CUIT y limpieza total
    limpiarSnapshotPortal(cuitA);
    assert.equal(leerSnapshotPortal(cuitA), null);

    guardarSnapshotPortal(cuitA, dataA);
    assert.ok(leerSnapshotPortal(cuitA));
    limpiarTodosSnapshotsPortal();
    assert.equal(leerSnapshotPortal(cuitA), null);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});
