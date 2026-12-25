import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  DEMO_FACTURAS_DRAFTS_KEY,
  DEMO_FACTURAS_QUEUE_KEY,
  DEMO_RESERVED_CREDENTIALS,
  activarSesionDemoSessionStorage,
  desactivarSesionDemoSessionStorage
} from '../src/lib/demoMockData.ts';
import {
  MSG_EN_COLA_ARCA,
  construirPrefillDesdeFacturaDuplicada,
  esFalloInfraestructuraArca,
  generarClientRequestId
} from '../src/utils/borradoresColaFacturas.js';
import {
  cancelarFacturaColaArca,
  eliminarBorradorFactura,
  encolarFacturaArca,
  guardarBorradorFactura,
  listarBorradoresYColaFacturas,
  reintentarFacturaColaArca
} from '../src/services/api.js';

const require = createRequire(import.meta.url);

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

test('construirPrefillDesdeFacturaDuplicada actualiza fechas a hoy/mes actual y limpia mpPaymentId y estados previos', () => {
  const original = {
    id: 'V-99',
    tipoComprobante: 'Factura C',
    cbteTipo: 11,
    numeroComprobante: '00002-00000041',
    cae: '76001122334455',
    fecha: '2025-02-10',
    fechaDesde: '2025-02-01',
    fechaHasta: '2025-02-28',
    concepto: 'Servicios',
    receptorTipo: 'CUIT / DNI específico',
    receptorDocumento: '30703088534',
    receptorNombre: 'EMPRESA EJEMPLO SA',
    receptorDomicilio: 'Av. Belgrano 100',
    condicionIvaReceptorId: 1,
    condicionIvaDescripcion: 'IVA Responsable Inscripto',
    descripcion: 'Abono mensual',
    importe: 145000,
    mpPaymentId: 'mp-pay-old-123',
    mpPaymentIds: ['mp-pay-old-123'],
    presupuestoOrigenId: 'PRES-1'
  };

  const prefill = construirPrefillDesdeFacturaDuplicada(original, {
    hoyIso: '2026-12-25',
    rangoMes: { inicio: '2026-12-01', fin: '2026-12-31' }
  });

  assert.equal(prefill.origenTipo, 'DUPLICADA');
  assert.equal(prefill.facturaDuplicadaNumero, '00002-00000041');
  assert.equal(prefill.fecha, '2026-12-25');
  assert.equal(prefill.fechaDesde, '2026-12-01');
  assert.equal(prefill.fechaHasta, '2026-12-31');
  assert.equal(prefill.fechaVtoPago, '2026-12-31');
  assert.equal(prefill.receptorDocumento, '30703088534');
  assert.equal(prefill.receptorNombre, 'EMPRESA EJEMPLO SA');
  assert.equal(prefill.condicionIvaReceptorId, 1);
  assert.equal(prefill.importe, 145000);
  // Independencia estricta
  assert.equal(prefill.mpPaymentId, '');
  assert.deepEqual(prefill.mpPaymentIds, []);
  assert.deepEqual(prefill.movimientosCajaOrigenIds, []);
  assert.equal(prefill.presupuestoOrigenId, '');
  assert.equal(prefill.cae, '');
  assert.equal(prefill.numeroComprobante, '');
});

test('generarClientRequestId y esFalloInfraestructuraArca distinguen caída vs validación de negocio', () => {
  const id1 = generarClientRequestId();
  const id2 = generarClientRequestId();
  assert.ok(id1.length >= 16);
  assert.notEqual(id1, id2);

  assert.equal(esFalloInfraestructuraArca(new Error('Failed to fetch')), true);
  assert.equal(esFalloInfraestructuraArca({ httpStatus: 503, message: 'WSFE caído' }), true);
  assert.equal(esFalloInfraestructuraArca({ message: 'Timeout esperando ARCA' }), true);
  assert.equal(esFalloInfraestructuraArca({ message: 'CUIT inválido' }), false);
  assert.equal(esFalloInfraestructuraArca({ errorCode: 'LIMITE_PLAN_ALCANZADO' }), false);
  assert.equal(esFalloInfraestructuraArca({ message: 'Cancelado por el usuario (huella)' }), false);
});

test('Modo Demo: borradores y cola ARCA operan 100% local con 0 fetch y se limpian al salir', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  const sessionStore = createMemoryStorage();
  const localStore = createMemoryStorage();
  let fetchCalls = 0;

  globalThis.window = {
    sessionStorage: sessionStore,
    localStorage: localStore
  };
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('No debe realizar fetch externo en Modo Demo');
  };

  try {
    activarSesionDemoSessionStorage();

    // Lista inicial incluye ítem seed EN_COLA_ARCA en Demo
    const initRes = await listarBorradoresYColaFacturas({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      isDemo: true
    });
    assert.equal(initRes.ok, true);
    assert.equal(initRes.demo, true);
    assert.equal(initRes.queue.length, 1);
    assert.equal(initRes.queue[0].status, 'EN_COLA_ARCA');

    // Guardar y eliminar borrador
    const saved = await guardarBorradorFactura({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      payload: { receptorNombre: 'Cliente Borrador', descripcion: 'Trabajo', importe: 50000 },
      isDemo: true
    });
    assert.equal(saved.ok, true);
    const afterSave = await listarBorradoresYColaFacturas({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      isDemo: true
    });
    assert.equal(afterSave.drafts.length, 1);

    await eliminarBorradorFactura({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      id: saved.draft.id,
      isDemo: true
    });

    // Encolar nuevo ítem y reintentar => emite con CAE simulado
    const enq = await encolarFacturaArca({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      clientRequestId: 'demo-req-retry-1',
      payload: {
        puntoVenta: 2,
        concepto: 'Servicios',
        descripcion: 'Reintento cola',
        importe: 32000
      },
      isDemo: true
    });
    assert.equal(enq.queueItem.status, 'EN_COLA_ARCA');

    const retried = await reintentarFacturaColaArca({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      clientRequestId: 'demo-req-retry-1',
      isDemo: true
    });
    assert.equal(retried.ok, true);
    assert.equal(retried.status, 'EMITIDA');
    assert.ok(retried.cae, 'Debe emitir con CAE simulado en Demo');

    // Cancelar seed
    await cancelarFacturaColaArca({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      clientRequestId: initRes.queue[0].clientRequestId,
      isDemo: true
    });

    const afterClean = await listarBorradoresYColaFacturas({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      isDemo: true
    });
    assert.equal(afterClean.drafts.length, 0);
    assert.equal(afterClean.queue.length, 0);
    assert.equal(fetchCalls, 0);

    // Salir de Demo limpia completamente ambas claves de sessionStorage
    desactivarSesionDemoSessionStorage();
    assert.equal(sessionStore.getItem(DEMO_FACTURAS_DRAFTS_KEY), null);
    assert.equal(sessionStore.getItem(DEMO_FACTURAS_QUEUE_KEY), null);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('UI: Duplicar en menú/modal solo en Facturas C, BorradoresColaFacturasPanel y textos exactos', () => {
  const lucide = require('lucide-react');
  const leer = (rel) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

  for (const rel of [
    'src/components/ComprobanteActionMenu.jsx',
    'src/components/ComprobantePreviewModal.jsx',
    'src/components/BorradoresColaFacturasPanel.jsx'
  ]) {
    const src = leer(rel);
    const match = src.match(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/);
    assert.ok(match, `Debe importar íconos lucide-react en ${rel}`);
    for (const icon of match[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      assert.ok(lucide[icon], `Ícono inexistente en ${rel}: ${icon}`);
    }
  }

  const menu = leer('src/components/ComprobanteActionMenu.jsx');
  assert.match(menu, /!esNc && Boolean\(onDuplicar\)/);
  assert.match(menu, /Duplicar/);
  assert.match(menu, /Copy/);

  const modal = leer('src/components/ComprobantePreviewModal.jsx');
  assert.match(modal, /!esNc && onDuplicar/);
  assert.match(modal, /Duplicar/);

  const facturar = leer('src/components/FacturarTab.jsx');
  assert.match(facturar, /Guardar borrador/);
  assert.match(facturar, /Factura duplicada desde/);
  assert.match(facturar, /generarClientRequestId/);
  assert.match(facturar, /Productos y Servicios/);

  const panel = leer('src/components/BorradoresColaFacturasPanel.jsx');
  assert.match(panel, /if \(!hayBorradores && !hayCola\) return null;/);
  assert.match(panel, /En cola · esperando ARCA/);
  assert.match(panel, /Reintentar ahora/);
  assert.match(panel, /Cancelar de la cola/);
  assert.match(panel, /Editar \/ Emitir/);

  assert.equal(
    MSG_EN_COLA_ARCA,
    'ARCA no respondió en este momento. Guardamos tu factura en cola y la emitiremos automáticamente apenas vuelva el servicio.'
  );
});
