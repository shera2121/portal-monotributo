import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_RESERVED_CREDENTIALS,
  DEMO_SIMULATED_ACTION_MESSAGE,
  crearDatosDemoCategoriaC,
  desactivarSesionDemoSessionStorage,
  esCredencialDemoReservada
} from '../src/lib/demoMockData.ts';
import { calcularEstadoMonotributo } from '../src/utils/fiscalCalculations.js';
import {
  analyzeReceipt,
  getPortalData,
  requestInvoice,
  uploadReceipt
} from '../src/services/api.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

test('Modo Demo: credenciales reservadas 20000000000 / 0000 y dataset Categoría C al día', () => {
  assert.equal(esCredencialDemoReservada('20-00000000-0', '0000'), true);
  assert.equal(esCredencialDemoReservada('20000000000', '0000'), true);
  assert.equal(esCredencialDemoReservada('20301112223', '0000'), false);
  assert.equal(esCredencialDemoReservada('20000000000', '1234'), false);

  const mock = crearDatosDemoCategoriaC();
  assert.equal(mock.isDemo, true);
  assert.equal(mock.cliente.Categoria_Actual, 'C');
  assert.equal(mock.cliente.Estado_Pago, 'PAGADO');
  assert.ok(mock.ventas.length >= 3);
  assert.ok(mock.comprasGastos.length >= 3);
  assert.ok(mock.novedades.length >= 1);

  const calc = calcularEstadoMonotributo(mock.cliente, 0, 0);
  assert.equal(calc.estado, 'VERDE');
  assert.ok(calc.porcentaje < 80);
});

test('Modo Demo: getPortalData y escrituras simulan localmente con 0 peticiones fetch', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.window = {
    sessionStorage: createMemoryStorage(),
    localStorage: createMemoryStorage()
  };
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('No debe realizar fetch externo en Modo Demo');
  };

  try {
    desactivarSesionDemoSessionStorage();
    const data = await getPortalData({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin
    });

    assert.equal(data.isDemo, true);
    assert.equal(data.cliente.CUIT, '20000000000');
    assert.equal(data.cliente.Categoria_Actual, 'C');
    assert.equal(fetchCalls, 0);

    const ocrRes = await analyzeReceipt({
      cuit: '20000000000',
      pin: '0000',
      payload: { archivoNombre: 'ticket_demo.jpg', archivoTipo: 'image/jpeg' }
    });
    assert.equal(ocrRes.ok, true);
    assert.equal(ocrRes.demo, true);
    assert.equal(ocrRes.mensaje, DEMO_SIMULATED_ACTION_MESSAGE);

    const uploadRes = await uploadReceipt({
      cuit: '20000000000',
      pin: '0000',
      payload: { clasificacion: 'Gasto operativo', importe: 15000, proveedor: 'Proveedor Demo' }
    });
    assert.equal(uploadRes.ok, true);
    assert.equal(uploadRes.demo, true);
    assert.equal(uploadRes.mensaje, DEMO_SIMULATED_ACTION_MESSAGE);

    const invRes = await requestInvoice({
      cuit: '20000000000',
      pin: '0000',
      payload: {
        tipoComprobante: 'Factura C',
        concepto: 'Servicios',
        receptorTipo: 'Consumidor Final',
        importe: 45000,
        descripcion: 'Servicio Demo'
      }
    });
    assert.equal(invRes.ok, true);
    assert.equal(invRes.demo, true);
    assert.equal(invRes.mensaje, DEMO_SIMULATED_ACTION_MESSAGE);
    assert.equal(fetchCalls, 0);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});
