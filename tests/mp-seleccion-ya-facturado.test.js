import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  DEMO_RESERVED_CREDENTIALS,
  activarSesionDemoSessionStorage,
  desactivarSesionDemoSessionStorage
} from '../src/lib/demoMockData.ts';
import {
  MP_DEMO_STATE_KEY,
  construirPrefillFacturaAgrupadaDesdeCobrosMp,
  filtrarCobrosMpSeleccionablesRapido
} from '../src/utils/mercadoPagoBridge.js';
import {
  fetchMpPayments,
  requestInvoice,
  startMpOAuth,
  updateMpPaymentState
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

test('filtrarCobrosMpSeleccionablesRapido excluye FACTURADO, YA_FACTURADO, DESCARTADO, ML y en cola ARCA', () => {
  const cobros = [
    { id: 'c1', estado: 'PENDIENTE', origenMercadoLibre: false, montoFacturable: 10000 },
    { id: 'c2', estado: 'PENDIENTE', origenMercadoLibre: false, montoFacturable: 15000 },
    { id: 'c3', estado: 'PENDIENTE', origenMercadoLibre: false, montoFacturable: 20000 },
    { id: 'c4', estado: 'PENDIENTE', origenMercadoLibre: true, montoFacturable: 50000 },
    { id: 'c5', estado: 'FACTURADO', origenMercadoLibre: false, montoFacturable: 12000 },
    { id: 'c6', estado: 'YA_FACTURADO', origenMercadoLibre: false, montoFacturable: 8000 },
    { id: 'c7', estado: 'DESCARTADO', origenMercadoLibre: false, montoFacturable: 3000 }
  ];

  const seleccionables = filtrarCobrosMpSeleccionablesRapido(cobros, {
    queuedPaymentIds: ['c2']
  });
  assert.deepEqual(
    seleccionables.map((c) => c.id),
    ['c1', 'c3']
  );
});

test('construirPrefillFacturaAgrupadaDesdeCobrosMp suma bruto exacto, Consumidor Final y mpPaymentIds', () => {
  const prefill = construirPrefillFacturaAgrupadaDesdeCobrosMp([
    {
      id: 'p1',
      montoFacturable: 18500,
      montoNetoAcreditado: 18352,
      descripcion: 'Venta A',
      dateApproved: '2026-12-25T10:00:00.000Z'
    },
    {
      id: 'p2',
      montoFacturable: 14000,
      montoNetoAcreditado: 13888,
      descripcion: 'Venta B',
      dateApproved: '2026-12-25T11:30:00.000Z'
    }
  ]);

  assert.equal(prefill.origenTipo, 'MP_AGRUPADO');
  assert.equal(prefill.importe, 32500);
  assert.equal(prefill.mpTotalNeto, 32240);
  assert.equal(prefill.mpCantidadCobros, 2);
  assert.equal(prefill.receptorTipo, 'Consumidor Final');
  assert.equal(prefill.docTipo, 99);
  assert.equal(prefill.condicionIvaReceptorId, 5);
  assert.deepEqual(prefill.mpPaymentIds, ['p1', 'p2']);
  assert.match(prefill.descripcion, /2 cobros/);
});

test('Modo Demo: selección múltiple, emisión agrupada, anulación agrupada y YA_FACTURADO con 0 fetch', async () => {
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
    throw new Error('No debe hacer fetch en Modo Demo');
  };

  try {
    activarSesionDemoSessionStorage();
    await startMpOAuth({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      isDemo: true
    });

    const list1 = await fetchMpPayments({ isDemo: true });
    const sel = filtrarCobrosMpSeleccionablesRapido(list1.payments);
    assert.equal(sel.length, 2, 'En Demo debe haber 2 cobros QR seleccionables');

    // Emitir factura agrupada con ambos cobros
    const prefill = construirPrefillFacturaAgrupadaDesdeCobrosMp(sel);
    const inv = await requestInvoice({
      cuit: DEMO_RESERVED_CREDENTIALS.cuit,
      pin: DEMO_RESERVED_CREDENTIALS.pin,
      payload: { ...prefill, isDemo: true, emitirDemoConCae: true }
    });
    assert.ok(inv.cae);

    const markBatch = await updateMpPaymentState({
      paymentId: sel[0].id,
      paymentIds: sel.map((c) => c.id),
      state: 'FACTURADO',
      cae: inv.cae,
      cbteNro: inv.nroFormateado,
      invoice: {
        cbteTipo: 11,
        cbteNro: inv.nroFormateado,
        cae: inv.cae,
        importe: prefill.importe,
        mpPaymentIds: sel.map((c) => c.id)
      },
      isDemo: true
    });
    assert.equal(markBatch.ok, true);
    assert.equal(markBatch.count, 2);

    const listFacturados = await fetchMpPayments({ isDemo: true });
    for (const c of sel) {
      const found = listFacturados.payments.find((p) => p.id === c.id);
      assert.equal(found.estado, 'FACTURADO');
      assert.equal(found.cae, inv.cae);
    }

    // Anular la factura agrupada con NC C => ambos cobros deben volver a PENDIENTE
    const ncRes = await updateMpPaymentState({
      paymentId: sel[0].id,
      paymentIds: sel.map((c) => c.id),
      action: 'REGISTER_CREDIT_NOTE',
      reopenOnCreditNote: true,
      creditNote: {
        cbteTipo: 13,
        cbteNro: '00002-00000088',
        cae: '76888888888888',
        estado: 'EMITIDA',
        facturaAsociada: inv.nroFormateado
      },
      isDemo: true
    });
    assert.equal(ncRes.ok, true);
    assert.equal(ncRes.reopened, true);

    const listReopened = await fetchMpPayments({ isDemo: true });
    for (const c of sel) {
      const found = listReopened.payments.find((p) => p.id === c.id);
      assert.equal(found.estado, 'PENDIENTE');
      assert.equal(found.previousInvoices.length, 1);
    }

    // Ciclo YA_FACTURADO + reversión a PENDIENTE
    const yaFac = await updateMpPaymentState({
      paymentId: sel[0].id,
      state: 'YA_FACTURADO',
      referenciaComprobante: '0003-00000142',
      isDemo: true
    });
    assert.equal(yaFac.ok, true);

    const listYaFac = await fetchMpPayments({ isDemo: true });
    assert.equal(listYaFac.summary.yaFacturados, 1);
    const marked = listYaFac.payments.find((p) => p.id === sel[0].id);
    assert.equal(marked.estado, 'YA_FACTURADO');
    assert.equal(marked.referenciaComprobante, '0003-00000142');

    const back = await updateMpPaymentState({
      paymentId: sel[0].id,
      state: 'PENDIENTE',
      isDemo: true
    });
    assert.equal(back.ok, true);
    const listBack = await fetchMpPayments({ isDemo: true });
    assert.equal(listBack.summary.yaFacturados, 0);
    assert.equal(fetchCalls, 0);

    // Salir de Demo limpia estado MP demo
    desactivarSesionDemoSessionStorage();
    assert.equal(sessionStore.getItem(MP_DEMO_STATE_KEY), null);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('UI: MercadoPagoCajaCard y FacturarTab cumplen íconos lucide-react y controles de lote / Ya facturado', () => {
  const lucide = require('lucide-react');
  const card = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MercadoPagoCajaCard.jsx'),
    'utf8'
  );
  const match = card.match(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/);
  assert.ok(match);
  for (const icon of match[1].split(',').map((s) => s.trim()).filter(Boolean)) {
    assert.ok(lucide[icon], `Ícono faltante en MercadoPagoCajaCard: ${icon}`);
  }

  assert.match(card, /Seleccionar todos/);
  assert.match(card, /Facturar seleccionados/);
  assert.match(card, /En cola ARCA/);
  assert.match(card, /Ya facturado/);
  assert.match(card, /N° de factura \(opcional\)/);
  assert.match(card, /Volver a pendientes/);
  assert.match(card, /No es venta/);

  const facturar = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/FacturarTab.jsx'),
    'utf8'
  );
  assert.match(facturar, /avisoMpAgrupado/);
  assert.match(facturar, /MP_AGRUPADO/);
});
